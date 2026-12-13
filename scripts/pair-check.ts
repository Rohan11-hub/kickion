/**
 * 3-2-1 (club vs country) checks.
 *
 *   npx tsx scripts/pair-check.ts                       # content only
 *   npx tsx scripts/pair-check.ts http://localhost:3000 # content + live run
 *
 * The live pass plays a run: several correct answers, a duplicate answer, a
 * timeout, then a replay.
 */
import {
  ROUNDS,
  checkRoundAnswer,
  roundById,
  validateRounds,
} from '../server/content/pairs/index';
import { PAIR_CLUBS } from '../server/content/pairs/clubs';
import { NATIONAL_TEAMS } from '../server/content/pairs/countries';
import { goalByTier } from '../shared/catalog';
import type { RunAnswerResponse, RunStartResponse } from '../shared/types';

let failures = 0;
const fail = (message: string) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};

/* ------------------------------ content ------------------------------ */

for (const problem of validateRounds()) fail(problem);

if (PAIR_CLUBS.length !== 15) fail(`expected 15 clubs, got ${PAIR_CLUBS.length}`);
if (NATIONAL_TEAMS.length !== 10) fail(`expected 10 countries, got ${NATIONAL_TEAMS.length}`);
if (ROUNDS.length < 30) fail(`only ${ROUNDS.length} playable club + country rounds`);

const expectRound = (id: string, names: string[]) => {
  const round = roundById(id);
  if (!round) {
    fail(`round ${id} is missing`);
    return;
  }
  if (round.answers.length < 3) fail(`${id} has only ${round.answers.length} answers`);
  for (const name of names) {
    const key = round.answers.find((answer) => answer.value === name);
    if (!key) fail(`${id} does not list ${name}`);
  }
};

// The combinations named in the brief.
expectRound('barcelona--brazil', ['Neymar', 'Rivaldo', 'Ronaldinho']);
expectRound('real-madrid--portugal', ['Cristiano Ronaldo', 'Pepe', 'Luís Figo']);
expectRound('man-united--france', ['Éric Cantona', 'Patrice Evra', 'Paul Pogba']);
expectRound('bayern--germany', ['Manuel Neuer', 'Thomas Müller', 'Toni Kroos']);
expectRound('dortmund--belgium', ['Axel Witsel', 'Thorgan Hazard', 'Julien Duranville']);
expectRound('juventus--argentina', ['Carlos Tevez', 'Gonzalo Higuaín', 'Paulo Dybala']);

const barcaBrazil = roundById('barcelona--brazil')!;
if (checkRoundAnswer(barcaBrazil, 'neymar').status !== 'correct') fail('neymar should count for Barcelona + Brazil');
if (checkRoundAnswer(barcaBrazil, 'NEYMAR JR').status !== 'correct') fail('name variants should count');
if (checkRoundAnswer(barcaBrazil, 'Lionel Messi').status === 'correct') fail('Messi must not count for Brazil');
if (checkRoundAnswer(barcaBrazil, 'zzzz qqqq').status !== 'incorrect') fail('junk should be incorrect');
if (checkRoundAnswer(barcaBrazil, 'Harry Kane').status !== 'unrecognised') {
  fail('a known footballer outside the key should be unrecognised');
}

const sizes = ROUNDS.map((round) => round.answers.length);
const usedClubs = new Set(ROUNDS.map((round) => round.club.id));
const usedCountries = new Set(ROUNDS.map((round) => round.country.id));
console.log(
  `Content passed: ${ROUNDS.length} rounds, ${usedClubs.size}/15 clubs, ${usedCountries.size}/10 countries, ${Math.min(...sizes)}-${Math.max(...sizes)} known answers per round.`,
);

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

/* ------------------------------ live run ----------------------------- */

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
    username: `run_${stamp}`,
    email: `run_${stamp}@example.com`,
    password: 'kickion-test-123',
  });
  if (signup.status !== 200 && signup.status !== 201) return fail(`signup ${signup.status}`);

  const start = await call<RunStartResponse>('/321/start', {});
  if (start.status !== 200) return fail(`321/start ${start.status}`);
  const game = start.data;
  if (game.seconds !== 20) fail(`expected 20 seconds, got ${game.seconds}`);
  if (game.streak !== 0 || game.score !== 0) fail('a new run must start at 0');
  if (!game.round?.club?.id || !game.round?.country?.id) fail('start did not return a club + country round');

  let round = game.round;
  let expected = 0;
  const seen = new Set<string>([round.roundId]);

  // Five correct answers in a row.
  for (let index = 0; index < 5; index += 1) {
    const current = roundById(round.roundId)!;
    const answer = current.answers[0].value;
    const res = await call<RunAnswerResponse>(`/321/${game.gameId}/answer`, {
      roundId: round.roundId,
      answer,
    });
    if (res.status !== 200 || !res.data.accepted || !res.data.goal) {
      fail(`round ${index}: "${answer}" rejected (${res.status})`);
      return;
    }
    expected += res.data.goal.points;
    if (res.data.score !== expected) fail(`score ${res.data.score}, expected ${expected}`);
    if (res.data.streak !== index + 1) fail(`streak ${res.data.streak}, expected ${index + 1}`);
    if (res.data.runOver) fail('run ended on a correct answer');
    if (!res.data.nextRound) {
      fail('correct answer did not return the next round');
      return;
    }
    if (seen.has(res.data.nextRound.roundId)) fail(`round ${res.data.nextRound.roundId} repeated in one run`);
    seen.add(res.data.nextRound.roundId);
    round = res.data.nextRound;
  }

  // The same name twice must not count.
  const usedName = roundById(game.round.roundId)!.answers[0].value;
  const duplicate = await call<RunAnswerResponse>(`/321/${game.gameId}/answer`, {
    roundId: round.roundId,
    answer: usedName,
  });
  if (duplicate.data.accepted) fail('a repeated name was accepted');
  if (duplicate.data.runOver) fail('a duplicate answer ended the run');
  if (duplicate.data.streak !== 5) fail(`duplicate changed the streak to ${duplicate.data.streak}`);

  // A wrong answer ends the run when the checker can prove it wrong.
  const wrong = await call<RunAnswerResponse>(`/321/${game.gameId}/answer`, {
    roundId: round.roundId,
    answer: 'zzzz qqqq',
  });
  if (wrong.data.accepted) fail('junk answer accepted');
  if (wrong.data.verification?.status === 'INCORRECT' && !wrong.data.runOver) {
    fail('an INCORRECT answer did not end the run');
  }

  // Timeout ends the run.
  const skip = await call<RunAnswerResponse>(`/321/${game.gameId}/skip`, { roundId: round.roundId });
  if (skip.status !== 200) fail(`skip ${skip.status}`);
  if (!skip.data.runOver) fail('timeout did not end the run');
  if (skip.data.score !== expected) fail(`timeout changed the score to ${skip.data.score}`);
  if (skip.data.summary && skip.data.summary.score !== expected) fail('summary score does not match');

  // The finished run cannot be answered again.
  const late = await call<RunAnswerResponse>(`/321/${game.gameId}/answer`, {
    roundId: round.roundId,
    answer: 'Lionel Messi',
  });
  if (late.status !== 409) fail(`finished run answer returned ${late.status}, expected 409`);

  // A fresh run starts clean and gets a different first combination.
  const replay = await call<RunStartResponse>('/321/start', {});
  if (replay.status !== 200) fail(`replay start ${replay.status}`);
  if (replay.data.gameId === game.gameId) fail('replay reused the old game id');
  if (replay.data.streak !== 0 || replay.data.score !== 0) fail('replay did not start at 0');

  console.log(`Live run passed: 5 correct, duplicate blocked, timeout ended the run, ${expected} points, replay works.`);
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
