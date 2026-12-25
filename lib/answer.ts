import { readFile } from "node:fs/promises";
import path from "node:path";
import { AnswerError } from "./answer-error";
import { toParts } from "./cite";
import { askClaude } from "./claude";
import { INSTRUCTIONS_VERSION } from "./config";
import { askGemini } from "./gemini";
import type { Answer, Passage } from "./types";

/** ANSWER_WITH decides when it's set. Otherwise the app uses Gemini if there's a Gemini key, and Claude if there isn't. */
export function pickModel(env: Record<string, string | undefined>): "gemini" | "claude" {
  const choice = env.ANSWER_WITH?.trim().toLowerCase();
  if (choice === "gemini" || choice === "claude") return choice;
  if (choice) throw new AnswerError('ANSWER_WITH in .env.local must be "gemini" or "claude".', 400);
  return env.GEMINI_API_KEY?.trim() ? "gemini" : "claude";
}

export const readInstructions = (): Promise<string> => readFile(path.join(process.cwd(), "instructions", `${INSTRUCTIONS_VERSION}.md`), "utf8");

/** `instructions` is only for evaluations on other documents. The app uses the current version. */
export async function answer(question: string, passages: Passage[], instructions?: string): Promise<Answer> {
  const ask = pickModel(process.env) === "gemini" ? askGemini : askClaude;
  const system = instructions ?? (await readInstructions());
  const { blocks, model } = await ask(system, question, passages);
  if (!blocks.some((block) => block.text.trim())) throw new AnswerError("The model sent back an empty answer. Ask again.");
  return { parts: toParts(blocks, passages), passages, model, instructionsVersion: INSTRUCTIONS_VERSION };
}
