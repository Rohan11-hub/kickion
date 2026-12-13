/**
 * Offline checks for the answer verification and rarity engine.
 *
 * No network and no API key needed: a fake transport plays the part of the
 * Google Gemini + Google Search call.
 *
 *   npx tsx scripts/verify-check.ts
 */
import { evaluateAnswer, type VerificationCache } from '../server/verify/evaluate';
import { stableTier } from '../server/verify/rarity';
import { a, type AnswerEntry } from '../server/content/question-types';
import { GOALS } from '../shared/catalog';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function memoryCache(): VerificationCache & { tiers: Map<string, number>; saved: number } {
  const results = new Map<string, { payload: any }>();
  const tiers = new Map<string, number>();
  const store = {
    tiers,
    saved: 0,
    async getVerification(questionId: string, answerKey: string) {
      return results.get(`${questionId}::${answerKey}`) ?? null;
    },
    async saveVerification(questionId: string, answerKey: string, result: any) {
      store.saved += 1;
      results.set(`${questionId}::${answerKey}`, { payload: result });
    },
    async getRarity(questionId: string, answerKey: string) {
      return tiers.get(`${questionId}::${answerKey}`) ?? null;
    },
    async saveRarity(questionId: string, answerKey: string, tier: number) {
      tiers.set(`${questionId}::${answerKey}`, tier);
    },
  };
  return store;
}

/** Fake Gemini: returns the given JSON and grounding sources. */
function fakeFetch(verdict: string, sources: { uri: string; title: string }[] = [], confidence = 0.9) {
  const calls: string[] = [];
  const impl = (async (_url: string, init: any) => {
    calls.push(String(init?.body ?? ''));
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      verdict,
                      canonicalName: 'Neymar da Silva Santos Júnior',
                      evidence: 'Neymar played for Barcelona 2013-2017 and Paris Saint-Germain 2017-2023.',
                      confidence,
                      notes: '',
                    }),
                  },
                ],
              },
              groundingMetadata: { groundingChunks: sources.map((s) => ({ web: s })) },
            },
          ],
        };
      },
    } as unknown as Response;
  }) as unknown as typeof fetch;
  return { impl, calls };
}

const question = {
  id: 'test-barca-psg',
  prompt: 'Name a footballer who played for both Barcelona and PSG.',
};

const curated: AnswerEntry = a('Lionel Messi', 7);
const source = { uri: 'https://www.fcbarcelona.com/en/players/neymar', title: 'Neymar — FC Barcelona' };

async function main() {
  /* 1. Curated answers keep their dataset tier and skip the live search. */
  {
    const f = fakeFetch('CORRECT', [source]);
    const result = await evaluateAnswer({
      question,
      answer: 'messi',
      curated,
      cache: memoryCache(),
      search: { apiKey: 'test-key', fetchImpl: f.impl },
    });
    check('curated answer is CORRECT', result.status === 'CORRECT');
    check('curated answer uses the dataset tier', result.rarityRank === 7);
    check('curated answer awards Bicycle Kick', result.goalId === 'bicycle' && result.points === 1000);
    check('curated answer needs no network call', f.calls.length === 0);
    check('curated result is flagged as dataset', result.checkedBy === 'dataset');
  }

  /* 2. A live, sourced answer scores with a stable tier. */
  {
    const f = fakeFetch('CORRECT', [source]);
    const cache = memoryCache();
    const result = await evaluateAnswer({
      question,
      answer: 'neymar',
      cache,
      search: { apiKey: 'test-key', fetchImpl: f.impl },
    });
    check('live sourced answer is CORRECT', result.status === 'CORRECT');
    check('live answer keeps its canonical name', result.canonicalName?.startsWith('Neymar') === true);
    check('live answer returns the source', result.sources.length === 1 && result.sources[0].url === source.uri);
    check('live answer has evidence', result.evidence.length > 10);
    check('live answer gets a tier 1-7', typeof result.rarityRank === 'number' && result.rarityRank >= 1 && result.rarityRank <= 7);
    check('live answer gets a goal and points', Boolean(result.goalId) && (result.points ?? 0) > 0);
    check('live tier is stored in the rarity dataset', cache.tiers.size === 1);
    check('the model call carried the search tool', f.calls[0].includes('google_search'));
  }

  /* 3. Same answer, same tier, even with a fresh cache. */
  {
    const first = await evaluateAnswer({
      question,
      answer: 'neymar',
      cache: memoryCache(),
      search: { apiKey: 'k', fetchImpl: fakeFetch('CORRECT', [source]).impl },
    });
    const second = await evaluateAnswer({
      question,
      answer: 'Neymar Jr',
      cache: memoryCache(),
      search: { apiKey: 'k', fetchImpl: fakeFetch('CORRECT', [source]).impl },
    });
    check('repeat answer keeps the same rarity', first.rarityRank === second.rarityRank);
    check('stableTier is deterministic', stableTier('q1', 'Neymar') === stableTier('q1', 'neymar'));
  }

  /* 4. No source means no acceptance. */
  {
    const result = await evaluateAnswer({
      question,
      answer: 'somebody',
      cache: memoryCache(),
      search: { apiKey: 'k', fetchImpl: fakeFetch('CORRECT', []).impl },
    });
    check('CORRECT without a source becomes UNVERIFIABLE', result.status === 'UNVERIFIABLE');
    check('an unverified answer awards no points', result.points === undefined);
    check('an unverified answer is retryable', result.retryable === true);
  }

  /* 5. Incorrect is rejected and cached; ambiguous is not cached. */
  {
    const cache = memoryCache();
    const incorrect = await evaluateAnswer({
      question,
      answer: 'harry kane',
      cache,
      search: { apiKey: 'k', fetchImpl: fakeFetch('INCORRECT', [source]).impl },
    });
    check('live incorrect answer is INCORRECT', incorrect.status === 'INCORRECT');
    check('incorrect answer awards no points', incorrect.points === undefined);
    check('incorrect answer is cached', cache.saved === 1);

    const ambiguous = await evaluateAnswer({
      question,
      answer: 'ronaldo',
      cache,
      search: { apiKey: 'k', fetchImpl: fakeFetch('AMBIGUOUS', [source]).impl },
    });
    check('ambiguous answer is AMBIGUOUS', ambiguous.status === 'AMBIGUOUS');
    check('ambiguous answer awards no points', ambiguous.points === undefined);
    check('ambiguous answer is retryable', ambiguous.retryable === true);
  }

  /* 6. No API key fails closed. */
  {
    const result = await evaluateAnswer({ question, answer: 'neymar', cache: memoryCache(), search: {} });
    check('missing key gives UNVERIFIABLE', result.status === 'UNVERIFIABLE');
    check('missing key is marked search-unavailable', result.checkedBy === 'search-unavailable');
    check('missing key awards no points', result.points === undefined);
  }

  /* 7. Every tier is reachable and maps to the right goal. */
  {
    const tiers = new Set<number>();
    for (let i = 0; i < 400; i += 1) tiers.add(stableTier('tier-spread', `Player ${i}`));
    check('rarity hash covers all seven tiers', tiers.size === 7, [...tiers].sort().join(','));
    check('point ladder matches the game rules', GOALS.map((g) => g.points).join(',') === '100,200,350,500,650,800,1000');
  }

  console.log(`\n${passed}/${passed + failed} checks passed`);
  if (failed > 0) process.exit(1);
}

void main();
