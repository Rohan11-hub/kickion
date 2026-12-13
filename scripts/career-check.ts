import { CAREER_PLAYERS } from '../server/content/career/players';
import { validateCareer } from '../server/content/career';

const problems = validateCareer();
console.log(`Players: ${CAREER_PLAYERS.length}`);
console.log(`Unique: ${new Set(CAREER_PLAYERS.map((p) => p.id)).size}`);
console.log(`Min clubs: ${Math.min(...CAREER_PLAYERS.map((p) => p.clubs.length))}`);
if (problems.length) {
  console.log('Problems:');
  for (const p of problems) console.log(' -', p);
  process.exit(1);
} else {
  console.log('All checks passed.');
}
