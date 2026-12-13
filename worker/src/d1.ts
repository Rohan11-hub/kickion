// Minimal local types for the Workers runtime pieces this app uses.
// (Keeps the project free of a @cloudflare/workers-types dependency.)

export interface D1Result<T = unknown> {
  results?: T[];
  success: boolean;
  meta: { changes: number };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(colName?: string): Promise<T | null>;
  all<T = unknown>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(sql: string): Promise<{ count: number }>;
}

export interface AssetsBinding {
  fetch(input: Request | string | URL, init?: RequestInit): Promise<Response>;
}

export interface Env {
  DB: D1Database;
  ASSETS: AssetsBinding;
  /** Google AI Studio key. Set as a Worker secret; never read by the client. */
  GEMINI_API_KEY?: string;
  /** Accepted alias for the same secret. */
  GEMINI_API?: string;
  GEMINI_MODEL?: string;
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

// D1 exec splits on newlines, so every statement must sit on one line.
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, salt TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, active_player TEXT NOT NULL DEFAULT 'rookie', created_at INTEGER NOT NULL);`,
  `CREATE TABLE IF NOT EXISTS user_players (user_id TEXT NOT NULL, player_id TEXT NOT NULL, price_paid INTEGER NOT NULL, acquired_at INTEGER NOT NULL, PRIMARY KEY (user_id, player_id));`,
  `CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, question_ids TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '[]', score INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'active', started_at INTEGER NOT NULL, completed_at INTEGER);`,
  `CREATE INDEX IF NOT EXISTS games_user_idx ON games (user_id, started_at DESC);`,
  `CREATE INDEX IF NOT EXISTS games_status_idx ON games (status, score DESC);`,
  `CREATE TABLE IF NOT EXISTS seen_questions (user_id TEXT NOT NULL, question_id TEXT NOT NULL, seen_at INTEGER NOT NULL, PRIMARY KEY (user_id, question_id));`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  `CREATE TABLE IF NOT EXISTS answer_verifications (question_id TEXT NOT NULL, answer_key TEXT NOT NULL, payload TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (question_id, answer_key));`,
  `CREATE TABLE IF NOT EXISTS answer_rarity (question_id TEXT NOT NULL, answer_key TEXT NOT NULL, tier INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (question_id, answer_key));`,
  `CREATE TABLE IF NOT EXISTS verification_log (id INTEGER PRIMARY KEY AUTOINCREMENT, question_id TEXT NOT NULL, answer TEXT NOT NULL, status TEXT NOT NULL, detail TEXT, created_at INTEGER NOT NULL);`,
].join('\n');

let schemaReady: Promise<void> | null = null;

/** Creates the tables once per Worker isolate. */
export function ensureSchema(db: D1Database): Promise<void> {
  if (!schemaReady) {
    schemaReady = db
      .exec(SCHEMA)
      .then(() => undefined)
      .catch((error) => {
        schemaReady = null;
        throw error;
      });
  }
  return schemaReady;
}
