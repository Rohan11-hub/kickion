# KICKION

A football rarity arcade game. Seven questions per game. Each accepted answer has a rarity,
and the rarity decides which of the seven goal types you score, and how many points.

Your game score **is** your currency. Spend it in the shop on football players, then select one
and they perform the kick-ups on the homepage and stand on the pitch during games.

## Stack

- React 18 + TypeScript + Vite
- Tailwind CSS (design tokens in `tailwind.config.js`)
- Express API + SQLite (`node:sqlite`, database file in `data/kickion.db`)
- Sessions: signed, http-only JWT cookie; passwords hashed with scrypt
- Pixel art: generated SVG sprites from a rectangle model (`src/game/sprite.ts`)

## Run

```bash
npm install
npm run dev      # Vite middleware + API on http://localhost:3000

npm run build    # typecheck + production build
npm start        # serve dist/ + API on PORT (default 3000)
```

Environment variables (optional):

| Name | Default | Use |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `JWT_SECRET` | generated into `data/session-secret` | cookie signing key |
| `DATA_DIR` | `./data` | SQLite database folder |
| `COOKIE_SECURE` | `false` | set `true` behind HTTPS |

## Rules in code

- `shared/catalog.ts` — the seven goal types (fixed names and points), the player shop roster
  with prices, and `MAX_GAME_SCORE` (7 × 1,000).
- `server/content/questions/*` — the question bank (120 questions, 5 categories). Add a question
  with `q(...)` and answers with `a(value, rarity, ...aliases)`. Rarity 1 = most common answer
  (Tap-in), 7 = rarest (Bicycle Kick).
- `server/api.ts` — server-side answer checking, scoring, one-time point credit, purchases and
  player selection. The client never sees an answer key.
- `server/content/pairs/*` — the 3-2-1 mode: `clubs.ts` (the 15 clubs), `players.ts` (a player
  table with every listed club they played for) and `index.ts`, which builds the playable
  club pairs and their answer keys.

## Checks

```bash
npx tsc -p tsconfig.json --noEmit
npx tsx scripts/smoke.ts          # full API game flow against a running server
npx tsx scripts/answer-check.ts   # answer key + forgiving matching, no server needed
npx tsx scripts/game-flow.ts      # seven answers, worth a full game, then a replay
npx tsx scripts/pair-check.ts     # 3-2-1 content; add a URL to play a full game
npx tsx scripts/fixture.ts        # builds a test account with points for UI testing
npm run verify-check              # answer statuses and rarity, no network needed
```

## Deploy (Cloudflare Workers + D1)

The public build runs as a Worker on Sites, because Sites does not host Node processes.

```bash
npm run build        # client -> dist/
npm run worker:build # worker -> worker/dist/worker.js + worker/manifest.json
```

Then deploy `worker/manifest.json` to the site. The Worker uses the `DB` D1 binding and
creates its tables on the first request; the client stays the same. Local `npm run dev`
still uses Express + SQLite, so both servers keep the same API routes.

`npx tsx scripts/deploy-check.ts <url>` plays two games and buys a player against a
deployed site.

## Answer checking (live search) and rarity

Every submitted answer is checked on the server in three steps:

1. **Curated key.** `server/content/questions/*` is the question-specific answer
   and rarity dataset. A name in the key is answered from the dataset, with no
   network call.
2. **Cache.** `answer_verifications` keeps earlier live results, so the same
   name is not searched twice. Only `CORRECT` and `INCORRECT` are cached.
3. **Live search.** Anything else goes to Google Gemini with Google Search
   grounding (`server/verify/gemini.ts`). The result is one of four statuses:
   `CORRECT`, `INCORRECT`, `AMBIGUOUS` or `UNVERIFIABLE`.

A `CORRECT` result with no grounded source is downgraded to `UNVERIFIABLE`: a
model guess never scores. Only `CORRECT` awards points; the other three leave
the round open so the player can try again.

Rarity is a separate step. The curated key sets the tier for its answers.
Answers confirmed by live search get a stable tier from the question id and the
canonical name, and that tier is written to `answer_rarity`, so the same answer
always earns the same goal. Search ranking and model output never pick the goal.

Set the key as a server secret (never in the client):

| Name | Use |
| --- | --- |
| `GEMINI_API_KEY` | Google AI Studio key with the Generative Language API |
| `GEMINI_MODEL` | Optional, defaults to `gemini-2.5-flash` |

Without a key the game still runs: curated answers score normally, and any other
name comes back `UNVERIFIABLE` with no points.

## Answers, goals and scoring

Each answer is validated on the server:

1. `server/content/questions/*.ts` holds the questions and their answers (name, aliases, rarity).
2. `server/content/answer-match.ts` matches typed input: case, accents, punctuation, extra
   spaces, name order, initials, nicknames and one-letter typos are ignored.
3. `server/content/questions/index.ts` returns one of three verdicts: `correct`,
   `unrecognised` (we know the name, but this question's key has no entry) or `incorrect`.
   A missing key entry is never reported as simply wrong.
4. The rarity tier picks the goal, then `src/components/GoalAnimation.tsx` plays that goal's
   celebration. The next question only starts when the animation ends.

To add an accepted answer, add a line to the question in `server/content/questions/` and run
`npx tsx scripts/answer-check.ts`. No gameplay code changes. Unused rarities are fine;
every question needs at least two tiers.

## 3-2-1 mode (club vs country)

`/321` is a run game on the same account, shop and leaderboard.

- Each round shows one club from the 15 in `clubs.ts` and one national team from the 10 in
  `countries.ts`.
- The player has 20 seconds to name a footballer who made a senior first-team appearance for
  the club and won a senior cap for the country. Loans and former players count; youth-only
  spells and contract-only moves do not.
- A correct answer adds one to the streak, scores the goal for that answer's rarity and loads a
  new random club + country. A wrong answer or a timeout ends the run and banks the score.
- The same name cannot be used twice in one run.
- Every club × country pair is playable: 15 × 10 = 150 rounds. The dataset below is the
  ranking table, so a listed name scores at once. Any other name goes to the live search
  checker, and only a sourced yes counts.

To add a footballer, add one row to `server/content/pairs/club-country.ts`:

```ts
['Pavel Nedvěd', 4, 'italy', 'juventus', 'nedved'],
```

Row shape: name, rarity tier, country id, club ids, aliases. Then run
`npx tsx scripts/pair-check.ts`. Unknown club or country ids, duplicate names and thin rounds
are reported there.

## Replaceable content

Question wording, rarity tiers, goal mapping, player kit colours and prices are data. The
pixel-art characters are assembled from rectangles, so they can be replaced by a sprite sheet
or licensed artwork without changing the game engine.
