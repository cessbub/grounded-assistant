import { writeFileSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { answer } from "../lib/answer";
import { embedQuestions } from "../lib/embed";
import { checkAnswer, countFacts, loadQuestions, neededRanks, type EvalQuestion } from "../lib/evals";
import { loadIndex, rank } from "../lib/search";

// Compares how many passages to send. Without --answer it only scores the search, which is free.
// With --answer it also asks the language model, and saves evals/runs/limit-<n>-<split>.json for each limit.
const args = process.argv.slice(2);
const split = args.find((arg) => arg === "dev" || arg === "test");
const limits = args.filter((arg) => /^\d+$/.test(arg)).map(Number);
if (!split || !limits.length || limits.includes(0)) {
  console.error("Usage: npm run eval:limit -- <dev|test> <limit> [more limits] [--answer]");
  process.exit(1);
}
const AT_ONCE = 20;

const questions = [...(await loadQuestions()), ...(await loadQuestions("list-questions.csv"))].filter((question) => question.split === split);
const vectors = await embedQuestions(questions.map(({ question }) => question));
const index = await loadIndex();

type Row = {
  id: string;
  type: string;
  question: string;
  answer: string;
  auto_check: "pass" | "fail";
  facts_found: number;
  facts_total: number;
  characters_sent: number;
  model: string;
  instructions_version: string;
};

const share = (part: number, whole: number) => `${part} of ${whole}`;
const sum = (numbers: number[]) => numbers.reduce((total, number) => total + number, 0);

const passagesFor = (i: number, limit: number) => rank(questions[i].question, vectors[i], index, limit);
console.table(
  Object.fromEntries(
    limits.map((limit) => {
      const covered = questions.map((question, i) => ({ question, ranks: neededRanks(question, passagesFor(i, limit)) })).filter(({ ranks }) => ranks.length);
      const lists = covered.filter(({ question }) => question.type === "list");
      const others = covered.filter(({ question }) => question.type !== "list");
      const all = (group: typeof covered) => share(group.filter(({ ranks }) => ranks.every(Number.isFinite)).length, group.length);
      const needed = lists.flatMap(({ ranks }) => ranks);
      return [
        limit,
        {
          "other questions, all passages sent": all(others),
          "lists, all passages sent": all(lists),
          "lists, passages sent": share(needed.filter(Number.isFinite).length, needed.length),
          "average characters": Math.round(sum(questions.map((_, i) => sum(passagesFor(i, limit).map(({ text }) => text.length)))) / questions.length),
        },
      ];
    }),
  ),
);
if (!args.includes("--answer")) process.exit();

const folder = path.join(process.cwd(), "evals", "runs");
await mkdir(folder, { recursive: true });
const fileFor = (limit: number) => path.join(folder, `limit-${limit}-${split}.json`);
const scored = (question: EvalQuestion, text: string) => {
  const { found, total } = countFacts(question, text);
  return { auto_check: checkAnswer(question, text).pass ? ("pass" as const) : ("fail" as const), facts_found: found, facts_total: total };
};
const runs = new Map<number, Row[]>();
for (const limit of limits) {
  // Saved answers are scored again, so a corrected key fact applies to every run.
  const saved: Row[] = JSON.parse(await readFile(fileFor(limit), "utf8").catch(() => "[]"));
  const rows = saved.map((row) => ({ ...row, ...scored(questions.find(({ id }) => id === row.id)!, row.answer) }));
  runs.set(limit, rows);
  if (rows.length) writeFileSync(fileFor(limit), JSON.stringify(rows, null, 2) + "\n");
}

const waiting = limits.flatMap((limit) => questions.map((question, i) => ({ limit, question, i }))).filter(({ limit, question }) => !runs.get(limit)!.some(({ id }) => id === question.id));
const order = new Map(questions.map(({ id }, i) => [id, i]));
let stopped = false;

async function worker(): Promise<void> {
  for (let next = waiting.shift(); next && !stopped; next = waiting.shift()) {
    const { limit, question, i } = next;
    const passages = passagesFor(i, limit);
    try {
      const result = await answer(question.question, passages);
      const text = result.parts.map((part) => part.text).join("");
      const rows = runs.get(limit)!;
      rows.push({
        id: question.id,
        type: question.type,
        question: question.question,
        answer: text,
        ...scored(question, text),
        characters_sent: sum(passages.map((passage) => passage.text.length)),
        model: result.model,
        instructions_version: result.instructionsVersion,
      });
      rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      writeFileSync(fileFor(limit), JSON.stringify(rows, null, 2) + "\n");
    } catch (error) {
      console.error(`Limit ${limit}, question ${question.id}: ${(error as Error).message}`);
      process.exitCode = 1;
      if ((error as { status?: number }).status === 429) stopped = true;
    }
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, worker));

console.table(
  Object.fromEntries(
    limits.map((limit) => {
      const rows = runs.get(limit)!;
      const lists = rows.filter(({ type }) => type === "list");
      const inDocs = rows.filter(({ type }) => type !== "list" && type !== "not in docs");
      const notInDocs = rows.filter(({ type }) => type === "not in docs");
      const passed = (group: Row[]) => share(group.filter((row) => row.auto_check === "pass").length, group.length);
      return [
        limit,
        {
          "other questions passed": passed(inDocs),
          "not in docs passed": passed(notInDocs),
          "full lists": passed(lists),
          "list facts found": share(sum(lists.map((row) => row.facts_found)), sum(lists.map((row) => row.facts_total))),
        },
      ];
    }),
  ),
);
