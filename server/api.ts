import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { db, type GameRow, type UserRow } from './db';
import { readLeaderboard, recordLeaderboardEntry } from './leaderboard';
import { attachUser, clearSession, hashPassword, issueSession, rateLimit, requireUser, verifyPassword } from './auth';
import { QUESTION_BANK, checkAnswer, normaliseAnswer, validateBank } from './content/questions';
import { matchAnswer } from './content/answer-match';
import {
  ROUND_SECONDS,
  checkRoundAnswer,
  clubView,
  countryView,
  pickRound,
  roundById,
  validateRounds,
  type ClubCountryRound,
} from './content/pairs';
import {
  careerPlayerById,
  pickCareerPlayers,
  validateCareer,
  type CareerPlayer,
} from './content/career';
import { PLAYERS, QUESTIONS_PER_GAME, DEFAULT_PLAYER_ID, goalByTier, playerById } from '../shared/catalog';
import { evaluateAnswer } from './verify/evaluate';
import { logVerification, sqliteVerificationCache } from './verify/sqlite-cache';
import type {
  AnsweredGoal,
  AnswerResponse,
  GameStartResponse,
  GameSummary,
  PublicUser,
  RecentGame,
  RunAnswerResponse,
  RunRoundView,
  RunStartResponse,
  VerificationResult,
  CareerRoundView,
  CareerStartResponse,
  CareerGuessResponse,
} from '../shared/types';

export const api = Router();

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

api.use(attachUser);

// Local test aid: returns one accepted answer for a prompt at a chosen rarity.
// Only exists when KICKION_DEBUG=1 (never in the worker or a normal server).
if (process.env.KICKION_DEBUG === '1') {
  api.get('/_answer', (req, res) => {
    const prompt = String(req.query.prompt ?? '');
    const tier = Number(req.query.tier ?? '1');
    const question = QUESTION_BANK.find((item) => item.prompt === prompt);
    if (!question) return res.status(404).json({ error: 'question not found' });
    const entry = question.answers.find((item) => item.rarity === tier) ?? question.answers[0];
    return res.json({ answer: entry.value, tier: entry.rarity });
  });

  // Local test aid for 3-2-1: one accepted answer for a club + country round.
  api.get('/_round', (req, res) => {
    const round = roundById(String(req.query.roundId ?? ''));
    if (!round) return res.status(404).json({ error: 'round not found' });
    return res.json({ roundId: round.id, answer: round.answers[0].value, answers: round.answers.length });
  });
}

/* ----------------------------- helpers ----------------------------- */

function publicUser(user: UserRow): PublicUser {
  const stats = db
    .prepare(
      `SELECT COUNT(*) AS games, COALESCE(SUM(score),0) AS earned, COALESCE(MAX(score),0) AS best
         FROM games WHERE user_id = ? AND status = 'completed'`,
    )
    .get(user.id) as { games: number; earned: number; best: number };
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    points: user.points,
    activePlayer: user.active_player,
    createdAt: user.created_at,
    gamesPlayed: stats.games,
    totalEarned: stats.earned,
    bestScore: stats.best,
  };
}

function ownedPlayers(userId: string) {
  return (
    db
      .prepare('SELECT player_id, price_paid, acquired_at FROM user_players WHERE user_id = ?')
      .all(userId) as { player_id: string; price_paid: number; acquired_at: number }[]
  ).map((row) => ({ playerId: row.player_id, pricePaid: row.price_paid, acquiredAt: row.acquired_at }));
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function pickQuestions(userId: string) {
  const seen = db
    .prepare('SELECT question_id FROM seen_questions WHERE user_id = ? ORDER BY seen_at DESC LIMIT 40')
    .all(userId) as { question_id: string }[];
  const seenIds = new Set(seen.map((row) => row.question_id));
  const fresh = QUESTION_BANK.filter((q) => !seenIds.has(q.id));
  const pool = fresh.length >= QUESTIONS_PER_GAME ? fresh : QUESTION_BANK;
  const picked = shuffle(pool).slice(0, QUESTIONS_PER_GAME);

  const stamp = db.prepare(
    `INSERT INTO seen_questions (user_id, question_id, seen_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id, question_id) DO UPDATE SET seen_at = excluded.seen_at`,
  );
  for (const question of picked) stamp.run(userId, question.id, Date.now());

  return picked;
}

function parseAnswers(raw: string): AnsweredGoal[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AnsweredGoal[]) : [];
  } catch {
    return [];
  }
}

/** Live-search settings for this process. The key never leaves the server. */
function searchConfig() {
  return {
    // Project secrets may be named GEMINI_API_KEY or GEMINI_API.
    apiKey: process.env.GEMINI_API_KEY ?? process.env.GEMINI_API,
    model: process.env.GEMINI_MODEL,
  };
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
    message: verification.checkedBy === 'search-unavailable'
      ? 'Live checking is unavailable, so that name cannot be confirmed. Try a known answer, or try again.'
      : 'We could not confirm that answer with a source. Try another spelling or another answer.',
    verification,
  };
}

function gameSummary(game: GameRow, user: UserRow): GameSummary {
  return {
    gameId: game.id,
    score: game.score,
    goals: parseAnswers(game.answers),
    completedAt: game.completed_at ?? Date.now(),
    newBalance: user.points,
  };
}

/* ------------------------------ auth ------------------------------- */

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

api.post('/auth/signup', rateLimit('signup'), (req: Request, res: Response) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check your details.' });
  }
  const { username, email, password } = parsed.data;

  const existing = db
    .prepare('SELECT username, email FROM users WHERE username = ? OR email = ?')
    .get(username, email) as { username: string; email: string } | undefined;
  if (existing) {
    const taken = existing.username.toLowerCase() === username.toLowerCase() ? 'username' : 'email';
    return res.status(409).json({ error: `That ${taken} is already registered.` });
  }

  const { hash, salt } = hashPassword(password);
  const id = randomUUID();
  const now = Date.now();
  db.exec('BEGIN');
  try {
    db.prepare(
      `INSERT INTO users (id, username, email, password_hash, salt, points, active_player, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
    ).run(id, username, email, hash, salt, DEFAULT_PLAYER_ID, now);
    db.prepare('INSERT INTO user_players (user_id, player_id, price_paid, acquired_at) VALUES (?, ?, 0, ?)').run(
      id,
      DEFAULT_PLAYER_ID,
      now,
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
  issueSession(res, id);
  res.status(201).json({ user: publicUser(user), owned: ownedPlayers(id) });
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your username or email.'),
  password: z.string().min(1, 'Enter your password.'),
});

api.post('/auth/login', rateLimit('login'), (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Check your details.' });
  }
  const { identifier, password } = parsed.data;
  const user = db
    .prepare('SELECT * FROM users WHERE username = ? OR email = ?')
    .get(identifier, identifier) as unknown as UserRow | undefined;

  if (!user || !verifyPassword(password, user)) {
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  issueSession(res, user.id);
  res.json({ user: publicUser(user), owned: ownedPlayers(user.id) });
});

api.post('/auth/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

api.get('/auth/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Not signed in.' });
  res.json({ user: publicUser(req.user), owned: ownedPlayers(req.user.id) });
});

/* ----------------------------- account ----------------------------- */

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

api.post('/account/password', requireUser, (req, res) => {
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });
  const user = req.user!;
  if (!verifyPassword(parsed.data.currentPassword, user)) {
    return res.status(401).json({ error: 'Current password is wrong.' });
  }
  const { hash, salt } = hashPassword(parsed.data.newPassword);
  db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(hash, salt, user.id);
  res.json({ ok: true });
});

api.get('/profile', requireUser, (req, res) => {
  const user = req.user!;
  const recent = (
    db
      .prepare(`SELECT * FROM games WHERE user_id = ? AND status = 'completed' ORDER BY completed_at DESC LIMIT 8`)
      .all(user.id) as unknown as GameRow[]
  ).map<RecentGame>((game) => ({
    gameId: game.id,
    score: game.score,
    goals: parseAnswers(game.answers).length,
    completedAt: game.completed_at ?? game.started_at,
    goalsList: parseAnswers(game.answers).map((goal) => ({ goalName: goal.goalName, points: goal.points })),
  }));

  res.json({
    user: publicUser(user),
    owned: ownedPlayers(user.id),
    recent,
    activeGameId:
      (db
        .prepare(`SELECT id FROM games WHERE user_id = ? AND status = 'active' ORDER BY started_at DESC LIMIT 1`)
        .get(user.id) as { id: string } | undefined)?.id ?? null,
  });
});

/* ------------------------------ game ------------------------------- */

api.post('/game/start', requireUser, (req, res) => {
  const user = req.user!;
  const questions = pickQuestions(user.id);
  const gameId = randomUUID();
  // Starting a new game abandons any older unfinished one.
  db.prepare(`UPDATE games SET status = 'abandoned' WHERE user_id = ? AND status = 'active'`).run(user.id);
  db.prepare(
    `INSERT INTO games (id, user_id, question_ids, answers, score, status, started_at)
     VALUES (?, ?, ?, '[]', 0, 'active', ?)`,
  ).run(gameId, user.id, JSON.stringify(questions.map((q) => q.id)), Date.now());

  const payload: GameStartResponse = {
    gameId,
    questions: questions.map((question, index) => ({
      id: question.id,
      category: question.category,
      prompt: question.prompt,
      answerCount: question.answers.length,
      index,
    })),
    pointsBalance: user.points,
  };
  res.json(payload);
});

const answerSchema = z.object({
  questionId: z.string().min(1),
  answer: z.string().trim().min(1, 'Type an answer.').max(80),
});

api.post('/game/:id/answer', requireUser, async (req, res) => {
  const user = req.user!;
  const game = db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').get(req.params.id, user.id) as
    | GameRow
    | undefined;
  if (!game) return res.status(404).json({ error: 'Game not found.' });
  if (game.status !== 'active') return res.status(409).json({ error: 'This game is already finished.' });

  const parsed = answerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const questionIds: string[] = JSON.parse(game.question_ids);
  const answered = parseAnswers(game.answers);
  if (answered.length >= QUESTIONS_PER_GAME) return res.status(409).json({ error: 'This game is already finished.' });

  const currentId = questionIds[answered.length];
  if (parsed.data.questionId !== currentId) {
    return res.status(409).json({ error: 'That question is not active. Reload the page.' });
  }

  const question = QUESTION_BANK.find((q) => q.id === currentId);
  if (!question) return res.status(500).json({ error: 'Question data is missing.' });

  const check = checkAnswer(question, parsed.data.answer);
  const verification = await evaluateAnswer({
    question: { id: question.id, prompt: question.prompt },
    answer: parsed.data.answer,
    curated: check.status === 'correct' ? check.entry : undefined,
    cache: sqliteVerificationCache,
    search: searchConfig(),
  });
  logVerification(question.id, parsed.data.answer, verification.status, verification.notes ?? verification.evidence);

  if (verification.status !== 'CORRECT' || !verification.rarityRank) {
    return res.json(rejectionFor(parsed.data.answer.trim(), verification));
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
  const score = goals.reduce((sum, goalItem) => sum + goalItem.points, 0);
  const complete = goals.length === QUESTIONS_PER_GAME;
  let creditedAt: number | null = null;

  db.exec('BEGIN');
  try {
    if (complete) {
      const now = Date.now();
      const updated = db
        .prepare(
          `UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ?
           WHERE id = ? AND status = 'active'`,
        )
        .run(JSON.stringify(goals), score, now, game.id);
      // Only credit when this request is the one that completed the game.
      if (updated.changes === 1) {
        db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run(score, user.id);
        creditedAt = now;
      }
      db.exec('COMMIT');
    } else {
      db.prepare(`UPDATE games SET answers = ?, score = ? WHERE id = ? AND status = 'active'`).run(
        JSON.stringify(goals),
        score,
        game.id,
      );
      db.exec('COMMIT');
    }
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  // A game that this request finished also goes to the leaderboard in Postgres.
  if (creditedAt !== null) {
    try {
      await recordLeaderboardEntry({
        gameId: game.id,
        username: user.username,
        activePlayer: user.active_player,
        score,
        completedAt: creditedAt,
      });
    } catch (error) {
      // The game and its points are already saved; only the leaderboard row is missing.
      console.error('Could not save the leaderboard entry.', error);
    }
  }

  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
  const payload: AnswerResponse = {
    accepted: true,
    answeredCount: goals.length,
    score,
    lastGoal: entry,
    verification,
    complete,
  };
  if (complete) {
    res.json({ ...payload, summary: gameSummary({ ...game, answers: JSON.stringify(goals), score, status: 'completed', completed_at: Date.now() }, fresh) });
    return;
  }
  res.json(payload);
});

api.post('/game/:id/skip', requireUser, async (req, res) => {
  const user = req.user!;
  const game = db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').get(req.params.id, user.id) as
    | GameRow
    | undefined;
  if (!game) return res.status(404).json({ error: 'Game not found.' });
  if (game.status !== 'active') return res.status(409).json({ error: 'This game is already finished.' });

  const body = z.object({ questionId: z.string().min(1) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Question missing.' });

  const questionIds: string[] = JSON.parse(game.question_ids);
  const answered = parseAnswers(game.answers);
  if (answered.length >= QUESTIONS_PER_GAME) return res.status(409).json({ error: 'This game is already finished.' });
  const currentId = questionIds[answered.length];
  if (body.data.questionId !== currentId) {
    return res.status(409).json({ error: 'That question is not active. Reload the page.' });
  }
  const question = QUESTION_BANK.find((q) => q.id === currentId);
  if (!question) return res.status(500).json({ error: 'Question data is missing.' });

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
  const score = goals.reduce((sum, goalItem) => sum + goalItem.points, 0);
  const complete = goals.length === QUESTIONS_PER_GAME;
  let creditedAt: number | null = null;

  db.exec('BEGIN');
  try {
    if (complete) {
      const now = Date.now();
      const updated = db
        .prepare(
          `UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ?
           WHERE id = ? AND status = 'active'`,
        )
        .run(JSON.stringify(goals), score, now, game.id);
      if (updated.changes === 1) {
        db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run(score, user.id);
        creditedAt = now;
      }
      db.exec('COMMIT');
    } else {
      db.prepare(`UPDATE games SET answers = ?, score = ? WHERE id = ? AND status = 'active'`).run(
        JSON.stringify(goals),
        score,
        game.id,
      );
      db.exec('COMMIT');
    }
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  if (creditedAt !== null) {
    try {
      await recordLeaderboardEntry({
        gameId: game.id,
        username: user.username,
        activePlayer: user.active_player,
        score,
        completedAt: creditedAt,
      });
    } catch (error) {
      console.error('Could not save the leaderboard entry.', error);
    }
  }

  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
  const payload: AnswerResponse = {
    accepted: true,
    answeredCount: goals.length,
    score,
    complete,
  };
  if (complete) {
    res.json({
      ...payload,
      summary: gameSummary(
        { ...game, answers: JSON.stringify(goals), score, status: 'completed', completed_at: Date.now() },
        fresh,
      ),
    });
    return;
  }
  res.json(payload);
});

api.get('/game/:id', requireUser, (req, res) => {
  const user = req.user!;
  const game = db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').get(req.params.id, user.id) as
    | GameRow
    | undefined;
  if (!game) return res.status(404).json({ error: 'Game not found.' });
  if (game.status !== 'completed') return res.status(409).json({ error: 'This game is not finished yet.' });
  res.json({ ...gameSummary(game, user), questionIds: JSON.parse(game.question_ids) });
});

/* ------------------------------ 3-2-1 ------------------------------ */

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
function finishRun(user: UserRow, game: GameRow, goals: AnsweredGoal[]) {
  const score = roundsScore(goals);
  const now = Date.now();
  let creditedAt: number | null = null;
  db.exec('BEGIN');
  try {
    const updated = db
      .prepare(
        `UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ?
         WHERE id = ? AND status = 'active'`,
      )
      .run(JSON.stringify(goals), score, now, game.id);
    if (updated.changes === 1) {
      db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run(score, user.id);
      creditedAt = now;
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { score, creditedAt };
}

async function afterRun(user: UserRow, game: GameRow, score: number, creditedAt: number | null) {
  if (creditedAt === null) return;
  try {
    await recordLeaderboardEntry({
      gameId: game.id,
      username: user.username,
      activePlayer: user.active_player,
      score,
      completedAt: creditedAt,
    });
  } catch (error) {
    console.error('Could not save the leaderboard entry.', error);
  }
}

const RUN_ROUNDS = 7;

api.post('/321/start', requireUser, (req, res) => {
  const user = req.user!;
  const round = pickRound();
  const gameId = randomUUID();
  db.prepare(`UPDATE games SET status = 'abandoned' WHERE user_id = ? AND status = 'active'`).run(user.id);
  db.prepare(
    `INSERT INTO games (id, user_id, question_ids, answers, score, status, started_at)
     VALUES (?, ?, ?, '[]', 0, 'active', ?)`,
  ).run(gameId, user.id, JSON.stringify([round.id]), Date.now());

  const payload: RunStartResponse = {
    gameId,
    round: roundView(round, 0),
    seconds: ROUND_SECONDS,
    pointsBalance: user.points,
    streak: 0,
    score: 0,
  };
  res.json(payload);
});

const runAnswerSchema = z.object({
  roundId: z.string().min(1),
  answer: z.string().trim().min(1, 'Type an answer.').max(80),
});

api.post('/321/:id/answer', requireUser, async (req, res) => {
  const user = req.user!;
  const game = db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').get(req.params.id, user.id) as
    | GameRow
    | undefined;
  if (!game) return res.status(404).json({ error: 'Game not found.' });
  if (game.status !== 'active') return res.status(409).json({ error: 'This run is already over.' });

  const parsed = runAnswerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const roundIds: string[] = JSON.parse(game.question_ids);
  const answered = parseAnswers(game.answers);
  if (answered.length >= RUN_ROUNDS) return res.status(409).json({ error: 'This run is already over.' });
  const currentId = roundIds[answered.length];
  if (parsed.data.roundId !== currentId) {
    return res.status(409).json({ error: 'That round is not active. Reload the page.' });
  }
  const round = roundById(currentId);
  if (!round) return res.status(500).json({ error: 'Round data is missing.' });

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
    return res.json(payload);
  }

  const check = checkRoundAnswer(round, answer);
  const verification = await evaluateAnswer({
    question: { id: round.id, prompt: round.question.prompt },
    answer,
    curated: check.status === 'correct' ? check.entry : undefined,
    cache: sqliteVerificationCache,
    search: searchConfig(),
  });
  logVerification(round.id, answer, verification.status, verification.notes ?? verification.evidence);

  // A wrong answer ends the run. Ambiguous or unverifiable answers do not: the
  // player can try another name while the clock runs.
  if (verification.status === 'INCORRECT') {
    // A wrong answer skips this round instead of ending the run.
    if (answered.length + 1 >= RUN_ROUNDS) {
      const { score, creditedAt } = finishRun(user, game, answered);
      await afterRun(user, game, score, creditedAt);
      const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
      const payload: RunAnswerResponse = {
        accepted: false,
        verdict: 'incorrect',
        message: `“${answer}” does not count. The run ends after ${answered.length} correct ${answered.length === 1 ? 'answer' : 'answers'}.`,
        verification,
        score,
        streak: answered.length,
        runOver: true,
        summary: gameSummary(
          { ...game, answers: JSON.stringify(answered), score, status: 'completed', completed_at: Date.now() },
          fresh,
        ),
      };
      return res.json(payload);
    }
    const next = pickRound(roundIds, round);
    const nextIds = [...roundIds, next.id];
    db.prepare(`UPDATE games SET answers = ?, score = ?, question_ids = ? WHERE id = ? AND status = 'active'`).run(
      JSON.stringify(answered),
      roundsScore(answered),
      JSON.stringify(nextIds),
      game.id,
    );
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
    return res.json(payload);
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
    return res.json(payload);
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
    return res.json(payload);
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
    const { score: finalScore, creditedAt } = finishRun(user, game, goals);
    await afterRun(user, game, finalScore, creditedAt);
    const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
    const payload: RunAnswerResponse = {
      accepted: true,
      verification,
      goal: entry,
      score: finalScore,
      streak: goals.length,
      runOver: true,
      summary: gameSummary(
        { ...game, answers: JSON.stringify(goals), score: finalScore, status: 'completed', completed_at: Date.now() },
        fresh,
      ),
    };
    return res.json(payload);
  }
  const next = pickRound(roundIds, round);
  const nextIds = [...roundIds, next.id];

  db.prepare(`UPDATE games SET answers = ?, score = ?, question_ids = ? WHERE id = ? AND status = 'active'`).run(
    JSON.stringify(goals),
    score,
    JSON.stringify(nextIds),
    game.id,
  );

  const payload: RunAnswerResponse = {
    accepted: true,
    verification,
    goal: entry,
    score,
    streak: goals.length,
    nextRound: roundView(next, goals.length),
    runOver: false,
  };
  res.json(payload);
});

api.post('/321/:id/skip', requireUser, async (req, res) => {
  const user = req.user!;
  const game = db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').get(req.params.id, user.id) as
    | GameRow
    | undefined;
  if (!game) return res.status(404).json({ error: 'Game not found.' });
  if (game.status !== 'active') return res.status(409).json({ error: 'This run is already over.' });

  const body = z.object({ roundId: z.string().min(1) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Round missing.' });

  const roundIds: string[] = JSON.parse(game.question_ids);
  const answered = parseAnswers(game.answers);
  const currentId = roundIds[answered.length];
  if (body.data.roundId !== currentId) {
    return res.status(409).json({ error: 'That round is not active. Reload the page.' });
  }

  const { score, creditedAt } = finishRun(user, game, answered);
  await afterRun(user, game, score, creditedAt);
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
  const payload: RunAnswerResponse = {
    accepted: false,
    message: `Time. The run ends after ${answered.length} correct ${answered.length === 1 ? 'answer' : 'answers'}.`,
    score,
    streak: answered.length,
    runOver: true,
    summary: gameSummary(
      { ...game, answers: JSON.stringify(answered), score, status: 'completed', completed_at: Date.now() },
      fresh,
    ),
  };
  res.json(payload);
});

/* ------------------------------ Career Path ------------------------------ */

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

api.post('/career/start', requireUser, (req, res) => {
  const user = req.user!;
  const used = new Set<string>();
  const picked = pickCareerPlayers(CAREER_ROUNDS, used);
  const ids = picked.map((p) => p.id);
  const gameId = randomUUID();
  db.prepare(`UPDATE games SET status = 'abandoned' WHERE user_id = ? AND status = 'active'`).run(user.id);
  db.prepare(
    `INSERT INTO games (id, user_id, question_ids, answers, score, status, started_at)
     VALUES (?, ?, ?, '[]', 0, 'active', ?)`,
  ).run(gameId, user.id, JSON.stringify(ids), Date.now());

  const payload: CareerStartResponse = {
    gameId,
    round: careerRoundView(picked[0], 0),
    seconds: CAREER_SECONDS,
    pointsBalance: user.points,
    totalRounds: CAREER_ROUNDS,
    streak: 0,
    score: 0,
  };
  res.json(payload);
});

const careerGuessSchema = z.object({
  roundId: z.string().min(1),
  answer: z.string().trim().min(1, 'Type an answer.').max(80),
  secondsLeft: z.number().min(0).max(CAREER_SECONDS).optional(),
});

api.post('/career/:id/guess', requireUser, async (req, res) => {
  const user = req.user!;
  const game = db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').get(req.params.id, user.id) as
    | GameRow
    | undefined;
  if (!game) return res.status(404).json({ error: 'Game not found.' });
  if (game.status !== 'active') return res.status(409).json({ error: 'This game is already finished.' });

  const parsed = careerGuessSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message });

  const ids: string[] = JSON.parse(game.question_ids);
  const answered = parseAnswers(game.answers);
  if (answered.length >= CAREER_ROUNDS) return res.status(409).json({ error: 'This game is already finished.' });
  const currentId = ids[answered.length];
  if (parsed.data.roundId !== currentId) {
    return res.status(409).json({ error: 'That round is not active. Reload the page.' });
  }
  const player = careerPlayerById(currentId);
  if (!player) return res.status(500).json({ error: 'Player data is missing.' });

  // Build a single-answer question so the shared matcher handles spelling.
  const q = {
    id: `career:${player.id}`,
    category: 'career',
    prompt: 'career',
    answers: [{ value: player.name, rarity: 3 as any, aliases: player.aliases }],
  };
  const match = matchAnswer(q as any, parsed.data.answer);
  // matchAnswer imported? need import. We'll handle below.
  const isCorrect = match.status === 'correct';

  if (!isCorrect) {
    const payload: CareerGuessResponse = {
      accepted: false,
      verdict: 'incorrect',
      message: 'Not quite. Try again.',
      score: game.score,
      runOver: false,
      hintsLeft: 2,
    };
    return res.json(payload);
  }

  const secondsLeft = Math.round(parsed.data.secondsLeft ?? 0);
  const roundScore = Math.max(0, Math.min(CAREER_SECONDS, secondsLeft)) * 50;
  const goalEntry: AnsweredGoal = {
    questionId: `career:${player.id}`,
    questionPrompt: 'Career Path',
    answer: player.name,
    goalId: 'tap-in',
    goalName: 'Career Path',
    points: roundScore,
    tier: 3 as any,
    rarityLabel: 'Career',
  };
  const goals = [...answered, goalEntry];
  const score = goals.reduce((s, g) => s + g.points, 0);
  const complete = goals.length === CAREER_ROUNDS;

  let creditedAt: number | null = null;
  db.exec('BEGIN');
  try {
    if (complete) {
      const now = Date.now();
      const updated = db
        .prepare(`UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ? WHERE id = ? AND status = 'active'`)
        .run(JSON.stringify(goals), score, now, game.id);
      if (updated.changes === 1) {
        db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run(score, user.id);
        creditedAt = now;
      }
      db.exec('COMMIT');
    } else {
      db.prepare(`UPDATE games SET answers = ?, score = ? WHERE id = ? AND status = 'active'`).run(JSON.stringify(goals), score, game.id);
      db.exec('COMMIT');
    }
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  if (creditedAt !== null) {
    try {
      await recordLeaderboardEntry({ gameId: game.id, username: user.username, activePlayer: user.active_player, score, completedAt: creditedAt });
    } catch (e) {
      console.error('leaderboard career', e);
    }
  }

  const nextPlayer = complete ? null : careerPlayerById(ids[goals.length]);
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
  const payload: CareerGuessResponse = {
    accepted: true,
    score,
    roundScore,
    secondsLeft,
    nextRound: nextPlayer ? careerRoundView(nextPlayer, goals.length) : undefined,
    runOver: false,
    revealed: false,
  };
  if (complete) {
    payload.runOver = true;
    payload.summary = {
      gameId: game.id,
      score,
      goals,
      completedAt: Date.now(),
      newBalance: fresh.points,
    };
  }
  res.json(payload);
});

api.post('/career/:id/hint', requireUser, (req, res) => {
  const user = req.user!;
  const game = db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').get(req.params.id, user.id) as GameRow | undefined;
  if (!game) return res.status(404).json({ error: 'Game not found.' });
  if (game.status !== 'active') return res.status(409).json({ error: 'This game is already finished.' });
  const ids: string[] = JSON.parse(game.question_ids);
  const answered = parseAnswers(game.answers);
  if (answered.length >= CAREER_ROUNDS) return res.status(409).json({ error: 'This game is already finished.' });
  const currentId = ids[answered.length];
  const p = careerPlayerById(currentId);
  if (!p) return res.status(500).json({ error: 'Player data is missing.' });
  res.json({ position: p.position, country: p.country });
});

api.post('/career/:id/reveal', requireUser, async (req, res) => {
  const user = req.user!;
  const game = db.prepare('SELECT * FROM games WHERE id = ? AND user_id = ?').get(req.params.id, user.id) as GameRow | undefined;
  if (!game) return res.status(404).json({ error: 'Game not found.' });
  if (game.status !== 'active') return res.status(409).json({ error: 'This game is already finished.' });
  const ids: string[] = JSON.parse(game.question_ids);
  const answered = parseAnswers(game.answers);
  if (answered.length >= CAREER_ROUNDS) return res.status(409).json({ error: 'This game is already finished.' });
  const currentId = ids[answered.length];
  const player = careerPlayerById(currentId);
  if (!player) return res.status(500).json({ error: 'Player data is missing.' });

  // Reveal counts as a miss (0 points) and advances.
  const goalEntry: AnsweredGoal = {
    questionId: `career:${player.id}`,
    questionPrompt: 'Career Path',
    answer: player.name,
    goalId: 'tap-in',
    goalName: 'Revealed',
    points: 0,
    tier: 3 as any,
    rarityLabel: 'Revealed',
    missed: true,
  };
  const goals = [...answered, goalEntry];
  const score = goals.reduce((s, g) => s + g.points, 0);
  const complete = goals.length === CAREER_ROUNDS;
  let creditedAt: number | null = null;
  db.exec('BEGIN');
  try {
    if (complete) {
      const now = Date.now();
      const updated = db.prepare(`UPDATE games SET answers = ?, score = ?, status = 'completed', completed_at = ? WHERE id = ? AND status = 'active'`).run(JSON.stringify(goals), score, now, game.id);
      if (updated.changes === 1) { db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run(score, user.id); creditedAt = now; }
      db.exec('COMMIT');
    } else {
      db.prepare(`UPDATE games SET answers = ?, score = ? WHERE id = ? AND status = 'active'`).run(JSON.stringify(goals), score, game.id);
      db.exec('COMMIT');
    }
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  if (creditedAt !== null) {
    try { await recordLeaderboardEntry({ gameId: game.id, username: user.username, activePlayer: user.active_player, score, completedAt: creditedAt }); } catch (e) { console.error(e); }
  }
  const nextPlayer = complete ? null : careerPlayerById(ids[goals.length]);
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
  const payload: CareerGuessResponse = {
    accepted: true,
    revealed: true,
    revealedName: player.name,
    score,
    roundScore: 0,
    nextRound: nextPlayer ? careerRoundView(nextPlayer, goals.length) : undefined,
    runOver: complete,
  };
  if (complete) {
    payload.summary = { gameId: game.id, score, goals, completedAt: Date.now(), newBalance: fresh.points };
  }
  res.json(payload);
});

/* ------------------------------ shop ------------------------------- */

const purchaseSchema = z.object({ playerId: z.string().min(1) });

api.post('/shop/purchase', requireUser, (req, res) => {
  const parsed = purchaseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Pick a player first.' });
  const user = req.user!;
  const player = playerById(parsed.data.playerId);
  if (!player) return res.status(404).json({ error: 'That player is not in the shop.' });

  const owned = db
    .prepare('SELECT 1 AS owned FROM user_players WHERE user_id = ? AND player_id = ?')
    .get(user.id, player.id);
  if (owned) return res.status(409).json({ error: 'You already own this player.' });
  if (user.points < player.price) {
    return res.status(400).json({ error: `You need ${(player.price - user.points).toLocaleString()} more points.` });
  }

  db.exec('BEGIN');
  try {
    const debit = db
      .prepare('UPDATE users SET points = points - ? WHERE id = ? AND points >= ?')
      .run(player.price, user.id, player.price);
    if (debit.changes !== 1) {
      db.exec('ROLLBACK');
      return res.status(400).json({ error: 'Not enough points.' });
    }
    db.prepare('INSERT INTO user_players (user_id, player_id, price_paid, acquired_at) VALUES (?, ?, ?, ?)').run(
      user.id,
      player.id,
      player.price,
      Date.now(),
    );
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }

  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
  res.json({ user: publicUser(fresh), owned: ownedPlayers(user.id) });
});

api.post('/shop/select', requireUser, (req, res) => {
  const parsed = purchaseSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Pick a player first.' });
  const user = req.user!;
  const player = playerById(parsed.data.playerId);
  if (!player) return res.status(404).json({ error: 'Unknown player.' });
  const owned = db
    .prepare('SELECT 1 AS owned FROM user_players WHERE user_id = ? AND player_id = ?')
    .get(user.id, player.id);
  if (!owned) return res.status(403).json({ error: 'Buy this player before you select them.' });

  db.prepare('UPDATE users SET active_player = ? WHERE id = ?').run(player.id, user.id);
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
  res.json({ user: publicUser(fresh), owned: ownedPlayers(user.id) });
});

/* --------------------------- leaderboard ---------------------------- */

api.get('/leaderboard', async (_req, res, next) => {
  try {
    const leaderboard = await readLeaderboard();
    res.json({ leaderboard, totalPlayers: leaderboard.length });
  } catch (error) {
    next(error);
  }
});

/* ---------------------------- catalogue ----------------------------- */

api.get('/shop/catalogue', (_req, res) => {
  res.json({ players: PLAYERS, questionCount: QUESTION_BANK.length });
});

api.use((_req, res) => {
  res.status(404).json({ error: 'Unknown API route.' });
});
