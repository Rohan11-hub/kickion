import { CAREER_PLAYERS, type CareerPlayer } from './players';

export type { CareerPlayer, CareerClub } from './players';

const byId = new Map(CAREER_PLAYERS.map((p) => [p.id, p]));

export const careerPlayerById = (id: string): CareerPlayer | undefined => byId.get(id);

export function pickCareerPlayers(count: number, used: Set<string> = new Set()): CareerPlayer[] {
  const pool = CAREER_PLAYERS.filter((p) => !used.has(p.id));
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

export function validateCareer(): string[] {
  const problems: string[] = [];
  if (CAREER_PLAYERS.length !== 150) problems.push(`expected 150 players, got ${CAREER_PLAYERS.length}`);
  const ids = new Set<string>();
  for (const p of CAREER_PLAYERS) {
    if (ids.has(p.id)) problems.push(`duplicate id ${p.id}`);
    ids.add(p.id);
    if (p.clubs.length < 2) problems.push(`${p.name} has fewer than 2 senior clubs`);
    // chronological check
    for (let i = 1; i < p.clubs.length; i += 1) {
      const prev = p.clubs[i - 1];
      const cur = p.clubs[i];
      if (prev.to !== null && cur.from < prev.from) problems.push(`${p.name} not chronological`);
    }
  }
  return problems;
}
