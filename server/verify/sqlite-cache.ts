import { db } from '../db';
import type { VerificationCache, StoredVerification } from './evaluate';
import type { VerificationResult } from '../../shared/types';

/** SQLite-backed cache for the local Express server. */
export const sqliteVerificationCache: VerificationCache = {
  async getVerification(questionId: string, answerKey: string): Promise<StoredVerification | null> {
    const row = db
      .prepare('SELECT payload FROM answer_verifications WHERE question_id = ? AND answer_key = ?')
      .get(questionId, answerKey) as { payload: string } | undefined;
    if (!row) return null;
    try {
      return { payload: JSON.parse(row.payload) as VerificationResult };
    } catch {
      return null;
    }
  },

  async saveVerification(questionId: string, answerKey: string, result: VerificationResult): Promise<void> {
    db.prepare(
      `INSERT INTO answer_verifications (question_id, answer_key, payload, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(question_id, answer_key) DO UPDATE SET payload = excluded.payload`,
    ).run(questionId, answerKey, JSON.stringify(result), Date.now());
  },

  async getRarity(questionId: string, answerKey: string): Promise<number | null> {
    const row = db
      .prepare('SELECT tier FROM answer_rarity WHERE question_id = ? AND answer_key = ?')
      .get(questionId, answerKey) as { tier: number } | undefined;
    return row?.tier ?? null;
  },

  async saveRarity(questionId: string, answerKey: string, tier: number): Promise<void> {
    db.prepare(
      `INSERT INTO answer_rarity (question_id, answer_key, tier, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(question_id, answer_key) DO NOTHING`,
    ).run(questionId, answerKey, tier, Date.now());
  },
};

/** Debug trail: one row per submitted answer. Never blocks the answer. */
export function logVerification(questionId: string, answer: string, status: string, detail?: string): void {
  try {
    db.prepare('INSERT INTO verification_log (question_id, answer, status, detail, created_at) VALUES (?, ?, ?, ?, ?)').run(
      questionId,
      answer.slice(0, 120),
      status,
      detail?.slice(0, 400) ?? null,
      Date.now(),
    );
  } catch (error) {
    console.error('Could not log the verification result.', error);
  }
}
