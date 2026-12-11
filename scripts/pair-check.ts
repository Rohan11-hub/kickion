/**
 * 3-2-1 checks.
 *
 *   npx tsx scripts/pair-check.ts                      # content only
 *   npx tsx scripts/pair-check.ts http://localhost:3000 # content + live game
 *
 * The live pass plays a full seven-round game: six correct answers and one
 * timed-out round, then checks the score, the summary and a replay.
 */
import { PAIRS, pairById, checkPairAnswer, validatePairs, PAIR_CLUBS } from '../server/content/pairs/index';
import { goalByTier } from '../shared/catalog';
import type { PairAnswerResponse, PairStartResponse } from '../shared/types';

let failures = 0;
const fail = (message: string) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};

/* ------------------------------ content ------------------------------ */

const problems = validatePairs();
if (problems.length) {
  for (const problem of problems) fail(problem);
}

if (PAIRS.length < 30) fail(`only ${PAIRS.length} playable pairs`);
if (PAIR_CLUBS.length !== 15) fail(`expected 15 clubs, got ${PAIR_CLUBS.length}`);

const answerFor = (pairId: string, name: string) => {
  const pair = pairById(pairId);
  if (!pair) {
    fail(`pair ${pairId} missing`);
    return;
  }
  const check = checkPairAnswer(pair, name);
  if (check.status !== 'correct') fail(`"${name}" not accepted for ${pairId} (${check.status})`);
};

const expectPair = (pairId: string, names: string[]) => {
  const pair = pairById(pairId);
  if (!pair) {
    fail(`pair ${pairId} missing`);
    return;
  }
  for (const name of names) {
    const key = pair.answers.find((answer) => answer.value === name);
    if (!key) fail(`${pairId} does not list ${name}`);
  }
};

// The pair from the brief: Manchester United and Barcelona.
expectPair('barcelona+man-united', ['Marcus Rashford', 'Gerard Piqué', 'Alexis Sánchez']);
answerFor('barcelona+man-united', 'Rashford');
answerFor('barcelona+man-united', 'pique');
answerFor('barcelona+man-united', 'PIQUÉ');
answerFor('barcelona+man-united', '  Gerard   Pique ');

// Other headline pairs.
expectPair('barcelona+psg', ['Lionel Messi', 'Neymar']);
expectPair('real-madrid+juventus', ['Cristiano Ronaldo', 'Zinedine Zidane']);
expectPair('ac-milan+juventus', ['Andrea Pirlo', 'Filippo Inzaghi']);
answerFor('ac-milan+juventus', 'Pirlo');
answerFor('barcelona+psg', 'messi');
answerFor('real-madrid+man-united', 'cristiano ronaldo');

// Name known to the pool but wrong for this pair -> unrecognised.
const manUtdBarca = pairById('barcelona+man-united')!;
if (checkPairAnswer(manUtdBarca, 'Sergio Ramos').status !== 'unrecognised') {
  fail('a known footballer outside the key should be unrecognised');
}
if (checkPairAnswer(manUtdBarca, 'zzzz qqqq').status !== 'incorrect') {
  fail('an unknown name should be incorrect');
}

// Rarity must still map to the fixed goal ladder.
const ladder = [
  [1, 'tap-in', 100],
  [2, 'chip', 200],
  [3, 'header', 350],
  [4, 'volley', 500],
  [5, 'screamer', 650],
  [6, 'curved', 800],
  [7, 'bicycle', 1000],
] as const;
for (const [tier, id, points] of ladder) {
  const goal = goalByTier(tier);
  if (goal.id !== id || goal.points !== points) fail(`tier ${tier} gave ${goal.id} ${goal.points}`);
}

const sizes = PAIRS.map((pair) => pair.answers.length);
const usedClubs = new Set(PAIRS.flatMap((pair) => [pair.clubA.id, pair.clubB.id]));
console.log(
  `Content passed: ${usedClubs.size}/${PAIR_CLUBS.length} clubs in ${PAIRS.length} pairs, ${Math.min(...sizes)}-${Math.max(...sizes)} answers per pair.`,
);

/* ------------------------------ live game ------------------------------ */

const base = (process.argv[2] ?? '').replace(/\/$/, '');
let cookie = '';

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

async function live() {
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const signup = await call<{ user: unknown }>('/auth/signup', {
    username: `pair_${stamp}`,
    email: `pair_${stamp}@example.com`,
    password: 'kickion-test-123',
  });
  if (signup.status !== 200 && signup.status !== 201) return fail(`signup ${signup.status}`);

  const start = await call<PairStartResponse>('/321/start', {});
  if (start.status !== 200) return fail(`321/start ${start.status}`);
  const game = start.data;
  if (game.rounds.length !== 7) fail(`expected 7 rounds, got ${game.rounds.length}`);
  if (game.seconds !== 20) fail(`expected 20 seconds, got ${game.seconds}`);

  let expected = 0;
  for (let index = 0; index < game.rounds.length; index += 1) {
    const round = game.rounds[index];
    const pair = pairById(round.pairId);
    if (!pair) {
      fail(`round ${index} has unknown pair ${round.pairId}`);
      continue;
    }
    if (round.clubA.id === round.clubB.id) fail(`round ${index} pairs a club with itself`);

    // One timed-out round in the middle.
    if (index === 2) {
      const skip = await call<PairAnswerResponse>(`/321/${game.gameId}/skip`, {
        questionId: round.pairId,
      });
      if (skip.status !== 200 || !skip.data.skipped) fail(`skip ${index} failed (${skip.status})`);
      if (skip.data.score !== expected) fail(`score after skip ${skip.data.score}, expected ${expected}`);
      if (skip.data.complete) fail('game completed on a skip with rounds left');
      continue;
    }

    const entry = pair.answers[0];
    const wrong = await call<PairAnswerResponse>(`/321/${game.gameId}/answer`, {
      questionId: round.pairId,
      answer: 'zzzz qqqq',
    });
    if (wrong.data.accepted) fail(`junk answer accepted in round ${index}`);
    if (wrong.data.verdict !== 'incorrect') fail(`junk verdict ${wrong.data.verdict}`);

    const res = await call<PairAnswerResponse>(`/321/${game.gameId}/answer`, {
      questionId: round.pairId,
      answer: entry.value,
    });
    if (res.status !== 200 || !res.data.accepted || !res.data.lastGoal) {
      fail(`round ${index}: "${entry.value}" rejected (${res.status})`);
      continue;
    }
    expected += goalByTier(entry.rarity).points;
    if (res.data.score !== expected) fail(`score ${res.data.score}, expected ${expected}`);
    if (index < 6 && res.data.complete) fail(`game completed at round ${index}`);

    if (index === 6) {
      if (!res.data.complete || !res.data.summary) fail('final round did not finish the game');
      else {
        const summary = res.data.summary;
        if (summary.score !== expected) fail(`summary score ${summary.score}, expected ${expected}`);
        if (summary.goals.length !== 7) fail(`summary has ${summary.goals.length} rounds`);
        if (summary.goals.filter((goal) => goal.missed).length !== 1) fail('summary missed count is not 1');
        if (summary.newBalance !== expected) fail(`balance ${summary.newBalance}, expected ${expected}`);
      }
    }
  }

  if (expected <= 0) fail(`game score ${expected} is not positive`);

  const again = await call<PairAnswerResponse>(`/321/${game.gameId}/answer`, {
    questionId: game.rounds[6].pairId,
    answer: 'Lionel Messi',
  });
  if (again.status !== 409) fail(`finished game answer returned ${again.status}, expected 409`);

  const replay = await call<PairStartResponse>('/321/start', {});
  if (replay.status !== 200) fail(`replay start ${replay.status}`);
  if (replay.data.gameId === game.gameId) fail('replay reused the old game id');

  console.log(`Live game passed: 7 rounds, 6 goals + 1 miss, ${expected} points, replay works.`);
}

async function main() {
  if (base) await live();
  if (failures) {
    console.error(`\n${failures} 3-2-1 check(s) failed.`);
    process.exit(1);
  }
  console.log('3-2-1 checks passed.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
