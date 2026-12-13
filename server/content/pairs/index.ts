import { goalByTier, type RarityTier } from '../../../shared/catalog';
import { matchAnswer, normaliseAnswer } from '../answer-match';
import type { AnswerEntry, Question } from '../question-types';
import { PAIR_CLUBS, PAIR_CLUB_IDS, type PairClub } from './clubs';
import { CLUB_COUNTRY_PLAYERS, type ClubCountryPlayer } from './club-country';
import { NATIONAL_TEAMS, NATIONAL_TEAM_IDS, countryById, type NationalTeam } from './countries';

/**
 * 3-2-1: club vs country.
 *
 * Every round shows one club and one national team. The player names a
 * footballer who made a senior first-team appearance for the club AND won a
 * senior cap for the country.
 *
 * Rounds are every club in `clubs.ts` × every country in `countries.ts`: 15 × 10 = 150.
 * The dataset below is only the ranking table (it sets the goal). A name that is not
 * listed for the round goes to live search, which accepts or rejects it.
 */

export const ROUND_SECONDS = 20;

export interface ClubCountryRound {
  id: string;
  club: PairClub;
  country: NationalTeam;
  /** Known valid answers for this club + country. */
  answers: AnswerEntry[];
  question: Question;
}

const clubOf = (id: string) => PAIR_CLUBS.find((club) => club.id === id)!;

/** Group players by club + country. */
const byCombination = new Map<string, ClubCountryPlayer[]>();

for (const player of CLUB_COUNTRY_PLAYERS) {
  for (const clubId of player.clubIds) {
    const key = `${clubId}--${player.countryId}`;
    const list = byCombination.get(key);
    if (list) list.push(player);
    else byCombination.set(key, [player]);
  }
}

function roundPrompt(club: PairClub, country: NationalTeam): string {
  return `Name a footballer who played for ${club.name} and played for the ${country.name} national team.`;
}

export const ROUNDS: ClubCountryRound[] = PAIR_CLUBS.flatMap((club) =>
  NATIONAL_TEAMS.map<ClubCountryRound>((country) => {
    const key = `${club.id}--${country.id}`;
    const players = byCombination.get(key) ?? [];
    const answers: AnswerEntry[] = players
      .slice()
      .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name))
      .map((player) => ({ value: player.name, rarity: player.tier as RarityTier, aliases: player.aliases }));
    const prompt = roundPrompt(club, country);
    return {
      id: key,
      club,
      country,
      answers,
      question: { id: `321:${key}`, category: '3-2-1', prompt, answers },
    };
  }),
).sort((a, b) => a.id.localeCompare(b.id));

const roundIndex = new Map(ROUNDS.map((round) => [round.id, round]));

export const roundById = (id: string): ClubCountryRound | undefined => roundIndex.get(id);

export const clubView = (club: PairClub) => ({
  id: club.id,
  name: club.name,
  short: club.short,
  country: club.country,
  color: club.color,
  crest: club.crest,
});

export const countryView = (country: NationalTeam) => ({
  id: country.id,
  name: country.name,
  short: country.short,
  flag: country.flag,
  color: country.color,
});

/* ------------------------------------------------------------------ */
/* Answer checking                                                     */
/* ------------------------------------------------------------------ */

/** Every name in the dataset, for the "known but not for this pair" message. */
const KNOWN_NAMES = new Set<string>();

for (const player of CLUB_COUNTRY_PLAYERS) {
  for (const name of [player.name, ...player.aliases]) {
    const key = normaliseAnswer(name);
    if (!key) continue;
    KNOWN_NAMES.add(key);
    const tokens = key.split(' ');
    if (tokens.length > 1) KNOWN_NAMES.add(tokens[tokens.length - 1]);
  }
}

export type RoundCheck =
  | { status: 'correct'; entry: AnswerEntry }
  | { status: 'unrecognised' }
  | { status: 'incorrect' };

export function checkRoundAnswer(round: ClubCountryRound, raw: string): RoundCheck {
  const match = matchAnswer(round.question, raw);
  if (match.status === 'correct') return match;

  const needle = normaliseAnswer(raw);
  if (needle && KNOWN_NAMES.has(needle)) return { status: 'unrecognised' };
  return { status: 'incorrect' };
}

/** The points a verified round answer earns, exactly like the main game. */
export function roundGoal(entry: Pick<AnswerEntry, 'rarity'>) {
  return goalByTier(entry.rarity);
}

/* ------------------------------------------------------------------ */
/* Random round generation                                             */
/* ------------------------------------------------------------------ */

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Pick a round that is not already in this run. Tries to avoid repeating the
 * same club or country back to back as well.
 */
export function pickRound(usedIds: string[] = [], previous?: ClubCountryRound): ClubCountryRound {
  const used = new Set(usedIds);
  const fresh = ROUNDS.filter((round) => !used.has(round.id));
  const base = fresh.length > 0 ? fresh : ROUNDS;
  // Prefer rounds with a listed answer, so a player always has one safe name.
  // Rounds with no listed answer stay in the pool and are used once those run out.
  const listed = base.filter((round) => round.answers.length > 0);
  const pool = listed.length > 0 ? listed : base;
  const varied = pool.filter((round) => !previous || (round.club.id !== previous.club.id && round.country.id !== previous.country.id));
  const options = varied.length > 0 ? varied : pool;
  return options[Math.floor(Math.random() * options.length)];
}

/* ------------------------------------------------------------------ */
/* Content checks                                                      */
/* ------------------------------------------------------------------ */

export function validateRounds(): string[] {
  const problems: string[] = [];

  for (const player of CLUB_COUNTRY_PLAYERS) {
    if (!NATIONAL_TEAM_IDS.has(player.countryId)) {
      problems.push(`unknown country "${player.countryId}" for ${player.name}`);
    }
    for (const clubId of player.clubIds) {
      if (!PAIR_CLUB_IDS.has(clubId)) problems.push(`unknown club "${clubId}" for ${player.name}`);
    }
    if (player.clubIds.length === 0) problems.push(`no club for ${player.name}`);
    if (player.tier < 1 || player.tier > 7) problems.push(`bad tier for ${player.name}`);
  }

  if (ROUNDS.length === 0) problems.push('no playable club + country rounds');

  for (const round of ROUNDS) {
    const seen = new Set<string>();
    for (const answer of round.answers) {
      const key = normaliseAnswer(answer.value);
      if (seen.has(key)) problems.push(`duplicate answer in ${round.id}: ${answer.value}`);
      seen.add(key);
    }
  }

  return problems;
}
