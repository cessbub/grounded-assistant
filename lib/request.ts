import { MAX_QUESTION_CHARS } from "./config";

export class RequestError extends Error {}

/** Requires a JSON content type, which stops other websites from posting to this app through your browser. */
export async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new RequestError("Send JSON.");
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new RequestError("Send a JSON object.");
  return body as Record<string, unknown>;
}

export function readQuestion(body: Record<string, unknown>): string {
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question) throw new RequestError("Type a question first.");
  if (question.length > MAX_QUESTION_CHARS) throw new RequestError(`Keep the question under ${MAX_QUESTION_CHARS} characters.`);
  return question;
}
