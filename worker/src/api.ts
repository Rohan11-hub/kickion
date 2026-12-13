// KICKION API for the Cloudflare Worker runtime (Sites).
// Same routes and response shapes as server/api.ts, backed by D1.

import { z } from 'zod';
import type { D1Database, Env, GameRow, UserRow } from './d1';
import { clearSessionCookie, hashPassword, readSession, sessionCookie, verifyPassword } from './auth';
import { QUESTION_BANK, checkAnswer, normaliseAnswer, validateBank } from '../../server/content/questions/index';
import {
  ROUND_SECONDS,
  checkRoundAnswer,
  clubView,
  countryView,
  pickRound,
  roundById,
  validateRounds,
  type ClubCountryRound,
} from '../../server/content/pairs/index';
import { matchAnswer } from '../../server/content/answer-match';
import {
  careerPlayerById,
  pickCareerPlayers,
  validateCareer,
  type CareerPlayer,
} from '../../server/content/career/index';
import {
  DEFAULT_PLAYER_ID,
  PLAYERS,
  QUESTIONS_PER_GAME,
  goalByTier,
  playerById,
} from '../../shared/catalog';
import { evaluateAnswer } from '../../server/verify/evaluate';
import { d1VerificationCache, logVerification } from './verify-cache';
import type {
  AnsweredGoal,
  AnswerResponse,
  GameStartResponse,
  GameSummary,
  LeaderRow,
  PublicUser,
  RecentGame,
  RunAnswerResponse,
  RunRoundView,
  RunStartResponse,
  VerificationResult,
  CareerRoundView,
  CareerStartResponse,
  CareerGuessResponse,
} from '../../shared/types';

const bankProblems = validateBank(QUESTION_BANK);
if (bankProblems.length) {
  throw new Error(`Question bank problems:\n${bankProblems.join('\n')}`);
}

const roundProblems = validateRounds();
if (roundProblems.length) {
  throw new Error(`3-2-1 problems:\n${roundProblems.join('\n')}`);
}

const careerProblems = validateCareer();
if (careerProblems.length) {
  throw new Error(`Career Path problems:\n${careerProblems.join('\n')}`);
}

/* ----------------------------- helpers ----------------------------- */

const jsonHeaders = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };

function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...jsonHeaders, ...extra } });
}

function fail(message: string, status: number): Response {
  return json({ error: message }, status);
}

async function body(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function publicUser(db: D1Database, user: UserRow): Promise<PublicUser> {
  const stats = await db
    .prepare(
      `SELECT COUNT(*) AS games, COALESCE(SUM(score), 0) AS earned, COALESCE(MAX(score), 0) AS best
         FROM games WHERE user_id = ? AND status = 'completed'`,
    )
    .bind(user.id)
    .first<{ games: number; earned: number; best: number }>();

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    points: user.points,
    activePlayer: user.active_player,
    createdAt: user.created_at,
    gamesPlayed: stats?.games ?? 0,
    totalEarned: stats?.earned ?? 0,
    bestScore: stats?.best ?? 0,
  };
}

async function ownedPlayers(db: D1Database, userId: string) {
  const { results } = await db
    .prepare('SELECT player_id, price_paid, acquired_at FROM user_players WHERE user_id = ?')
    .bind(userId)
    .all<{ player_id: string; price_paid: number; acquired_at: number }>();
  return (results ?? []).map((row) => ({
    playerId: row.player_id,
    pricePaid: row.price_paid,
    acquiredAt: row.acquired_at,
  }));
}

async function me(db: D1Database, user: UserRow) {
  return { user: await publicUser(db, user), owned: await ownedPlayers(db, user.id) };
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Live-search settings for this Worker. The key comes from a Worker secret. */
function searchConfig(env: Env) {
  return { apiKey: env.GEMINI_API_KEY ?? env.GEMINI_API, model: env.GEMINI_MODEL };
}

/** Turn a failed check into the message the player sees. */
function rejectionFor(answer: string, verification: VerificationResult): AnswerResponse {
  if (verification.status === 'INCORRECT') {
    return {
      accepted: false,
      verdict: 'incorrect',
      message: `“${answer}” does not meet this question. Check the name, or try another answer.`,
      verification,
    };
  }
  if (verification.status === 'AMBIGUOUS') {
    return {
      accepted: false,
      verdict: 'ambiguous',
      message: 'That answer could mean more than one player. Add the first name, or try another.',
      verification,
    };
  }
  return {
    accepted: false,
    verdict: 'unverifiable',
    message:
      verification.checkedBy === 'search-unavailable'
        ? 'Live checking is unavailable, so that name cannot be confirmed. Try a known answer, or try again.'
        : 'We could not confirm that answer with a source. Try another spelling or another answer.',
    verification,
  };
}

function parseAnswers(raw: string): AnsweredGoal[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AnsweredGoal[]) : [];
  } catch {
    return [];
  }
}

function gameSummary(game: GameRow, balance: number): GameSummary {
  return {
    gameId: game.id,
    score: game.score,
    goals: parseAnswers(game.answers),
    completedAt: game.completed_at ?? Date.now(),
    newBalance: balance,
  };
}

/** Best-effort, per-isolate rate limit for login and signup. */
const attempts = new Map<string, { count: number; resetAt: number }>();

function limited(request: Request, bucket: string, limit = 12, windowMs = 60_000): boolean {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const record = attempts.get(key);
  if (!record || record.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  record.count += 1;
  return record.count > limit;
}

/* ------------------------------ schemas ------------------------------ */

const signupSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters.')
    .max(18, 'Username must be 18 characters or fewer.')
    .regex(/^[a-zA-Z0-9_]+$/, 'Use letters, numbers and underscores only.'),
  email: z.string().trim().email('Enter a valid email address.').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your username or email.'),
  password: z.string().min(1, 'Enter your password.'),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

const answerSchema = z.object({
  questionId: z.string().min(1),
  answer: z.string().trim().min(1, 'Type an answer.').max(80),
});

const playerIdSchema = z.object({ playerId: z.string().min(1) });

const runAnswerSchema = z.object({
  roundId: z.string().min(1),
  answer: z.string().trim().min(1, 'Type an answer.').max(80),
});

const runSkipSchema = z.object({ roundId: z.string().min(1) });

/* ------------------------------- routes ------------------------------ */

export async function api(request: Request, env: Env): Promise<Response> {
  const db = env.DB;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, '') || '/';
  const method = request.method.toUpperCase();
  const segments = path.split('/').filter(Boolean);

  const sessionId = await readSession(request, db);
  const user = sessionId
    ? await db.prepare('SELECT * FROM users WHERE id = ?').bind(sessionId).first<UserRow>()
    : null;

  if (path === '/health') return json({ ok: true, mode: 'production' });

  /* ------------------------------- auth ------------------------------- */

  if (path === '/auth/signup' && method === 'POST') {
    if (limited(request, 'signup')) return fail('Too many attempts. Wait a minute and try again.', 429);

    const parsed = signupSchema.safeParse(await body(request));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check your details.', 400);
    const { username, email, password } = parsed.data;

    const existing = await db
      .prepare('SELECT username, email FROM users WHERE username = ? OR email = ?')
      .bind(username, email)
      .first<{ username: string; email: string }>();
    if (existing) {
      const taken = existing.username.toLowerCase() === username.toLowerCase() ? 'username' : 'email';
      return fail(`That ${taken} is already registered.`, 409);
    }

    const { hash, salt } = await hashPassword(password);
    const id = crypto.randomUUID();
    const now = Date.now();
    try {
      await db.batch([
        db
          .prepare(
            `INSERT INTO users (id, username, email, password_hash, salt, points, active_player, created_at)
             VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
          )
          .bind(id, username, email, hash, salt, DEFAULT_PLAYER_ID, now),
        db
          .prepare('INSERT INTO user_players (user_id, player_id, price_paid, acquired_at) VALUES (?, ?, 0, ?)')
          .bind(id, DEFAULT_PLAYER_ID, now),
      ]);
    } catch {
      return fail('That username or email is already registered.', 409);
    }

    const created = await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
    if (!created) return fail('Could not create the account. Try again.', 500);
    return json(await me(db, created), 201, {
      'Set-Cookie': await sessionCookie(db, id, request),
    });
  }

  if (path === '/auth/login' && method === 'POST') {
    if (limited(request, 'login')) return fail('Too many attempts. Wait a minute and try again.', 429);

    const parsed = loginSchema.safeParse(await body(request));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check your details.', 400);
    const { identifier, password } = parsed.data;

    const found = await db
      .prepare('SELECT * FROM users WHERE username = ? OR email = ?')
      .bind(identifier, identifier)
      .first<UserRow>();
    if (!found || !(await verifyPassword(password, found))) {
      return fail('Wrong username or password.', 401);
    }
    return json(await me(db, found), 200, { 'Set-Cookie': await sessionCookie(db, found.id, request) });
  }

  if (path === '/auth/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
  }

  if (path === '/auth/me' && method === 'GET') {
    if (!user) return fail('Not signed in.', 401);
    return json(await me(db, user));
  }

  /* ------------------------------ account ----------------------------- */

  if (path === '/account/password' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const parsed = passwordSchema.safeParse(await body(request));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check your details.', 400);
    if (!(await verifyPassword(parsed.data.currentPassword, user))) {
      return fail('Current password is wrong.', 401);
    }
    const { hash, salt } = await hashPassword(parsed.data.newPassword);
    await db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').bind(hash, salt, user.id).run();
    return json({ ok: true });
  }

  if (path === '/profile' && method === 'GET') {
    if (!user) return fail('You must be signed in.', 401);
    const { results } = await db
      .prepare(`SELECT * FROM games WHERE user_id = ? AND status = 'completed' ORDER BY completed_at DESC LIMIT 8`)
      .bind(user.id)
      .all<GameRow>();
    const recent = (results ?? []).map<RecentGame>((game) => ({
      gameId: game.id,
      score: game.score,
      goals: parseAnswers(game.answers).length,
      completedAt: game.completed_at ?? game.started_at,
      goalsList: parseAnswers(game.answers).map((goal) => ({ goalName: goal.goalName, points: goal.points })),
    }));
    const activeGame = await db
      .prepare(`SELECT id FROM games WHERE user_id = ? AND status = 'active' ORDER BY started_at DESC LIMIT 1`)
      .bind(user.id)
      .first<{ id: string }>();

    return json({
      ...(await me(db, user)),
      recent,
      activeGameId: activeGame?.id ?? null,
    });
  }

  /* -------------------------------- game ------------------------------ */

  if (path === '/game/start' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);

    const { results: seenRows } = await db
      .prepare('SELECT question_id FROM seen_questions WHERE user_id = ? ORDER BY seen_at DESC LIMIT 40')
      .bind(user.id)
      .all<{ question_id: string }>();
    const seen = new Set((seenRows ?? []).map((row) => row.question_id));
    const fresh = QUESTION_BANK.filter((question) => !seen.has(question.id));
    const pool = fresh.length >= QUESTIONS_PER_GAME ? fresh : QUESTION_BANK;
    const picked = shuffle(pool).slice(0, QUESTIONS_PER_GAME);

    const now = Date.now();
    const gameId = crypto.randomUUID();
    await db.batch([
      db.prepare(`UPDATE games SET status = 'abandoned' WHERE user_id = ? AND status = 'active'`).bind(user.id),
      db
        .prepare(
          `INSERT INTO games (id, user_id, question_ids, answers, score, status, started_at)
           VALUES (?, ?, ?, '[]', 0, 'active', ?)`,
        )
        .bind(gameId, user.id, JSON.stringify(picked.map((question) => question.id)), now),
      ...picked.map((question) =>
        db
          .prepare(
            `INSERT INTO seen_questions (user_id, question_id, seen_at) VALUES (?, ?, ?)
             ON CONFLICT(user_id, question_id) DO UPDATE SET seen_at = excluded.seen_at`,
          )
          .bind(user.id, question.id, now),
      ),
    ]);

    const payload: GameStartResponse = {
      gameId,
      questions: picked.map((question, index) => ({
        id: question.id,
        category: question.category,
        prompt: question.prompt,
        answerCount: question.answers.length,
        index,
      })),
      pointsBalance: user.points,
    };
    return json(payload);
  }

  if (segments.length === 3 && segments[0] === 'game' && segments[2] === 'answer' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const game = await db
      .prepare('SELECT * FROM games WHERE id = ? AND user_id = ?')
      .bind(segments[1], user.id)
      .first<GameRow>();
    if (!game) return fail('Game not found.', 404);
    if (game.status !== 'active') return fail('This game is already finished.', 409);

    const parsed = answerSchema.safeParse(await body(request));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check your answer.', 400);

    const questionIds: string[] = JSON.parse(game.question_ids);
    const answered = parseAnswers(game.answers);
    if (answered.length >= QUESTIONS_PER_GAME) return fail('This game is already finished.', 409);

    const currentId = questionIds[answered.length];
    if (parsed.data.questionId !== currentId) return fail('That question is not active. Reload the page.', 409);

    const question = QUESTION_BANK.find((item) => item.id === currentId);
    if (!question) return fail('Question data is missing.', 500);

    const check = checkAnswer(question, parsed.data.answer);
    const verification = await evaluateAnswer({
      question: { id: question.id, prompt: question.prompt },
      answer: parsed.data.answer,
      curated: check.status === 'correct' ? check.entry : undefined,
      cache: d1VerificationCache(db),
      search: searchConfig(env),
    });
    await logVerification(db, question.id, parsed.data.answer, verification.status, verification.notes ?? verification.evidence);

    if (verification.status !== 'CORRECT' || !verification.rarityRank) {
      return json(rejectionFor(parsed.data.answer.trim(), verification));
    }

    const goal = goalByTier(verification.rarityRank);
    const entry: AnsweredGoal = {
      questionId: question.id,
      questionPrompt: question.prompt,
      answer: verification.canonicalName ?? parsed.data.answer.trim(),
      goalId: goal.id,
      goalName: goal.name,
      points: goal.points,
      tier: verification.rarityRank,
      rarityLabel: goal.rarityLabel,
      sources: verification.sources,
      evidence: verification.evidence,
      checkedBy: verification.checkedBy,
    };

    const goals = [...answered, entry];
    const score = goals.reduce((sum, item) => sum + item.points, 0);
    const complete = goals.length === QUESTIONS_PER_GAME;
    const now = Date.now();

    if (complete) {
      // Complete the game and credit the points once. Both statements share a
      // D1 batch (one transaction); the second only fires when the first
      // actually moved this game to "completed".
      const [, credit] = await db.batch([
        db
          .prepare(
            `UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ?
             WHERE id = ? AND status = 'active'`,
          )
          .bind(JSON.stringify(goals), score, now, game.id),
        db
          .prepare(
            `UPDATE users SET points = points + ?
             WHERE id = ? AND EXISTS (SELECT 1 FROM games WHERE id = ? AND status = 'completed' AND completed_at = ?)`,
          )
          .bind(score, user.id, game.id, now),
      ]);
      if (credit.meta.changes === 0) {
        return fail('This game is already finished.', 409);
      }
    } else {
      const updated = await db
        .prepare(`UPDATE games SET answers = ?, score = ? WHERE id = ? AND status = 'active'`)
        .bind(JSON.stringify(goals), score, game.id)
        .run();
      if (updated.meta.changes === 0) return fail('This game is already finished.', 409);
    }

    const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
    const payload: AnswerResponse = {
      accepted: true,
      answeredCount: goals.length,
      score,
      lastGoal: entry,
      verification,
      complete,
    };
    if (complete && fresh) {
      return json({
        ...payload,
        summary: gameSummary(
          { ...game, answers: JSON.stringify(goals), score, status: 'completed', completed_at: now },
          fresh.points,
        ),
      });
    }
    return json(payload);
  }

  if (segments.length === 3 && segments[0] === 'game' && segments[2] === 'skip' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const game = await db
      .prepare('SELECT * FROM games WHERE id = ? AND user_id = ?')
      .bind(segments[1], user.id)
      .first<GameRow>();
    if (!game) return fail('Game not found.', 404);
    if (game.status !== 'active') return fail('This game is already finished.', 409);

    const bodyParsed = z.object({ questionId: z.string().min(1) }).safeParse(await body(request));
    if (!bodyParsed.success) return fail('Question missing.', 400);

    const questionIds: string[] = JSON.parse(game.question_ids);
    const answered = parseAnswers(game.answers);
    if (answered.length >= QUESTIONS_PER_GAME) return fail('This game is already finished.', 409);
    const currentId = questionIds[answered.length];
    if (bodyParsed.data.questionId !== currentId) return fail('That question is not active. Reload the page.', 409);

    const question = QUESTION_BANK.find((item) => item.id === currentId);
    if (!question) return fail('Question data is missing.', 500);

    const entry: AnsweredGoal = {
      questionId: question.id,
      questionPrompt: question.prompt,
      answer: 'No answer',
      goalId: 'tap-in',
      goalName: 'No goal',
      points: 0,
      tier: 1,
      rarityLabel: 'Missed',
      missed: true,
    };
    const goals = [...answered, entry];
    const score = goals.reduce((sum, item) => sum + item.points, 0);
    const complete = goals.length === QUESTIONS_PER_GAME;
    const now = Date.now();

    if (complete) {
      const [, credit] = await db.batch([
        db
          .prepare(
            `UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ?
             WHERE id = ? AND status = 'active'`,
          )
          .bind(JSON.stringify(goals), score, now, game.id),
        db
          .prepare(
            `UPDATE users SET points = points + ?
             WHERE id = ? AND EXISTS (SELECT 1 FROM games WHERE id = ? AND status = 'completed' AND completed_at = ?)`,
          )
          .bind(score, user.id, game.id, now),
      ]);
      if (credit.meta.changes === 0) return fail('This game is already finished.', 409);
    } else {
      const updated = await db
        .prepare(`UPDATE games SET answers = ?, score = ? WHERE id = ? AND status = 'active'`)
        .bind(JSON.stringify(goals), score, game.id)
        .run();
      if (updated.meta.changes === 0) return fail('This game is already finished.', 409);
    }

    const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
    const payload: AnswerResponse = {
      accepted: true,
      answeredCount: goals.length,
      score,
      complete,
    };
    if (complete && fresh) {
      return json({
        ...payload,
        summary: gameSummary(
          { ...game, answers: JSON.stringify(goals), score, status: 'completed', completed_at: now },
          fresh.points,
        ),
      });
    }
    return json(payload);
  }

  if (segments.length === 2 && segments[0] === 'game' && method === 'GET') {
    if (!user) return fail('You must be signed in.', 401);
    const game = await db
      .prepare('SELECT * FROM games WHERE id = ? AND user_id = ?')
      .bind(segments[1], user.id)
      .first<GameRow>();
    if (!game) return fail('Game not found.', 404);
    if (game.status !== 'completed') return fail('This game is not finished yet.', 409);
    return json({ ...gameSummary(game, user.points), questionIds: JSON.parse(game.question_ids) });
  }

/* -------------------------------- 3-2-1 ----------------------------- */

function roundView(round: ClubCountryRound, index: number): RunRoundView {
  return {
    index,
    roundId: round.id,
    club: clubView(round.club),
    country: countryView(round.country),
    answerCount: round.answers.length,
  };
}

function roundsScore(goals: AnsweredGoal[]): number {
  return goals.reduce((sum, goal) => sum + goal.points, 0);
}

/** End the run: save the score, mark it completed and credit the points once. */
async function finishRun(
  db: D1Database,
  user: UserRow,
  game: GameRow,
  goals: AnsweredGoal[],
): Promise<{ score: number; credited: boolean; completedAt: number }> {
  const score = roundsScore(goals);
  const now = Date.now();
  const [, credit] = await db.batch([
    db
      .prepare(
        `UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ?
         WHERE id = ? AND status = 'active'`,
      )
      .bind(JSON.stringify(goals), score, now, game.id),
    db
      .prepare(
        `UPDATE users SET points = points + ?
         WHERE id = ? AND EXISTS (SELECT 1 FROM games WHERE id = ? AND status = 'completed' AND completed_at = ?)`,
      )
      .bind(score, user.id, game.id, now),
  ]);
  return { score, credited: credit.meta.changes > 0, completedAt: now };
}

const RUN_ROUNDS = 7;

  if (path === '/321/start' && method === 'POST') {
  if (!user) return fail('You must be signed in.', 401);
  const round = pickRound();
  const gameId = crypto.randomUUID();
  const now = Date.now();
  await db.batch([
    db.prepare(`UPDATE games SET status = 'abandoned' WHERE user_id = ? AND status = 'active'`).bind(user.id),
    db
      .prepare(
        `INSERT INTO games (id, user_id, question_ids, answers, score, status, started_at)
         VALUES (?, ?, ?, '[]', 0, 'active', ?)`,
      )
      .bind(gameId, user.id, JSON.stringify([round.id]), now),
  ]);

  const payload: RunStartResponse = {
    gameId,
    round: roundView(round, 0),
    seconds: ROUND_SECONDS,
    pointsBalance: user.points,
    streak: 0,
    score: 0,
  };
  return json(payload);
}

if (segments.length === 3 && segments[0] === '321' && (segments[2] === 'answer' || segments[2] === 'skip') && method === 'POST') {
  if (!user) return fail('You must be signed in.', 401);
  const game = await db
    .prepare('SELECT * FROM games WHERE id = ? AND user_id = ?')
    .bind(segments[1], user.id)
    .first<GameRow>();
  if (!game) return fail('Game not found.', 404);
  if (game.status !== 'active') return fail('This run is already over.', 409);

  const isAnswer = segments[2] === 'answer';
  const parsed = isAnswer ? runAnswerSchema.safeParse(await body(request)) : null;
  const skipBody = isAnswer ? null : runSkipSchema.safeParse(await body(request));
  if (parsed && !parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check your answer.', 400);
  if (skipBody && !skipBody.success) return fail('Round missing.', 400);

  const roundIds: string[] = JSON.parse(game.question_ids);
  const answered = parseAnswers(game.answers);
  if (answered.length >= RUN_ROUNDS) return fail('This run is already over.', 409);
  const currentId = roundIds[answered.length];
  const roundId = parsed ? parsed.data.roundId : skipBody!.data.roundId;
  if (roundId !== currentId) return fail('That round is not active. Reload the page.', 409);
  const round = roundById(currentId);
  if (!round) return fail('Round data is missing.', 500);

  if (!parsed) {
    const { score, completedAt } = await finishRun(db, user, game, answered);
    const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
    const payload: RunAnswerResponse = {
      accepted: false,
      message: `Time. The run ends after ${answered.length} correct ${answered.length === 1 ? 'answer' : 'answers'}.`,
      score,
      streak: answered.length,
      runOver: true,
      summary: gameSummary(
        { ...game, answers: JSON.stringify(answered), score, status: 'completed', completed_at: completedAt },
        fresh?.points ?? user.points + score,
      ),
    };
    return json(payload);
  }

  const answer = parsed.data.answer.trim();
  const needle = normaliseAnswer(answer);
  const duplicate = answered.find((goal) => normaliseAnswer(goal.answer) === needle);
  if (duplicate) {
    const payload: RunAnswerResponse = {
      accepted: false,
      verdict: 'incorrect',
      message: `${duplicate.answer} is already used in this run. Try another player.`,
      score: roundsScore(answered),
      streak: answered.length,
      runOver: false,
    };
    return json(payload);
  }

  const check = checkRoundAnswer(round, answer);
  const verification = await evaluateAnswer({
    question: { id: round.id, prompt: round.question.prompt },
    answer,
    curated: check.status === 'correct' ? check.entry : undefined,
    cache: d1VerificationCache(db),
    search: searchConfig(env),
  });
  await logVerification(db, round.id, answer, verification.status, verification.notes ?? verification.evidence);

  if (verification.status === 'INCORRECT') {
    if (answered.length + 1 >= RUN_ROUNDS) {
      const { score, completedAt } = await finishRun(db, user, game, answered);
      const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
      const payload: RunAnswerResponse = {
        accepted: false,
        verdict: 'incorrect',
        message: `“${answer}” does not count. The run ends after ${answered.length} correct ${answered.length === 1 ? 'answer' : 'answers'}.`,
        verification,
        score,
        streak: answered.length,
        runOver: true,
        summary: gameSummary(
          { ...game, answers: JSON.stringify(answered), score, status: 'completed', completed_at: completedAt },
          fresh?.points ?? user.points + score,
        ),
      };
      return json(payload);
    }
    const next = pickRound(roundIds, round);
    const nextIds = [...roundIds, next.id];
    const updated = await db
      .prepare(`UPDATE games SET answers = ?, score = ?, question_ids = ? WHERE id = ? AND status = 'active'`)
      .bind(JSON.stringify(answered), roundsScore(answered), JSON.stringify(nextIds), game.id)
      .run();
    if (updated.meta.changes === 0) return fail('This run is already over.', 409);
    const payload: RunAnswerResponse = {
      accepted: false,
      verdict: 'incorrect',
      message: `“${answer}” does not count. Skipped to the next round.`,
      verification,
      score: roundsScore(answered),
      streak: answered.length,
      runOver: false,
      nextRound: roundView(next, answered.length),
    };
    return json(payload);
  }

  if (verification.status !== 'CORRECT' || !verification.rarityRank) {
    const rejection = rejectionFor(answer, verification);
    const verdict =
      rejection.verdict === 'ambiguous'
        ? ('ambiguous' as const)
        : rejection.verdict === 'unverifiable'
          ? ('unverifiable' as const)
          : ('incorrect' as const);
    const payload: RunAnswerResponse = {
      accepted: false,
      verdict,
      message: rejection.message,
      verification,
      score: roundsScore(answered),
      streak: answered.length,
      runOver: false,
    };
    return json(payload);
  }

  const canonical = verification.canonicalName ?? answer;
  if (answered.some((goal) => normaliseAnswer(goal.answer) === normaliseAnswer(canonical))) {
    const payload: RunAnswerResponse = {
      accepted: false,
      verdict: 'incorrect',
      message: `${canonical} is already used in this run. Try another player.`,
      verification,
      score: roundsScore(answered),
      streak: answered.length,
      runOver: false,
    };
    return json(payload);
  }

  const goal = goalByTier(verification.rarityRank);
  const entry: AnsweredGoal = {
    questionId: round.id,
    questionPrompt: round.question.prompt,
    answer: canonical,
    goalId: goal.id,
    goalName: goal.name,
    points: goal.points,
    tier: verification.rarityRank,
    rarityLabel: goal.rarityLabel,
    sources: verification.sources,
    evidence: verification.evidence,
    checkedBy: verification.checkedBy,
  };

  const goals = [...answered, entry];
  const score = roundsScore(goals);
  if (goals.length >= RUN_ROUNDS) {
    const { score: finalScore, completedAt } = await finishRun(db, user, game, goals);
    const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
    const payload: RunAnswerResponse = {
      accepted: true,
      verification,
      goal: entry,
      score: finalScore,
      streak: goals.length,
      runOver: true,
      summary: gameSummary(
        { ...game, answers: JSON.stringify(goals), score: finalScore, status: 'completed', completed_at: completedAt },
        fresh?.points ?? user.points + finalScore,
      ),
    };
    return json(payload);
  }
  const next = pickRound(roundIds, round);
  const nextIds = [...roundIds, next.id];

  const updated = await db
    .prepare(`UPDATE games SET answers = ?, score = ?, question_ids = ? WHERE id = ? AND status = 'active'`)
    .bind(JSON.stringify(goals), score, JSON.stringify(nextIds), game.id)
    .run();
  if (updated.meta.changes === 0) return fail('This run is already over.', 409);

  const payload: RunAnswerResponse = {
    accepted: true,
    verification,
    goal: entry,
    score,
    streak: goals.length,
    nextRound: roundView(next, goals.length),
    runOver: false,
  };
  return json(payload);
}

  /* -------------------------------- Career Path ----------------------- */

  const CAREER_ROUNDS = 7;
  const CAREER_SECONDS = 20;

  function careerRoundView(player: CareerPlayer, index: number): CareerRoundView {
    return {
      index,
      roundId: player.id,
      clubs: player.clubs.map((c) => ({ name: c.name, from: c.from, to: c.to, loan: c.loan })),
      answerCount: 0,
    };
  }

  if (path === '/career/start' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const used = new Set<string>();
    const picked = pickCareerPlayers(CAREER_ROUNDS, used);
    const ids = picked.map((p) => p.id);
    const gameId = crypto.randomUUID();
    const now = Date.now();
    await db.batch([
      db.prepare(`UPDATE games SET status = 'abandoned' WHERE user_id = ? AND status = 'active'`).bind(user.id),
      db.prepare(`INSERT INTO games (id, user_id, question_ids, answers, score, status, started_at) VALUES (?, ?, ?, '[]', 0, 'active', ?)`).bind(gameId, user.id, JSON.stringify(ids), now),
    ]);
    const payload: CareerStartResponse = {
      gameId,
      round: careerRoundView(picked[0], 0),
      seconds: CAREER_SECONDS,
      pointsBalance: user.points,
      totalRounds: CAREER_ROUNDS,
      streak: 0,
      score: 0,
    };
    return json(payload);
  }

  if (segments.length === 3 && segments[0] === 'career' && (segments[2] === 'guess') && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const game = await db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').bind(segments[1], user.id).first<GameRow>();
    if (!game) return fail('Game not found.', 404);
    if (game.status !== 'active') return fail('This game is already finished.', 409);
    const parsed = z.object({ roundId: z.string().min(1), answer: z.string().trim().min(1).max(80), secondsLeft: z.number().min(0).max(CAREER_SECONDS).optional() }).safeParse(await body(request));
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? 'Check your answer.', 400);
    const ids: string[] = JSON.parse(game.question_ids);
    const answered = parseAnswers(game.answers);
    if (answered.length >= CAREER_ROUNDS) return fail('This game is already finished.', 409);
    const currentId = ids[answered.length];
    if (parsed.data.roundId !== currentId) return fail('That round is not active. Reload the page.', 409);
    const player = careerPlayerById(currentId);
    if (!player) return fail('Player data is missing.', 500);
    const q = { id: `career:${player.id}`, category: 'career', prompt: 'career', answers: [{ value: player.name, rarity: 3, aliases: player.aliases }] };
    const match = matchAnswer(q as any, parsed.data.answer);
    if (match.status !== 'correct') {
      return json({ accepted: false, verdict: 'incorrect', message: 'Not quite. Try again.', score: game.score, runOver: false, hintsLeft: 2 } as CareerGuessResponse);
    }
    const secondsLeft = Math.round(parsed.data.secondsLeft ?? 0);
    const roundScore = Math.max(0, Math.min(CAREER_SECONDS, secondsLeft)) * 50;
    const goalEntry: AnsweredGoal = { questionId: `career:${player.id}`, questionPrompt: 'Career Path', answer: player.name, goalId: 'tap-in', goalName: 'Career Path', points: roundScore, tier: 3, rarityLabel: 'Career' };
    const goals = [...answered, goalEntry];
    const score = goals.reduce((s, g) => s + g.points, 0);
    const complete = goals.length === CAREER_ROUNDS;
    const now = Date.now();
    if (complete) {
      const [, credit] = await db.batch([
        db.prepare(`UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ? WHERE id = ? AND status = 'active'`).bind(JSON.stringify(goals), score, now, game.id),
        db.prepare(`UPDATE users SET points = points + ? WHERE id = ? AND EXISTS (SELECT 1 FROM games WHERE id = ? AND status = 'completed' AND completed_at = ?)`).bind(score, user.id, game.id, now),
      ]);
      if (credit.meta.changes === 0) return fail('This game is already finished.', 409);
    } else {
      const updated = await db.prepare(`UPDATE games SET answers = ?, score = ? WHERE id = ? AND status = 'active'`).bind(JSON.stringify(goals), score, game.id).run();
      if (updated.meta.changes === 0) return fail('This game is already finished.', 409);
    }
    const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
    const nextPlayer = complete ? null : careerPlayerById(ids[goals.length]);
    const payload: CareerGuessResponse = {
      accepted: true,
      score,
      roundScore,
      secondsLeft,
      nextRound: nextPlayer ? careerRoundView(nextPlayer, goals.length) : undefined,
      runOver: complete,
    };
    if (complete && fresh) {
      payload.summary = { gameId: game.id, score, goals, completedAt: now, newBalance: fresh.points };
    }
    return json(payload);
  }

  if (segments.length === 3 && segments[0] === 'career' && segments[2] === 'hint' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const game = await db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').bind(segments[1], user.id).first<GameRow>();
    if (!game) return fail('Game not found.', 404);
    if (game.status !== 'active') return fail('This game is already finished.', 409);
    const ids: string[] = JSON.parse(game.question_ids);
    const answered = parseAnswers(game.answers);
    if (answered.length >= CAREER_ROUNDS) return fail('This game is already finished.', 409);
    const currentId = ids[answered.length];
    const p = careerPlayerById(currentId);
    if (!p) return fail('Player data is missing.', 500);
    return json({ position: p.position, country: p.country });
  }

  if (segments.length === 3 && segments[0] === 'career' && segments[2] === 'reveal' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const game = await db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').bind(segments[1], user.id).first<GameRow>();
    if (!game) return fail('Game not found.', 404);
    if (game.status !== 'active') return fail('This game is already finished.', 409);
    const ids: string[] = JSON.parse(game.question_ids);
    const answered = parseAnswers(game.answers);
    if (answered.length >= CAREER_ROUNDS) return fail('This game is already finished.', 409);
    const currentId = ids[answered.length];
    const player = careerPlayerById(currentId);
    if (!player) return fail('Player data is missing.', 500);
    const goalEntry: AnsweredGoal = { questionId: `career:${player.id}`, questionPrompt: 'Career Path', answer: player.name, goalId: 'tap-in', goalName: 'Revealed', points: 0, tier: 3, rarityLabel: 'Revealed', missed: true };
    const goals = [...answered, goalEntry];
    const score = goals.reduce((s, g) => s + g.points, 0);
    const complete = goals.length === CAREER_ROUNDS;
    const now = Date.now();
    if (complete) {
      const [, credit] = await db.batch([
        db.prepare(`UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ? WHERE id = ? AND status = 'active'`).bind(JSON.stringify(goals), score, now, game.id),
        db.prepare(`UPDATE users SET points = points + ? WHERE id = ? AND EXISTS (SELECT 1 FROM games WHERE id = ? AND status = 'completed' AND completed_at = ?)`).bind(score, user.id, game.id, now),
      ]);
      if (credit.meta.changes === 0) return fail('This game is already finished.', 409);
    } else {
      const updated = await db.prepare(`UPDATE games SET answers = ?, score = ? WHERE id = ? AND status = 'active'`).bind(JSON.stringify(goals), score, game.id).run();
      if (updated.meta.changes === 0) return fail('This game is already finished.', 409);
    }
    const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
    const nextPlayer = complete ? null : careerPlayerById(ids[goals.length]);
    const payload: CareerGuessResponse = { accepted: true, revealed: true, revealedName: player.name, score, roundScore: 0, nextRound: nextPlayer ? careerRoundView(nextPlayer, goals.length) : undefined, runOver: complete };
    if (complete && fresh) payload.summary = { gameId: game.id, score, goals, completedAt: now, newBalance: fresh.points };
    return json(payload);
  }

  /* -------------------------------- shop ------------------------------ */

  if (path === '/shop/catalogue' && method === 'GET') {
    return json({ players: PLAYERS, questionCount: QUESTION_BANK.length });
  }

  if (path === '/shop/purchase' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const parsed = playerIdSchema.safeParse(await body(request));
    if (!parsed.success) return fail('Pick a player first.', 400);

    const player = playerById(parsed.data.playerId);
    if (!player) return fail('That player is not in the shop.', 404);

    const owned = await db
      .prepare('SELECT 1 AS owned FROM user_players WHERE user_id = ? AND player_id = ?')
      .bind(user.id, player.id)
      .first<{ owned: number }>();
    if (owned) return fail('You already own this player.', 409);
    if (user.points < player.price) {
      return fail(`You need ${(player.price - user.points).toLocaleString('en-US')} more points.`, 400);
    }

    const debit = await db
      .prepare('UPDATE users SET points = points - ? WHERE id = ? AND points >= ?')
      .bind(player.price, user.id, player.price)
      .run();
    if (debit.meta.changes !== 1) return fail('Not enough points.', 400);

    try {
      await db
        .prepare('INSERT INTO user_players (user_id, player_id, price_paid, acquired_at) VALUES (?, ?, ?, ?)')
        .bind(user.id, player.id, player.price, Date.now())
        .run();
    } catch {
      await db.prepare('UPDATE users SET points = points + ? WHERE id = ?').bind(player.price, user.id).run();
      return fail('You already own this player.', 409);
    }

    await db.prepare('UPDATE users SET active_player = ? WHERE id = ?').bind(player.id, user.id).run();
    const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
    return json(fresh ? await me(db, fresh) : await me(db, user));
  }

  if (path === '/shop/select' && method === 'POST') {
    if (!user) return fail('You must be signed in.', 401);
    const parsed = playerIdSchema.safeParse(await body(request));
    if (!parsed.success) return fail('Pick a player first.', 400);

    const player = playerById(parsed.data.playerId);
    if (!player) return fail('Unknown player.', 404);

    const owned = await db
      .prepare('SELECT 1 AS owned FROM user_players WHERE user_id = ? AND player_id = ?')
      .bind(user.id, player.id)
      .first<{ owned: number }>();
    if (!owned) return fail('Buy this player before you select them.', 403);

    await db.prepare('UPDATE users SET active_player = ? WHERE id = ?').bind(player.id, user.id).run();
    const fresh = await db.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
    return json(await me(db, fresh ?? user));
  }

  /* ---------------------------- leaderboard --------------------------- */

  if (path === '/leaderboard' && method === 'GET') {
    const { results } = await db
      .prepare(
        `SELECT u.username,
                u.active_player,
                COALESCE(SUM(g.score), 0) AS total,
                COALESCE(MAX(g.score), 0) AS best,
                COUNT(*) AS games
           FROM games g
           JOIN users u ON u.id = g.user_id
          WHERE g.status = 'completed'
          GROUP BY u.id
          ORDER BY total DESC, best DESC, u.username ASC
          LIMIT 100`,
      )
      .all<{ username: string; active_player: string; total: number; best: number; games: number }>();

    const leaderboard: LeaderRow[] = (results ?? []).map((row, index) => ({
      rank: index + 1,
      username: row.username,
      totalEarned: row.total,
      bestScore: row.best,
      gamesPlayed: row.games,
      activePlayer: row.active_player,
    }));
    return json({ leaderboard, totalPlayers: leaderboard.length });
  }

  return fail('Unknown API route.', 404);
}
