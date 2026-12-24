import { appendLog, LOG_COLUMNS, type LogRow } from "@/lib/log";
import { readJson, RequestError } from "@/lib/request";

const REQUIRED = ["question", "what_it_said", "right_answer_and_source", "failure_type"] as const;

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const row = Object.fromEntries(
      LOG_COLUMNS.map((column) => [column, typeof body[column] === "string" ? body[column].trim().slice(0, 10_000) : ""]),
    ) as LogRow;
    if (REQUIRED.some((column) => !row[column])) throw new RequestError("Fill in the right answer and what went wrong.");
    const now = new Date();
    row.date = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
    await appendLog(row);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof RequestError) return Response.json({ error: error.message }, { status: 400 });
    console.error(error);
    return Response.json({ error: "The row wasn't saved. If error-log.csv is open in another app, close it and save again." }, { status: 500 });
  }
}
