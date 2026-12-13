// The 10 national teams used by the 3-2-1 mode.
// Keep this list in sync with `club-country.ts`.

export interface NationalTeam {
  id: string;
  name: string;
  /** Short name for tight spaces. */
  short: string;
  /** Flag image path served from /public/flags. */
  flag: string;
  color: string;
}

export const NATIONAL_TEAMS: NationalTeam[] = [
  { id: 'germany', name: 'Germany', short: 'Germany', flag: '/flags/germany.svg', color: '#f2c200' },
  { id: 'france', name: 'France', short: 'France', flag: '/flags/france.svg', color: '#1f4fa8' },
  { id: 'italy', name: 'Italy', short: 'Italy', flag: '/flags/italy.svg', color: '#1f8a4c' },
  { id: 'spain', name: 'Spain', short: 'Spain', flag: '/flags/spain.svg', color: '#d0342c' },
  { id: 'england', name: 'England', short: 'England', flag: '/flags/england.svg', color: '#d0342c' },
  { id: 'portugal', name: 'Portugal', short: 'Portugal', flag: '/flags/portugal.svg', color: '#1f8a4c' },
  { id: 'argentina', name: 'Argentina', short: 'Argentina', flag: '/flags/argentina.svg', color: '#6cace4' },
  { id: 'brazil', name: 'Brazil', short: 'Brazil', flag: '/flags/brazil.svg', color: '#f5d000' },
  { id: 'netherlands', name: 'Netherlands', short: 'Netherlands', flag: '/flags/netherlands.svg', color: '#e8682a' },
  { id: 'belgium', name: 'Belgium', short: 'Belgium', flag: '/flags/belgium.svg', color: '#f2c200' },
];

export const NATIONAL_TEAM_IDS = new Set(NATIONAL_TEAMS.map((team) => team.id));

export const countryById = (id: string): NationalTeam | undefined =>
  NATIONAL_TEAMS.find((team) => team.id === id);
