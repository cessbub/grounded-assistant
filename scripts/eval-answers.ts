import { writeFileSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { TOP_K } from "../lib/config";
import { checkAnswer, loadQuestions, neededRanks, type EvalQuestion } from "../lib/evals";
import type { Answer } from "../lib/types";

// Asks every question through the running web app and saves each answer as it arrives.
// Run it again with the same name to continue after a rate limit: it skips the questions it already has.
const [name, split] = process.argv.slice(2);
if (!name || !/^[\w-]+$/.test(name) || (split && split !== "dev" && split !== "test")) {
  console.error("Usage: npm run eval:answers -- <run-name> [dev|test]   (start the app first with npm run dev)");
  process.exit(1);
}
const APP = process.env.APP_URL ?? "http://localhost:3020";
// Eight at a time keeps a full run to about a minute without flooding the app or the model.
const AT_ONCE = 8;
const FILE = path.join(process.cwd(), "evals", "runs", `${name}.json`);

type Row = {
  id: string;
  split: string;
  type: string;
  question: string;
  right_answer: string;
  answer: string;
  auto_check: "pass" | "fail";
  reason: string;
  needed_passages_sent: boolean;
  quotes: number;
  quotes_not_in_docs: number;
  passages: string[];
  seconds: number;
  model: string;
  instructions_version: string;
};

const rows: Row[] = JSON.parse(await readFile(FILE, "utf8").catch(() => "[]"));
const questions = (await loadQuestions()).filter((question) => !split || question.split === split);
await mkdir(path.dirname(FILE), { recursive: true });

const waiting = questions.filter(({ id }) => !rows.some((row) => row.id === id));
let stopped = false;

async function ask(question: EvalQuestion): Promise<void> {
  const started = Date.now();
  const response = await fetch(`${APP}/api/ask`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ question: question.question }),
  });
  if (!response.ok) {
    console.error(`Stopped at question ${question.id}: ${response.status} ${await response.text()}`);
    stopped = true;
    process.exitCode = 1;
    return;
  }
  const answer = (await response.json()) as Answer;
  const text = answer.parts.map((part) => part.text).join("");
  const citations = answer.parts.flatMap((part) => part.citations);
  const { pass, reason } = checkAnswer(question, text);
  rows.push({
    id: question.id,
    split: question.split,
    type: question.type,
    question: question.question,
    right_answer: question.rightAnswer,
    answer: text,
    auto_check: pass ? "pass" : "fail",
    reason,
    needed_passages_sent: neededRanks(question, answer.passages).every((position) => position <= TOP_K),
    quotes: citations.length,
    quotes_not_in_docs: citations.filter(({ verified }) => !verified).length,
    passages: answer.passages.map(({ docId, section }) => `${docId} > ${section}`),
    seconds: Math.round((Date.now() - started) / 100) / 10,
    model: answer.model,
    instructions_version: answer.instructionsVersion,
  });
  // A synchronous write, so two answers that arrive together can't mix in the file.
  save();
  console.log(`${question.id.padStart(3)} ${pass ? "pass" : "FAIL"} ${question.question}${reason ? ` (${reason})` : ""}`);
}

async function worker(): Promise<void> {
  for (let next = waiting.shift(); next && !stopped; next = waiting.shift()) await ask(next);
}

function save(): void {
  const order = new Map(questions.map(({ id }, i) => [id, i]));
  rows.sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
  writeFileSync(FILE, JSON.stringify(rows, null, 2) + "\n");
}

await Promise.all(Array.from({ length: AT_ONCE }, worker));

const summary = (group: Row[]) => `${group.filter((row) => row.auto_check === "pass").length} of ${group.length}`;
console.log(`\nAutomatic check: ${summary(rows)} passed (${questions.length} questions in this run)`);
for (const type of new Set(rows.map((row) => row.type))) console.log(`  ${type}: ${summary(rows.filter((row) => row.type === type))}`);
console.log(`Quotes not found in the docs: ${rows.reduce((sum, row) => sum + row.quotes_not_in_docs, 0)} of ${rows.reduce((sum, row) => sum + row.quotes, 0)}`);
