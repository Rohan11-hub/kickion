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

## 3-2-1 mode

`/321` is a second game on the same account, shop and leaderboard.

- A game is seven rounds. Each round shows two clubs from the 15 in `clubs.ts`.
- The player has 20 seconds to name a footballer who played for both. A timeout records the
  round as a miss and moves on; missed rounds score nothing.
- The name is matched with the same forgiving matcher as the question game, then the player's
  rarity tier picks the goal and plays the usual celebration.
- Answers are the players who appear in both clubs' lists in `players.ts`. Two clubs only
  become a round when at least seven players link them (`MIN_PAIR_ANSWERS`). A club with fewer
  than seven shared players never appears, so every round always has at least seven answers.

To add a footballer, add one row to `server/content/pairs/players.ts`:

```ts
['Pavel Nedvěd', 5, 'lazio juventus', 'nedved'],
```

Then run `npx tsx scripts/pair-check.ts`. Unknown club ids, duplicate names and clubs without
any pair are reported there.

## Replaceable content

Question wording, rarity tiers, goal mapping, player kit colours and prices are data. The
pixel-art characters are assembled from rectangles, so they can be replaced by a sprite sheet
or licensed artwork without changing the game engine.
