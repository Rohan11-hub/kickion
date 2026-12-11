// The clubs used by the 3-2-1 mode.
// Two clubs are drawn per round; the player must name a footballer who played
// for both. Only the major European clubs are kept here so every combo is easy.
//
// Keep this list in sync with `players.ts`: every club id used there must exist
// here.

export interface PairClub {
  id: string;
  name: string;
  /** Short name for tight spaces. */
  short: string;
  country: string;
  /** Kit colour used by the club cards in the UI. */
  color: string;
  /** Crest image path served from /public. */
  crest: string;
}

export const PAIR_CLUBS: PairClub[] = [
  { id: 'barcelona', name: 'Barcelona', short: 'Barça', country: 'Spain', color: '#a50044', crest: '/crests/barcelona.png' },
  { id: 'real-madrid', name: 'Real Madrid', short: 'Real', country: 'Spain', color: '#d8d8d8', crest: '/crests/real-madrid.png' },
  { id: 'atletico', name: 'Atlético Madrid', short: 'Atleti', country: 'Spain', color: '#cb3524', crest: '/crests/atletico.png' },
  { id: 'man-city', name: 'Manchester City', short: 'Man City', country: 'England', color: '#6cc7ee', crest: '/crests/man-city.png' },
  { id: 'man-united', name: 'Manchester United', short: 'Man United', country: 'England', color: '#c8102e', crest: '/crests/man-united.png' },
  { id: 'liverpool', name: 'Liverpool', short: 'Liverpool', country: 'England', color: '#c8102e', crest: '/crests/liverpool.png' },
  { id: 'chelsea', name: 'Chelsea', short: 'Chelsea', country: 'England', color: '#1e4fa8', crest: '/crests/chelsea.png' },
  { id: 'arsenal', name: 'Arsenal', short: 'Arsenal', country: 'England', color: '#e01b2b', crest: '/crests/arsenal.png' },
  { id: 'tottenham', name: 'Tottenham Hotspur', short: 'Spurs', country: 'England', color: '#e8e8e8', crest: '/crests/tottenham.png' },
  { id: 'bayern', name: 'Bayern Munich', short: 'Bayern', country: 'Germany', color: '#dc052d', crest: '/crests/bayern.png' },
  { id: 'dortmund', name: 'Borussia Dortmund', short: 'Dortmund', country: 'Germany', color: '#f8e300', crest: '/crests/dortmund.png' },
  { id: 'inter', name: 'Inter Milan', short: 'Inter', country: 'Italy', color: '#0b2b8f', crest: '/crests/inter.png' },
  { id: 'ac-milan', name: 'AC Milan', short: 'Milan', country: 'Italy', color: '#c8102e', crest: '/crests/ac-milan.png' },
  { id: 'juventus', name: 'Juventus', short: 'Juventus', country: 'Italy', color: '#e8e8e8', crest: '/crests/juventus.png' },
  { id: 'psg', name: 'Paris Saint-Germain', short: 'PSG', country: 'France', color: '#1b3f8b', crest: '/crests/psg.png' },
];

export const PAIR_CLUB_IDS = new Set(PAIR_CLUBS.map((club) => club.id));

export const pairClubById = (id: string): PairClub | undefined =>
  PAIR_CLUBS.find((club) => club.id === id);