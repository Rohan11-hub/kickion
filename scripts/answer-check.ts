/**
 * Answer database check. Run with: npx tsx scripts/answer-check.ts
 *
 * Verifies the key is clean and that forgiving matching works, without a
 * server or a database.
 */
import { QUESTION_BANK, checkAnswer, validateBank } from '../server/content/questions/index';
import { normaliseAnswer } from '../server/content/answer-match';

let failures = 0;
const fail = (message: string) => {
  failures += 1;
  console.error(`FAIL ${message}`);
};
const expectCorrect = (questionId: string, answer: string, expected?: string) => {
  const question = QUESTION_BANK.find((item) => item.id === questionId);
  if (!question) return fail(`missing question ${questionId}`);
  const result = checkAnswer(question, answer);
  if (result.status !== 'correct') return fail(`${questionId}: "${answer}" was ${result.status}`);
  if (expected && normaliseAnswer(result.entry.value) !== normaliseAnswer(expected)) {
    fail(`${questionId}: "${answer}" matched ${result.entry.value}, expected ${expected}`);
  }
};
const expectStatus = (questionId: string, answer: string, status: string) => {
  const question = QUESTION_BANK.find((item) => item.id === questionId);
  if (!question) return fail(`missing question ${questionId}`);
  const result = checkAnswer(question, answer);
  if (result.status !== status) fail(`${questionId}: "${answer}" was ${result.status}, expected ${status}`);
};

for (const problem of validateBank(QUESTION_BANK)) fail(problem);

const totalAnswers = QUESTION_BANK.reduce((sum, question) => sum + question.answers.length, 0);
console.log(`Questions: ${QUESTION_BANK.length}`);
console.log(`Accepted answers: ${totalAnswers}`);
console.log(`Smallest key: ${Math.min(...QUESTION_BANK.map((q) => q.answers.length))}`);

// The reported bug: George Weah was rejected for the Ballon d'Or question.
expectCorrect('pl-ballon-dor', 'George Weah', 'George Weah');
expectCorrect('pl-ballon-dor', 'george weah');
expectCorrect('pl-ballon-dor', 'WEAH');
expectCorrect('pl-ballon-dor', '  George   Weah  ');
expectCorrect('pl-ballon-dor', 'Weah, George');
expectCorrect('pl-ballon-dor', 'George Wea'); // one-letter typo
expectCorrect('pl-ballon-dor', 'georges weah');
expectCorrect('pl-ballon-dor', 'Zinedine Zidane');
expectCorrect('pl-ballon-dor', 'zidane');
expectCorrect('pl-ballon-dor', 'Zinédine Zidane');
expectCorrect('pl-ballon-dor', 'CR7', 'Cristiano Ronaldo');
expectCorrect('pl-ballon-dor', "Ronaldo Nazario", 'Ronaldo Nazário');
expectCorrect('pl-ballon-dor', 'kaka', 'Kaká');
expectCorrect('pl-ballon-dor', 'Luka Modric', 'Luka Modrić');
expectCorrect('pl-ballon-dor', 'Luis Suarez Miramontes', 'Luis Suárez Miramontes');
expectCorrect('pl-ballon-dor', 'Stanley Matthews');
expectCorrect('pl-ballon-dor', 'Ousmane Dembele');

// Other fact-heavy keys.
expectCorrect('pl-wc-final-scorer', 'Mandzukic');
expectCorrect('pl-wc-final-scorer', 'Geoff Hurst');
expectCorrect('pl-wc-final-scorer', 'Zidane');
expectCorrect('cl-ucl-winners', 'Steaua Bucharest', 'Steaua București');
expectCorrect('cl-ucl-winners', 'red star', 'Red Star Belgrade');
expectCorrect('cl-ucl-winners', 'PSG', 'Paris Saint-Germain');
expectCorrect('cl-pl-clubs', 'Man Utd', 'Manchester United');
expectCorrect('in-wc-winners', 'West Germany', 'Germany');
expectCorrect('in-afcon-winners', 'Ivory Coast');
expectCorrect('rc-wc-golden-boot', 'Just Fontaine');
expectCorrect('rc-ucl-final-stadiums', 'Estadio da Luz', 'Estádio da Luz');
expectCorrect('cp-awards', 'Ballon d’Or');

// Three-way validation.
expectStatus('pl-ballon-dor', 'Zlatan Ibrahimovic', 'unrecognised');
expectStatus('pl-ballon-dor', 'asdf qwerty', 'incorrect');
expectStatus('pl-ballon-dor', 'Cristiano', 'correct');

// Every canonical answer must be accepted by its own question.
for (const question of QUESTION_BANK) {
  for (const entry of question.answers) {
    const result = checkAnswer(question, entry.value);
    if (result.status !== 'correct') fail(`${question.id}: "${entry.value}" rejected`);
  }
  for (const entry of question.answers) {
    for (const alias of entry.aliases) {
      const result = checkAnswer(question, alias);
      if (result.status !== 'correct') fail(`${question.id}: alias "${alias}" rejected`);
    }
  }
}

if (failures > 0) {
  console.error(`\n${failures} answer check(s) failed.`);
  process.exit(1);
}
console.log('All answer checks passed.');
