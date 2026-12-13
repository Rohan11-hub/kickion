import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

export const DATA_DIR = process.env.DATA_DIR ?? join(process.cwd(), 'data');
const DB_PATH = join(DATA_DIR, 'kickion.db');
const SECRET_PATH = join(DATA_DIR, 'session-secret');

function ensureDir(path: string) {
  const dir = dirname(path);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

ensureDir(DB_PATH);

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
    active_player TEXT NOT NULL DEFAULT 'rookie',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_players (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    player_id TEXT NOT NULL,
    price_paid INTEGER NOT NULL,
    acquired_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, player_id)
  );

  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_ids TEXT NOT NULL,
    answers TEXT NOT NULL DEFAULT '[]',
    score INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    started_at INTEGER NOT NULL,
    completed_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS games_user_idx ON games (user_id, started_at DESC);

  CREATE TABLE IF NOT EXISTS seen_questions (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL,
    seen_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, question_id)
  );

  -- Cached answer checks (correct and incorrect only).
  CREATE TABLE IF NOT EXISTS answer_verifications (
    question_id TEXT NOT NULL,
    answer_key TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (question_id, answer_key)
  );

  -- Question-specific rarity dataset for answers confirmed by live search.
  CREATE TABLE IF NOT EXISTS answer_rarity (
    question_id TEXT NOT NULL,
    answer_key TEXT NOT NULL,
    tier INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (question_id, answer_key)
  );

  CREATE TABLE IF NOT EXISTS verification_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_id TEXT NOT NULL,
    answer TEXT NOT NULL,
    status TEXT NOT NULL,
    detail TEXT,
    created_at INTEGER NOT NULL
  );
`);

/** Signing secret for session cookies. Generated once and stored on disk. */
export function sessionSecret(): string {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 16) return process.env.JWT_SECRET;
  if (!existsSync(SECRET_PATH)) {
    ensureDir(SECRET_PATH);
    writeFileSync(SECRET_PATH, randomBytes(48).toString('hex'), { mode: 0o600 });
  }
  return readFileSync(SECRET_PATH, 'utf8').trim();
}

export interface UserRow {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  salt: string;
  points: number;
  active_player: string;
  created_at: number;
}

export interface GameRow {
  id: string;
  user_id: string;
  question_ids: string;
  answers: string;
  score: number;
  status: string;
  started_at: number;
  completed_at: number | null;
}
