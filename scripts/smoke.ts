/**
 * End-to-end smoke test for the KICKION API.
 * Run against a live server: npx tsx scripts/smoke.ts [baseUrl]
 * It creates a throwaway account, plays a full game and checks scoring rules.
 */
import { QUESTION_BANK } from '../server/content/questions';
import { goalByTier } from '../shared/catalog';
import type { GameStartResponse, GameSummary, AnswerResponse } from '../shared/types';

const base = process.argv[2] ?? 'http://localhost:3000';
let cookie = '';

async function call<T>(path: string, init?: RequestInit): Promise<{ status: number; body: T }> {
  const res = await fetch(`${base}/api${path}`, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as T };
}

const checks: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

async function main() {
  const suffix = Math.random().toString(36).slice(2, 8);
  const username = `tester_${suffix}`;

  const signup = await call<{ user: { points: number; activePlayer: string }; owned: unknown[] }>('/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ username, email: `${username}@example.com`, password: 'kickion123' }),
  });
  check('signup creates account', signup.status === 201, `HTTP ${signup.status}`);
  check('starter player granted', signup.body.owned?.length === 1 && signup.body.user.activePlayer === 'rookie');

  const badPurchase = await call<{ error: string }>('/shop/purchase', {
    method: 'POST',
    body: JSON.stringify({ playerId: 'neymar' }),
  });
  check('cannot buy without points', badPurchase.status === 400, badPurchase.body.error);

  const start = await call<GameStartResponse>('/game/start', { method: 'POST' });
  check('game starts with 7 questions', start.body.questions?.length === 7);
  check('questions are unique', new Set(start.body.questions.map((q) => q.id)).size === 7);

  let expected = 0;
  let lastSummary: GameSummary | undefined;
  for (const [index, question] of start.body.questions.entries()) {
    const source = QUESTION_BANK.find((item) => item.id === question.id)!;
    const answer = source.answers.find((entry) => entry.rarity === 3) ?? source.answers[0];
    const expectedPoints = goalByTier(answer.rarity).points;
    expected += expectedPoints;

    const res = await call<AnswerResponse>(`/game/${start.body.gameId}/answer`, {
      method: 'POST',
      body: JSON.stringify({ questionId: question.id, answer: answer.value }),
    });
    check(`answer ${index + 1} accepted`, res.body.accepted === true, `${answer.value} → ${expectedPoints}`);
    if (index < 6) {
      check(`score after ${index + 1}`, res.body.score === expected, `${res.body.score}/${expected}`);
    } else {
      lastSummary = res.body.summary;
      check('final score correct', lastSummary?.score === expected, `${lastSummary?.score}/${expected}`);
    }
  }

  const replay = await call<{ error: string }>(`/game/${start.body.gameId}/answer`, {
    method: 'POST',
    body: JSON.stringify({ questionId: start.body.questions[6].id, answer: 'Messi' }),
  });
  check('finished game refuses more answers', replay.status === 409);

  const me = await call<{ user: { points: number } }>('/auth/me');
  check('points credited once', me.body.user.points === expected, `${me.body.user.points}/${expected}`);

  const results = await call<GameSummary>(`/game/${start.body.gameId}`);
  check('result can be re-read', results.status === 200 && results.body.goals.length === 7);

  if (lastSummary && lastSummary.newBalance !== expected) {
    check('summary balance matches', false, `${lastSummary.newBalance}/${expected}`);
  }

  const select = await call('/shop/select', { method: 'POST', body: JSON.stringify({ playerId: 'rookie' }) });
  check('selecting owned player works', select.status === 200);

  const unowned = await call('/shop/select', { method: 'POST', body: JSON.stringify({ playerId: 'messi' }) });
  check('cannot select unowned player', unowned.status === 403);

  const profile = await call<{ user: { gamesPlayed: number; bestScore: number }; recent: unknown[] }>('/profile');
  check('profile shows the game', profile.body.user.gamesPlayed === 1 && profile.body.recent.length === 1);

  const board = await call<{ leaderboard: { username: string }[] }>('/leaderboard');
  check('leaderboard lists the account', board.body.leaderboard.some((row) => row.username === username));

  const failed = checks.filter((entry) => !entry.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`);
  if (failed.length) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
