import { writeFileSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { answer, readInstructions } from "../lib/answer";
import { chunkDoc } from "../lib/chunk";
import { TOP_K } from "../lib/config";
import { embed } from "../lib/embed";
import { parseCsv } from "../lib/evals";
import { rank } from "../lib/search";
import type { IndexedChunk } from "../lib/types";

// Runs the app's own splitting, search, and answer code on a dataset written by someone else:
// https://www.kaggle.com/datasets/samuelmatsuoharris/single-topic-rag-evaluation-dataset (MIT)
// Put its four CSV files in data/kaggle/ first. Git ignores that folder, because the texts belong to other websites.
// Run it again with the same name to continue after a rate limit.
const name = process.argv[2];
const limit = Number(process.argv[3] ?? TOP_K);
if (!name || !/^[\w-]+$/.test(name) || !Number.isInteger(limit) || limit < 1) {
  console.error("Usage: npm run eval:kaggle -- <run-name> [passages to send]");
  process.exit(1);
}
const DATA = path.join(process.cwd(), "data", "kaggle");
const FILE = path.join(process.cwd(), "evals", "runs", `${name}.json`);
const AT_ONCE = 20;
const EMBED_BATCH = 16;

type Row = {
  id: string;
  type: string;
  document: string;
  question: string;
  right_answer: string;
  answer: string;
  said_unknown: boolean;
  quotes: number;
  quotes_not_in_docs: number;
  passages: string[];
  characters_sent: number;
  model: string;
  instructions_version: string;
};

const readTable = async (file: string) => parseCsv((await readFile(path.join(DATA, file), "utf8")).replace(/^\uFEFF/, ""));

const documents = await readTable("documents.csv");
const questions = (
  await Promise.all(
    [
      ["one passage", "single_passage_answer_questions.csv"],
      ["several passages", "multi_passage_answer_questions.csv"],
      ["not in docs", "no_answer_questions.csv"],
    ].map(async ([type, file]) => (await readTable(file)).map((row, i) => ({ ...row, type, id: `${type} ${i + 1}` }) as Record<string, string>)),
  )
).flat();

await mkdir(path.dirname(FILE), { recursive: true });
const rows: Row[] = JSON.parse(await readFile(FILE, "utf8").catch(() => "[]"));
const waiting = questions.filter(({ id }) => !rows.some((row) => row.id === id));

// Only the documents that still have questions waiting, since indexing takes longer than asking.
const index = new Map<string, IndexedChunk[]>();
for (const document of documents.filter((document) => waiting.some(({ document_index }) => document_index === document.index))) {
  const body = document.text.replaceAll("\r\n", "\n").trimEnd();
  const title = body.trimStart().split("\n")[0].trim().slice(0, 80);
  const chunks = chunkDoc({ id: `doc-${document.index}`, title, owner: "", effective: "unknown", body });
  const vectors: number[][] = [];
  for (let i = 0; i < chunks.length; i += EMBED_BATCH) {
    vectors.push(...(await embed(chunks.slice(i, i + EMBED_BATCH).map((chunk) => `${chunk.docTitle}. ${chunk.section}.\n${chunk.text}`))));
  }
  index.set(document.index, chunks.map((chunk, i) => ({ ...chunk, vector: vectors[i] })));
}
console.log(`Indexed ${[...index.values()].flat().length} passages from ${index.size} documents.`);

// The rules stay the same. Only the first paragraph changes, because these aren't handbook questions.
const instructions = (await readInstructions()).replace(/^.*?\n\n/s, "You help a reader find answers in one document.\n\n");
const vectors = new Map<string, number[]>();
// The saved runs embedded these in batches, so this stays the same to keep new runs comparable with them.
for (let i = 0; i < questions.length; i += EMBED_BATCH) {
  const batch = questions.slice(i, i + EMBED_BATCH);
  (await embed(batch.map(({ question }) => question))).forEach((vector, j) => vectors.set(batch[j].id, vector));
}

const order = new Map(questions.map(({ id }, i) => [id, i]));
let stopped = false;

async function worker(): Promise<void> {
  for (let next = waiting.shift(); next && !stopped; next = waiting.shift()) {
    const { id, type, question, document_index } = next;
    try {
      const passages = rank(question, vectors.get(id)!, index.get(document_index)!, limit);
      const result = await answer(question, passages, instructions);
      const text = result.parts.map((part) => part.text).join("");
      const citations = result.parts.flatMap((part) => part.citations);
      rows.push({
        id,
        type,
        document: document_index,
        question,
        right_answer: next.answer ?? "",
        answer: text,
        said_unknown: /i don['’]t know/i.test(text),
        quotes: citations.length,
        quotes_not_in_docs: citations.filter(({ verified }) => !verified).length,
        passages: passages.map((passage) => passage.id),
        characters_sent: passages.reduce((sum, passage) => sum + passage.text.length, 0),
        model: result.model,
        instructions_version: result.instructionsVersion,
      });
      rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
      writeFileSync(FILE, JSON.stringify(rows, null, 2) + "\n");
    } catch (error) {
      console.error(`${id}: ${(error as Error).message}`);
      process.exitCode = 1;
      if ((error as { status?: number }).status === 429) stopped = true;
    }
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, worker));

console.log(`${rows.length} of ${questions.length} answered. Read the answers to grade them.`);
for (const type of new Set(rows.map((row) => row.type))) {
  const group = rows.filter((row) => row.type === type);
  console.log(`  ${type}: said "I don't know" to ${group.filter((row) => row.said_unknown).length} of ${group.length}`);
}
