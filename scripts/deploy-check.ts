/**
 * Deploy check: plays a maximum-score game, then buys the cheapest paid player.
 * Run: npx tsx scripts/deploy-check.ts <baseUrl>
 */
import { QUESTION_BANK } from '../server/content/questions';
import type { AnswerResponse, GameStartResponse, GameSummary } from '../shared/types';

const base = process.argv[2] ?? 'http://localhost:3000';
let cookie = '';
const checks: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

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

const post = <T>(path: string, data?: unknown) =>
  call<T>(path, { method: 'POST', body: data ? JSON.stringify(data) : undefined });

const username = `deploy_${Date.now().toString(36)}`;
const signup = await post<{ user: { points: number }; owned: unknown[] }>('/auth/signup', {
  username,
  email: `${username}@example.com`,
  password: 'football123',
});
check('signup', signup.status === 201, `HTTP ${signup.status}`);

async function playGame(round: number, balanceBefore: number): Promise<GameSummary | undefined> {
  const start = await post<GameStartResponse>('/game/start');
  check(`game ${round} starts`, start.status === 200 && start.body.questions.length === 7, `HTTP ${start.status}`);

  let last: AnswerResponse | null = null;
  for (const question of start.body.questions) {
    const bank = QUESTION_BANK.find((item) => item.id === question.id);
    const best = bank ? [...bank.answers].sort((a, b) => b.rarity - a.rarity)[0] : null;
    const res = await post<AnswerResponse>(`/game/${start.body.gameId}/answer`, {
      questionId: question.id,
      answer: best ? best.value : 'x',
    });
    last = res.body;
    if (!res.body.accepted) {
      check(`game ${round}: answer ${question.id} accepted`, false, JSON.stringify(res.body));
      return undefined;
    }
  }
  const summary = (last as AnswerResponse | null)?.summary as GameSummary | undefined;
  check(`game ${round} scored seven answers`, summary?.goals.length === 7, `score ${summary?.score}`);
  check(
    `game ${round} credited`,
    summary?.newBalance === balanceBefore + (summary?.score ?? 0),
    `balance ${summary?.newBalance}`,
  );
  return summary;
}

let balance = 0;
let summary = await playGame(1, balance);
balance = summary?.newBalance ?? 0;
for (let round = 2; summary && balance < 7000 && round <= 3; round += 1) {
  summary = await playGame(round, balance);
  balance = summary?.newBalance ?? balance;
}
check('balance reaches 7,000', balance >= 7000, `balance ${balance}`);

const buy = await post<{ user: { points: number }; owned: { playerId: string }[] }>('/shop/purchase', {
  playerId: 'olise',
});
check('buys Olise for 7,000', buy.status === 200, `HTTP ${buy.status}`);
check('balance after purchase', buy.body.user?.points === balance - 7000, `balance ${buy.body.user?.points}`);
check('Olise owned', Boolean(buy.body.owned?.some((item) => item.playerId === 'olise')));

// Buying and selecting are separate steps in the shop.
const select = await post<{ user: { activePlayer: string } }>('/shop/select', { playerId: 'olise' });
check('Olise selected', select.status === 200 && select.body.user?.activePlayer === 'olise', select.body.user?.activePlayer);

const again = await post('/shop/purchase', { playerId: 'olise' });
check('cannot buy twice', again.status === 409, `HTTP ${again.status}`);

const failed = checks.filter((item) => !item.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exitCode = 1;
