import type { RarityTier } from '../../shared/catalog';

/**
 * Question + answer database types.
 *
 * Answers live in `server/content/questions/*.ts` as plain data. Matching is
 * handled by `answer-match.ts` and the global index in `questions/index.ts`,
 * so gameplay code never needs to change when the database grows.
 */

export interface AnswerEntry {
  /** Canonical answer shown after the game. */
  value: string;
  /** Extra accepted spellings, surnames, nicknames. Lowercase is not required. */
  aliases: string[];
  /** 1 = very common pick, 7 = very rare pick. */
  rarity: RarityTier;
}

export interface Question {
  id: string;
  category: string;
  prompt: string;
  answers: AnswerEntry[];
}

export const a = (value: string, rarity: RarityTier, ...aliases: string[]): AnswerEntry => ({
  value,
  rarity,
  aliases,
});

export const q = (
  id: string,
  category: string,
  prompt: string,
  answers: AnswerEntry[],
): Question => ({ id, category, prompt, answers });

export { normaliseAnswer, matchAnswer, buildAnswerIndex } from './answer-match';
