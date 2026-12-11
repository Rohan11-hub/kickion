import { playerQuestions } from './players';
import { clubQuestions } from './clubs';
import { internationalQuestions } from './international';
import { competitionQuestions } from './competitions';
import { recordQuestions } from './records';
import { matchAnswer, normaliseAnswer } from '../answer-match';
import type { AnswerEntry, Question } from '../question-types';

/**
 * KICKION question bank.
 *
 * Add or edit questions here (one array per category file). The gameplay engine
 * only needs `id`, `category`, `prompt` and `answers`; nothing else must change.
 *
 * Answers carry a rarity tier 1-7 (1 = most common pick). The tier selects the
 * goal type and points, so new content is automatically scored.
 *
 * To grow the answer key, add a name or alias to the matching question. Do not
 * touch gameplay code: matching is generic (see ../answer-match.ts).
 */
export const QUESTION_BANK: Question[] = [
  ...playerQuestions,
  ...clubQuestions,
  ...internationalQuestions,
  ...competitionQuestions,
  ...recordQuestions,
];

export type { Question } from '../question-types';
export { normaliseAnswer } from '../answer-match';

/* ------------------------------------------------------------------ */
/* Global name index                                                   */
/* ------------------------------------------------------------------ */

/**
 * Every name the game knows about, from every question. Used only to tell a
 * missing key entry ("unrecognised") apart from an answer we cannot place at
 * all ("incorrect"). It never accepts an answer on its own.
 */
const KNOWN_NAMES = new Set<string>();

for (const question of QUESTION_BANK) {
  for (const entry of question.answers) {
    for (const name of [entry.value, ...entry.aliases]) {
      const key = normaliseAnswer(name);
      if (!key) continue;
      KNOWN_NAMES.add(key);
      const tokens = key.split(' ');
      if (tokens.length > 1) KNOWN_NAMES.add(tokens[tokens.length - 1]);
    }
  }
}

export type AnswerCheck =
  | { status: 'correct'; entry: AnswerEntry }
  | { status: 'unrecognised' }
  | { status: 'incorrect' };

/**
 * Three-way answer check:
 *  - correct      this answer is in the question's key
 *  - unrecognised we know the name, but the key has no entry for this question
 *  - incorrect    we cannot place the answer at all
 *
 * A missing key entry is never silently reported as a wrong answer.
 */
export function checkAnswer(question: Question, raw: string): AnswerCheck {
  const match = matchAnswer(question, raw);
  if (match.status === 'correct') return match;

  const needle = normaliseAnswer(raw);
  if (needle && KNOWN_NAMES.has(needle)) return { status: 'unrecognised' };
  return { status: 'incorrect' };
}

/** Kept for older call sites: only accepted answers come back. */
export function findAnswer(question: Question, raw: string): AnswerEntry | undefined {
  const result = checkAnswer(question, raw);
  return result.status === 'correct' ? result.entry : undefined;
}

/** Fail fast on bad content (duplicate ids, no answers, unused rarity spread). */
export function validateBank(bank: Question[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  for (const question of bank) {
    if (ids.has(question.id)) problems.push(`duplicate question id: ${question.id}`);
    ids.add(question.id);
    if (question.answers.length < 3) problems.push(`too few answers: ${question.id}`);
    const tiers = new Set(question.answers.map((entry) => entry.rarity));
    if (tiers.size < 2) problems.push(`answers need a rarity spread: ${question.id}`);
    const seen = new Set<string>();
    for (const entry of question.answers) {
      const key = normaliseAnswer(entry.value);
      if (seen.has(key)) problems.push(`duplicate answer in ${question.id}: ${entry.value}`);
      seen.add(key);
    }
  }
  return problems;
}
