import { goalByTier, type RarityTier } from '../../../shared/catalog';
import { matchAnswer, normaliseAnswer } from '../answer-match';
import type { AnswerEntry, Question } from '../question-types';
import { PAIR_CLUBS, PAIR_CLUB_IDS, type PairClub } from './clubs';
import { PAIR_PLAYERS, type PairPlayer } from './players';

/**
 * 3-2-1 mode: two clubs are shown, the player names a footballer who played for
 * both within 20 seconds.
 *
 * The mode reads from the club table (`clubs.ts`) and the player table
 * (`players.ts`). Pairs, answer keys and rarities are all built here, so adding
 * a footballer to `players.ts` is the only step needed to grow the game.
 */

export const PAIRS_PER_GAME = 7;
export const PAIR_SECONDS = 20;
export const MIN_PAIR_ANSWERS = 7;

export interface ClubPair {
  id: string;
  clubA: PairClub;
  clubB: PairClub;
  answers: AnswerEntry[];
  question: Question;
}

/* ------------------------------------------------------------------ */
/* Build the player index (one entry per name, clubs merged)           */
/* ------------------------------------------------------------------ */

const playersByName = new Map<string, PairPlayer>();

for (const row of PAIR_PLAYERS) {
  // A player needs two of the listed clubs to join a pair; anything less is
  // skipped instead of failing the whole mode.
  const clubIds = [...new Set(row.clubIds.filter((id) => PAIR_CLUB_IDS.has(id)))];
  if (clubIds.length < 2) continue;
  const key = normaliseAnswer(row.name);
  const existing = playersByName.get(key);
  if (!existing) {
    playersByName.set(key, { ...row, clubIds: [...new Set(clubIds)] });
    continue;
  }
  for (const clubId of clubIds) {
    if (!existing.clubIds.includes(clubId)) existing.clubIds.push(clubId);
  }
  existing.tier = Math.min(existing.tier, row.tier) as RarityTier;
  for (const alias of row.aliases) {
    if (!existing.aliases.includes(alias)) existing.aliases.push(alias);
  }
}

export const PLAYER_POOL: PairPlayer[] = [...playersByName.values()];

/* ------------------------------------------------------------------ */
/* Build every playable pair                                           */
/* ------------------------------------------------------------------ */

const pairAnswers = new Map<string, PairPlayer[]>();

for (const player of PLAYER_POOL) {
  const clubs = [...player.clubIds].sort((a, b) => PAIR_CLUBS.findIndex((c) => c.id === a) - PAIR_CLUBS.findIndex((c) => c.id === b));
  for (let i = 0; i < clubs.length; i += 1) {
    for (let j = i + 1; j < clubs.length; j += 1) {
      const key = `${clubs[i]}+${clubs[j]}`;
      const list = pairAnswers.get(key);
      if (list) list.push(player);
      else pairAnswers.set(key, [player]);
    }
  }
}

const clubOf = (id: string): PairClub => PAIR_CLUBS.find((club) => club.id === id)!;

const PAIR_ORDER = new Map(PAIR_CLUBS.map((club, index) => [club.id, index]));

function pairPrompt(clubA: PairClub, clubB: PairClub): string {
  return `Name a player who played for both ${clubA.name} and ${clubB.name}.`;
}

export const PAIRS: ClubPair[] = [...pairAnswers.entries()]
  .filter(([, players]) => players.length >= MIN_PAIR_ANSWERS)
  .map(([key, players]) => {
    const [aId, bId] = key.split('+');
    const clubA = clubOf(aId);
    const clubB = clubOf(bId);
    const answers: AnswerEntry[] = players
      .slice()
      .sort((x, y) => x.tier - y.tier || x.name.localeCompare(y.name))
      .map((player) => ({ value: player.name, rarity: player.tier, aliases: player.aliases }));
    const prompt = pairPrompt(clubA, clubB);
    return {
      id: key,
      clubA,
      clubB,
      answers,
      question: { id: `pair:${key}`, category: '3-2-1', prompt, answers },
    };
  })
  .sort((a, b) => {
    const aIndex = PAIR_ORDER.get(a.clubA.id)! - PAIR_ORDER.get(b.clubA.id)!;
    if (aIndex !== 0) return aIndex;
    return PAIR_ORDER.get(a.clubB.id)! - PAIR_ORDER.get(b.clubB.id)!;
  });

const pairIndex = new Map(PAIRS.map((pair) => [pair.id, pair]));

export const pairById = (id: string): ClubPair | undefined => pairIndex.get(id);

export const pairClubView = (club: PairClub) => ({
  id: club.id,
  name: club.name,
  short: club.short,
  country: club.country,
  color: club.color,
  crest: club.crest,
});

/* ------------------------------------------------------------------ */
/* Answer checking                                                     */
/* ------------------------------------------------------------------ */

/**
 * Every name in the pool. Used only to tell "that is a footballer, but not for
 * these two clubs" (unrecognised) apart from "no idea who that is" (incorrect).
 */
const KNOWN_PAIR_NAMES = new Set<string>();

for (const player of PLAYER_POOL) {
  for (const name of [player.name, ...player.aliases]) {
    const key = normaliseAnswer(name);
    if (!key) continue;
    KNOWN_PAIR_NAMES.add(key);
    const tokens = key.split(' ');
    if (tokens.length > 1) KNOWN_PAIR_NAMES.add(tokens[tokens.length - 1]);
  }
}

export type PairCheck =
  | { status: 'correct'; entry: AnswerEntry }
  | { status: 'unrecognised' }
  | { status: 'incorrect' };

export function checkPairAnswer(pair: ClubPair, raw: string): PairCheck {
  const match = matchAnswer(pair.question, raw);
  if (match.status === 'correct') return match;

  const needle = normaliseAnswer(raw);
  if (needle && KNOWN_PAIR_NAMES.has(needle)) return { status: 'unrecognised' };
  return { status: 'incorrect' };
}

/** The goal and points a pair answer earns, exactly like the main game. */
export function pairGoal(pair: ClubPair, entry: AnswerEntry) {
  return { pair, goal: goalByTier(entry.rarity) };
}

/* ------------------------------------------------------------------ */
/* Random pair selection                                               */
/* ------------------------------------------------------------------ */

export function pickPairs(count = PAIRS_PER_GAME): ClubPair[] {
  const copy = [...PAIRS];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(count, copy.length));
}

/* ------------------------------------------------------------------ */
/* Content checks                                                      */
/* ------------------------------------------------------------------ */

export function validatePairs(): string[] {
  const problems: string[] = [];

  for (const row of PAIR_PLAYERS) {
    for (const clubId of row.clubIds) {
      if (!PAIR_CLUB_IDS.has(clubId)) problems.push(`unknown club "${clubId}" for ${row.name}`);
    }
    if (row.tier < 1 || row.tier > 7) problems.push(`bad tier for ${row.name}`);
  }

  for (const pair of PAIRS) {
    const seen = new Set<string>();
    for (const answer of pair.answers) {
      const key = normaliseAnswer(answer.value);
      if (seen.has(key)) problems.push(`duplicate answer in ${pair.id}: ${answer.value}`);
      seen.add(key);
    }
  }

  // A club with fewer than MIN_PAIR_ANSWERS shared players has no round of its
  // own, so it simply never appears. That is fine: the pair pool stays easy.

  return problems;
}

export { PAIR_CLUBS };
export type { PairClub };
