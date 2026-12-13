import type { D1Database } from './d1';
import type { VerificationCache, StoredVerification } from '../../server/verify/evaluate';
import type { VerificationResult } from '../../shared/types';

/** D1-backed cache for the Cloudflare Worker. */
export function d1VerificationCache(db: D1Database): VerificationCache {
  return {
    async getVerification(questionId: string, answerKey: string): Promise<StoredVerification | null> {
      const row = await db
        .prepare('SELECT payload FROM answer_verifications WHERE question_id = ? AND answer_key = ?')
        .bind(questionId, answerKey)
        .first<{ payload: string }>();
      if (!row) return null;
      try {
        return { payload: JSON.parse(row.payload) as VerificationResult };
      } catch {
        return null;
      }
    },

    async saveVerification(questionId: string, answerKey: string, result: VerificationResult): Promise<void> {
      await db
        .prepare(
          `INSERT INTO answer_verifications (question_id, answer_key, payload, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(question_id, answer_key) DO UPDATE SET payload = excluded.payload`,
        )
        .bind(questionId, answerKey, JSON.stringify(result), Date.now())
        .run();
    },

    async getRarity(questionId: string, answerKey: string): Promise<number | null> {
      const row = await db
        .prepare('SELECT tier FROM answer_rarity WHERE question_id = ? AND answer_key = ?')
        .bind(questionId, answerKey)
        .first<{ tier: number }>();
      return row?.tier ?? null;
    },

    async saveRarity(questionId: string, answerKey: string, tier: number): Promise<void> {
      await db
        .prepare(
          `INSERT INTO answer_rarity (question_id, answer_key, tier, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(question_id, answer_key) DO NOTHING`,
        )
        .bind(questionId, answerKey, tier, Date.now())
        .run();
    },
  };
}

export async function logVerification(
  db: D1Database,
  questionId: string,
  answer: string,
  status: string,
  detail?: string,
): Promise<void> {
  try {
    await db
      .prepare('INSERT INTO verification_log (question_id, answer, status, detail, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(questionId, answer.slice(0, 120), status, detail?.slice(0, 400) ?? '', Date.now())
      .run();
  } catch (error) {
    console.error('Could not log the verification result.', error);
  }
}
