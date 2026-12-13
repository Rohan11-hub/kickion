import { goalByTier, type GoalId, type RarityTier } from '../../shared/catalog';
import { normaliseAnswer } from '../content/answer-match';
import type { AnswerEntry, Question } from '../content/question-types';
import { searchAnswer, type SearchConfig } from './gemini';
import { clampTier, stableTier } from './rarity';
import type { VerificationResult, VerificationSource } from './types';

/**
 * Turns one submitted answer into a structured verification result.
 *
 * Order:
 *  1. Curated question key (the question-specific rarity dataset). Fast and
 *     always the same answer for the same name.
 *  2. Cached live result from an earlier submission.
 *  3. Live Google Search check.
 *
 * Rarity is separate from factual checking: facts decide CORRECT, the dataset
 * or the stored tier decides the goal. Search result order and model output
 * never pick the goal.
 */

export interface StoredVerification {
  payload: VerificationResult;
}

export interface VerificationCache {
  getVerification(questionId: string, answerKey: string): Promise<StoredVerification | null>;
  saveVerification(questionId: string, answerKey: string, result: VerificationResult): Promise<void>;
  getRarity(questionId: string, answerKey: string): Promise<number | null>;
  saveRarity(questionId: string, answerKey: string, tier: number): Promise<void>;
}

export interface EvaluateInput {
  question: Pick<Question, 'id' | 'prompt'>;
  answer: string;
  /** A match from the curated key, when there is one. */
  curated?: AnswerEntry;
  cache: VerificationCache;
  search?: SearchConfig;
}

function withGoal(result: Omit<VerificationResult, 'goalId' | 'goalName' | 'points'>): VerificationResult {
  if (result.status !== 'CORRECT' || !result.rarityRank) return result;
  const goal = goalByTier(result.rarityRank);
  return {
    ...result,
    goalId: goal.id as GoalId,
    goalName: goal.name,
    points: goal.points,
  };
}

/** The curated key is the question's rarity dataset, so it needs no search. */
function fromDataset(entry: AnswerEntry): VerificationResult {
  return withGoal({
    status: 'CORRECT',
    canonicalName: entry.value,
    evidence: `Listed in the KICKION answer dataset for this question as “${entry.value}”.`,
    sources: [],
    rarityRank: entry.rarity,
    checkedBy: 'dataset',
    retryable: false,
  });
}

export async function evaluateAnswer(input: EvaluateInput): Promise<VerificationResult> {
  if (input.curated) return fromDataset(input.curated);

  const answerKey = normaliseAnswer(input.answer);
  const cached = await input.cache.getVerification(input.question.id, answerKey);
  if (cached) return cached.payload;

  const search = await searchAnswer(input.question.prompt, input.answer, input.search);

  if (search.status !== 'CORRECT') {
    const result = withGoal({
      status: search.status,
      canonicalName: search.canonicalName,
      evidence: search.evidence,
      sources: search.sources,
      confidence: search.confidence,
      checkedBy: search.failure ? 'search-unavailable' : 'live-search',
      retryable: true,
      notes: search.notes ?? search.failure,
    });
    // Incorrect is a stable fact. Ambiguous and unverifiable can change when the
    // checker or the web changes, so they are not cached.
    if (search.status === 'INCORRECT') {
      await input.cache.saveVerification(input.question.id, answerKey, result);
    }
    return result;
  }

  const canonicalName = search.canonicalName || input.answer.trim();
  const storedTier = clampTier(await input.cache.getRarity(input.question.id, answerKey));
  const tier: RarityTier = storedTier ?? stableTier(input.question.id, canonicalName);
  if (!storedTier) {
    await input.cache.saveRarity(input.question.id, answerKey, tier);
  }

  const sources: VerificationSource[] = search.sources;
  const result = withGoal({
    status: 'CORRECT',
    canonicalName,
    evidence: search.evidence,
    sources,
    rarityRank: tier,
    confidence: search.confidence,
    checkedBy: 'live-search',
    retryable: false,
    notes: search.notes,
  });

  await input.cache.saveVerification(input.question.id, answerKey, result);
  return result;
}
