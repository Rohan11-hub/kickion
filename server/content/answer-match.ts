import type { AnswerEntry, Question } from './question-types';

/**
 * Answer matching engine.
 *
 * The answer database (question-types + the question files) only stores names.
 * Every bit of matching logic lives here, so new answers need no code change:
 *
 *  - case, accents, punctuation, extra spaces and "the"/"jr" are ignored
 *  - aliases, surnames and name order ("weah george") all match
 *  - initials match ("c ronaldo", "k mbappe")
 *  - one or two letter typos still match when the result is unique
 */

const DROP_LEADING = new Set(['the']);
const DROP_TRAILING = new Set(['jr', 'junior', 'snr', 'sr']);
const DROP_PREFIX = new Set([
  'fc', 'afc', 'cf', 'ac', 'as', 'ss', 'ssc', 'sv', 'vfb', 'tsv', 'cs', 'sk', 'hsv', 'club', 'calcio',
]);

/** Lowercase, strip accents and punctuation so typing is forgiving. */
export function normaliseAnswer(input: string): string {
  const text = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['\u2019`\u00b4.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const tokens = text.split(' ').filter(Boolean);
  while (tokens.length > 1 && DROP_LEADING.has(tokens[0])) tokens.shift();
  while (tokens.length > 1 && (DROP_PREFIX.has(tokens[0]) || /^\d+$/.test(tokens[0]))) tokens.shift();
  while (tokens.length > 1 && DROP_TRAILING.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(' ');
}

/** Extra spellings generated from a name, so the key stays short. */
function derivedKeys(name: string): string[] {
  const key = normaliseAnswer(name);
  if (!key) return [];
  const tokens = key.split(' ');
  const keys = new Set<string>([key]);
  if (tokens.length > 1) {
    const reversed = [...tokens].reverse().join(' ');
    const sorted = [...tokens].sort().join(' ');
    const initials = `${tokens[0][0]} ${tokens.slice(1).join(' ')}`;
    const allInitials = tokens.map((token) => token[0]).join('');
    keys.add(reversed);
    keys.add(sorted);
    keys.add(initials);
    keys.add(allInitials);
    keys.add(tokens[tokens.length - 1]);
  }
  return [...keys];
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

export interface AnswerIndex {
  exact: Map<string, AnswerEntry>;
  keys: { key: string; entry: AnswerEntry }[];
  /** Last names that only one entry in this question owns. */
  surnames: string[];
}

const indexCache = new WeakMap<Question, AnswerIndex>();

/**
 * Build the lookup table for one question. Aliases always win over generated
 * keys, and a surname is only usable when exactly one answer owns it, so
 * "Ronaldo" never jumps between two different players by accident.
 */
export function buildAnswerIndex(question: Question): AnswerIndex {
  const cached = indexCache.get(question);
  if (cached) return cached;

  const exact = new Map<string, AnswerEntry>();
  const surnameOwners = new Map<string, Set<AnswerEntry>>();
  const firstNameOwners = new Map<string, Set<AnswerEntry>>();

  // Pass 1: explicit values and aliases.
  for (const entry of question.answers) {
    for (const name of [entry.value, ...entry.aliases]) {
      const key = normaliseAnswer(name);
      if (key && !exact.has(key)) exact.set(key, entry);
    }
  }

  // Pass 2: generated keys (name order, initials), never overriding aliases.
  for (const entry of question.answers) {
    for (const name of [entry.value, ...entry.aliases]) {
      for (const key of derivedKeys(name)) {
        if (!exact.has(key)) exact.set(key, entry);
      }
    }
    const tokens = normaliseAnswer(entry.value).split(' ').filter(Boolean);
    const surname = tokens[tokens.length - 1];
    if (surname && tokens.length > 1) {
      if (!surnameOwners.has(surname)) surnameOwners.set(surname, new Set());
      surnameOwners.get(surname)!.add(entry);
      const firstName = tokens[0];
      if (!firstNameOwners.has(firstName)) firstNameOwners.set(firstName, new Set());
      firstNameOwners.get(firstName)!.add(entry);
    }
  }

  const surnames: string[] = [];
  for (const owners of [surnameOwners, firstNameOwners]) {
    for (const [name, entries] of owners) {
      if (entries.size !== 1) continue;
      const entry = [...entries][0];
      // An explicit alias on another entry blocks the auto name.
      if (exact.has(name) && exact.get(name) !== entry) continue;
      if (!exact.has(name)) exact.set(name, entry);
      if (owners === surnameOwners) surnames.push(name);
    }
  }

  const index: AnswerIndex = {
    exact,
    keys: [...exact.entries()].map(([key, entry]) => ({ key, entry })),
    surnames,
  };
  indexCache.set(question, index);
  return index;
}

export type MatchResult = { status: 'correct'; entry: AnswerEntry } | { status: 'no-match' };

/** Try to match one typed answer against a question's key. */
export function matchAnswer(question: Question, raw: string): MatchResult {
  const needle = normaliseAnswer(raw);
  if (!needle) return { status: 'no-match' };

  const index = buildAnswerIndex(question);
  const direct = index.exact.get(needle);
  if (direct) return { status: 'correct', entry: direct };

  // Sorted tokens catch "weah, george" style input that aliases miss.
  const sorted = needle.split(' ').sort().join(' ');
  const sortedMatch = index.exact.get(sorted);
  if (sortedMatch) return { status: 'correct', entry: sortedMatch };

  // Small typo tolerance, only when the closest key is unique.
  if (needle.length >= 5) {
    const limit = needle.length >= 12 ? 2 : 1;
    let bestDistance = limit + 1;
    let bestEntry: AnswerEntry | undefined;
    let tie = false;
    for (const { key, entry } of index.keys) {
      if (Math.abs(key.length - needle.length) > limit) continue;
      const distance = levenshtein(needle, key);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestEntry = entry;
        tie = false;
      } else if (distance === bestDistance && entry !== bestEntry) {
        tie = true;
      }
    }
    if (bestEntry && !tie && bestDistance <= limit) return { status: 'correct', entry: bestEntry };
  }

  return { status: 'no-match' };
}
