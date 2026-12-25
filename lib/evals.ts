import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Chunk } from "./types";

export type EvalQuestion = {
  id: string;
  /** Tune against "dev". Only score "test". */
  split: "dev" | "test";
  type: string;
  question: string;
  rightAnswer: string;
  /** Every group is needed. Within a group, any one passage is enough. */
  needs: string[][];
  /** Every group has to appear in the answer. Within a group, any one phrase is enough. */
  keyFacts: string[][];
};

/** Reads CSV with quoted fields, including quotes and line breaks inside them. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const row = rows.at(-1)!;
    if (quoted && text[i] === '"' && text[i + 1] === '"') row[row.length - 1] += text[i++];
    else if (text[i] === '"') quoted = !quoted;
    else if (!quoted && text[i] === ",") row.push("");
    else if (!quoted && text[i] === "\n") rows.push([""]);
    else if (quoted || text[i] !== "\r") row[row.length - 1] += text[i];
  }
  const [header, ...body] = rows.filter((row) => row.length > 1);
  return body.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i] ?? ""])));
}

const groups = (cell: string): string[][] =>
  cell
    .split(";")
    .filter((group) => group.trim())
    .map((group) => group.split(" / ").map((option) => option.trim()));

export async function loadQuestions(file = "questions.csv"): Promise<EvalQuestion[]> {
  const rows = parseCsv(await readFile(path.join(process.cwd(), "evals", file), "utf8"));
  return rows.map((row) => ({
    id: row.id,
    split: row.split as EvalQuestion["split"],
    type: row.type,
    question: row.question,
    rightAnswer: row.right_answer,
    needs: groups(row.needs),
    keyFacts: groups(row.key_facts),
  }));
}

/** For each needed group, the position (from 1) of its best passage in the ranking. */
export function neededRanks(question: EvalQuestion, ranking: Pick<Chunk, "docId" | "section">[]): number[] {
  const names = ranking.map(({ docId, section }) => `${docId} > ${section}`);
  return question.needs.map((group) => Math.min(...group.map((name) => (names.includes(name) ? names.indexOf(name) + 1 : Infinity))));
}

/** The 95% Wilson interval for a share, which stays sensible for small samples. */
export function wilson(hits: number, total: number): [number, number] {
  const z = 1.96;
  const share = hits / total;
  const center = (share + z ** 2 / (2 * total)) / (1 + z ** 2 / total);
  const margin = (z * Math.sqrt((share * (1 - share)) / total + z ** 2 / (4 * total ** 2))) / (1 + z ** 2 / total);
  return [center - margin, center + margin];
}

const plain = (text: string): string => text.toLowerCase().replaceAll("’", "'").replaceAll(/[-\s]+/g, " ");

function mentions(answer: string, phrase: string): boolean {
  const escaped = plain(phrase).replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "u").test(plain(answer));
}

/** How many of the key facts an answer has. List questions use this, because an answer can have part of the list. */
export function countFacts(question: EvalQuestion, answer: string): { found: number; total: number } {
  return { found: question.keyFacts.filter((group) => group.some((phrase) => mentions(answer, phrase))).length, total: question.keyFacts.length };
}

/**
 * A quick automatic check, not a full grade. It passes an answer that has every key fact,
 * so it can miss a wrong sentence beside a right one. Read the answers as well.
 */
export function checkAnswer(question: EvalQuestion, answer: string): { pass: boolean; reason: string } {
  const abstained = plain(answer).includes("i don't know");
  if (question.needs.length === 0) return abstained ? { pass: true, reason: "" } : { pass: false, reason: "answered a question the docs don't cover" };
  if (abstained) return { pass: false, reason: "said it doesn't know" };
  const missing = question.keyFacts.filter((group) => !group.some((phrase) => mentions(answer, phrase)));
  return missing.length === 0 ? { pass: true, reason: "" } : { pass: false, reason: `missing: ${missing.map((group) => group.join(" or ")).join("; ")}` };
}
