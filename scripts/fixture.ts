/**
 * Creates a test account with points by playing full games through the API.
 * Prints JSON with { username, password, points, gameId } for browser testing.
 */
import { QUESTION_BANK } from '../server/content/questions';
import type { GameStartResponse, AnswerResponse } from '../shared/types';

const base = process.argv[2] ?? 'http://localhost:3000';
let cookie = '';

async function call<T>(path: string, init?: RequestInit): Promise<T> {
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
  if (!res.ok) throw new Error(`${path} → ${res.status} ${text}`);
  return JSON.parse(text) as T;
}

async function main() {
  const username = `uitester_${Math.random().toString(36).slice(2, 6)}`;
  const password = 'kickion123';
  await call('/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ username, email: `${username}@example.com`, password }),
  });

  let gameId = '';
  let points = 0;
  for (let round = 0; round < 4; round += 1) {
    const start = await call<GameStartResponse>('/game/start', { method: 'POST' });
    for (const question of start.questions) {
      const source = QUESTION_BANK.find((item) => item.id === question.id)!;
      // Pick a high rarity answer so the fixture account can buy players.
      const answer = [...source.answers].sort((a, b) => b.rarity - a.rarity)[0];
      const res = await call<AnswerResponse>(`/game/${start.gameId}/answer`, {
        method: 'POST',
        body: JSON.stringify({ questionId: question.id, answer: answer.value }),
      });
      if (res.summary) {
        points = res.summary.newBalance;
        gameId = start.gameId;
      }
    }
  }

  console.log(JSON.stringify({ username, password, points, gameId }));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
