import type { RarityTier } from '../../shared/catalog';
import { normaliseAnswer } from '../content/answer-match';

/**
 * Rarity ranking for answers that are verified live but are not in the curated
 * question key yet.
 *
 * Rules:
 *  - The curated key is the question-specific rarity dataset. Every answer in it
 *    keeps the tier the content file gives it.
 *  - A live answer gets a stable tier from this question id and its canonical
 *    name. The same pair always gives the same tier.
 *  - The tier is written to `answer_rarity` the first time it is used, so later
 *    changes to this function never move an existing answer.
 *  - Search result positions and model output never choose the tier.
 */
export function stableTier(questionId: string, canonicalName: string): RarityTier {
  const key = `${questionId}::${normaliseAnswer(canonicalName)}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (1 + ((hash >>> 0) % 7)) as RarityTier;
}

export function clampTier(value: number | null | undefined): RarityTier | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  if (rounded < 1 || rounded > 7) return undefined;
  return rounded as RarityTier;
}
