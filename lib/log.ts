import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";

export const LOG_COLUMNS = [
  "date",
  "question",
  "what_it_said",
  "right_answer_and_source",
  "failure_type",
  "likely_cause",
  "fix_tried",
  "result_after_fix",
  "passages_found",
  "instructions_version",
  "model",
] as const;

export type LogRow = Record<(typeof LOG_COLUMNS)[number], string>;

const LOG_PATH = path.join(process.cwd(), "error-log.csv");

export function toCsvLine(values: string[]): string {
  return values.map((value) => (/[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value)).join(",") + "\n";
}

export async function appendLog(row: LogRow): Promise<void> {
  const existing = await readFile(LOG_PATH, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return "";
    throw error;
  });
  const header = existing ? (existing.endsWith("\n") ? "" : "\n") : toCsvLine([...LOG_COLUMNS]);
  await appendFile(LOG_PATH, header + toCsvLine(LOG_COLUMNS.map((column) => row[column])));
}
