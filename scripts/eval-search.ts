import { TOP_K } from "../lib/config";
import { embedQuestions } from "../lib/embed";
import { loadQuestions, neededRanks, wilson } from "../lib/evals";
import { loadIndex, rank, type Method } from "../lib/search";

const METHODS: Method[] = ["meaning", "keywords", "fusion", "alternate"];
const CUTOFFS = [1, 3, 6, 10, 20, 30];
const percent = (share: number) => `${Math.round(share * 100)}%`;

const chunks = await loadIndex();
const questions = (await loadQuestions()).filter((question) => question.needs.length > 0);
const vectors = await embedQuestions(questions.map(({ question }) => question));

// The worst rank among the needed passages decides whether the whole question is covered at a cutoff.
const results = questions.flatMap((question, i) =>
  METHODS.map((method) => {
    const ranks = neededRanks(question, rank(question.question, vectors[i], chunks, chunks.length, method));
    return { question, method, ranks, worst: Math.max(...ranks), best: Math.min(...ranks) };
  }),
);

console.log(`${chunks.length} passages. A question counts when every passage it needs is in the top k.\n`);
for (const split of ["dev", "test"]) {
  const inSplit = results.filter(({ question }) => question.split === split);
  const total = inSplit.length / METHODS.length;
  console.log(`${split}: ${total} questions with an answer in the docs`);
  console.table(
    Object.fromEntries(
      METHODS.map((method) => {
        const rows = inSplit.filter((row) => row.method === method);
        const covered = (k: number) => rows.filter(({ worst }) => worst <= k).length;
        const [low, high] = wilson(covered(TOP_K), total);
        return [
          method,
          {
            ...Object.fromEntries(CUTOFFS.map((k) => [`top ${k}`, percent(covered(k) / total)])),
            [`95% range, top ${TOP_K}`]: `${percent(low)} to ${percent(high)}`,
            MRR: (rows.reduce((sum, { best }) => sum + 1 / best, 0) / total).toFixed(2),
          },
        ];
      }),
    ),
  );
}

// Test misses are counted and not listed, so nobody tunes the search against them by accident. Use --show-test to see them.
const misses = results.filter(({ method, worst }) => method === "alternate" && worst > TOP_K);
const visible = misses.filter(({ question }) => question.split === "dev" || process.argv.includes("--show-test"));
console.log(`Misses with the search the app uses, top ${TOP_K}: ${misses.length}`);
for (const { question, ranks } of visible) console.log(`  ${question.split} ${question.id} (${question.type}) ranks ${ranks.join(", ")}: ${question.question}`);
