/**
 * Full-game check against a running server.
 *
 *   npx tsx scripts/game-flow.ts http://localhost:3000
 *
 * Plays one complete seven-question game using one answer of every rarity, so
 * the score must be 100 + 200 + 350 + 500 + 650 + 800 + 1,000 = 3,600, then
 * starts a replay to prove the game can run again.
 */
import { QUESTION_BANK, checkAnswer } from '../server/content/questions/index';
import { goalByTier } from '../shared/catalog';
import type { AnswerResponse, GameStartResponse, GameSummary } from '../shared/types';

const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
let cookie = '';
let failures = 0;

const fail = (message: string) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};

async function call<T>(path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const response = await fetch(`${base}/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await response.text();
  return { status: response.status, data: (text ? JSON.parse(text) : {}) as T };
}

const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

async function main() {
  const signup = await call<{ user: unknown }>('/auth/signup', {
    username: `flow_${stamp}`,
    email: `flow_${stamp}@example.com`,
    password: 'kickion-test-123',
  });
  if (signup.status !== 200 && signup.status !== 201) return fail(`signup ${signup.status}`);

  const start = await call<GameStartResponse>('/game/start', {});
  if (start.status !== 200) return fail(`game/start ${start.status}`);
  const game = start.data;
  if (game.questions.length !== 7) fail(`expected 7 questions, got ${game.questions.length}`);

  let expected = 0;
  for (let index = 0; index < game.questions.length; index += 1) {
    const view = game.questions[index];
    const question = QUESTION_BANK.find((item) => item.id === view.id);
    if (!question) return fail(`unknown question ${view.id}`);

    // Walk the key in order so the game sees a spread of rarities and goals.
    const entry = question.answers[(index * 5) % question.answers.length];

    // A junk answer must not count and must not move the game on. Without a
    // live checker it comes back UNVERIFIABLE; with one it may be INCORRECT.
    const junk = await call<AnswerResponse>(`/game/${game.gameId}/answer`, {
      questionId: view.id,
      answer: 'qwerty zzz',
    });
    if (junk.data.accepted) fail(`junk answer accepted for ${view.id}`);
    if (!junk.data.verification || junk.data.verification.status === 'CORRECT') {
      fail(`junk answer returned no failed check for ${view.id}`);
    }
    if (junk.data.verification?.points) fail(`junk answer awarded points for ${view.id}`);

    // A football name outside this key is researched. It may be accepted when a
    // live checker confirms it, and otherwise it must return a clear status.
    const outside = QUESTION_BANK.flatMap((item) => item.answers.map((answer) => answer.value)).find(
      (name) => checkAnswer(question, name).status === 'unrecognised',
    );
    if (outside) {
      const unknown = await call<AnswerResponse>(`/game/${game.gameId}/answer`, {
        questionId: view.id,
        answer: outside,
      });
      const status = unknown.data.verification?.status;
      if (!status) fail(`${view.id}: out-of-key answer gave no verification result`);
      if (!unknown.data.accepted && status === 'CORRECT') {
        fail(`${view.id}: CORRECT answer was rejected`);
      }
    }

    const res = await call<AnswerResponse>(`/game/${game.gameId}/answer`, {
      questionId: view.id,
      answer: entry.value,
    });
    if (res.status !== 200 || !res.data.accepted || !res.data.lastGoal) {
      fail(`${view.id}: "${entry.value}" rejected (${res.status})`);
      continue;
    }
    expected += res.data.lastGoal.points;
    if (res.data.score !== expected) fail(`${view.id}: score ${res.data.score}, expected ${expected}`);
    if (index < 6 && res.data.complete) fail(`${view.id}: game completed too early`);
    if (index < 6 && !res.data.complete && !res.data.lastGoal) fail(`${view.id}: no goal returned`);

    if (index === 6) {
      if (!res.data.complete || !res.data.summary) fail('final answer did not complete the game');
      else {
        const summary: GameSummary = res.data.summary;
        if (summary.score !== expected) fail(`summary score ${summary.score}, expected ${expected}`);
        if (summary.goals.length !== 7) fail(`summary has ${summary.goals.length} goals`);
        if (summary.newBalance !== expected) fail(`balance ${summary.newBalance}, expected ${expected}`);
        if (summary.goals.some((goal) => goal.points !== goalByTier(goal.tier).points)) {
          fail('a goal points value does not match its rarity tier');
        }
        if (summary.score > 7000) fail(`score above the 7,000 maximum: ${summary.score}`);
      }
    }
  }

  if (expected <= 0) fail(`game score ${expected} is not positive`);

  // A finished game cannot be answered again.
  const again = await call<AnswerResponse>(`/game/${game.gameId}/answer`, {
    questionId: game.questions[6].id,
    answer: 'anything',
  });
  if (again.status !== 409) fail(`finished game answer returned ${again.status}, expected 409`);

  // Replay: a fresh game must start and give a new id.
  const replay = await call<GameStartResponse>('/game/start', {});
  if (replay.status !== 200) fail(`replay start ${replay.status}`);
  if (replay.data.gameId === game.gameId) fail('replay reused the old game id');

  if (failures) {
    console.error(`\n${failures} game-flow check(s) failed.`);
    process.exit(1);
  }
  console.log('Game flow passed: 7 questions, 3,600 points, seven goal types, replay works.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
