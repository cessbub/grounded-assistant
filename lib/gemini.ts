import { GoogleGenAI } from "@google/genai";
import { AnswerError } from "./answer-error";
import { findQuote, type CitedBlock } from "./cite";
import { GEMINI_MODEL } from "./config";
import type { Passage } from "./types";

const CITATION_FORMAT = `
Return the answer as a list of parts, in reading order. Each part is one sentence.
For each part, list the passages that support it. Give the passage number and a quote copied word for word from that passage, as short as possible while still proving the sentence.
A sentence that states no fact from the handbook has an empty citations list.`;

const schemaFor = (passages: Passage[]) => ({
  type: "object",
  properties: {
    parts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string", description: "One sentence of the answer, without passage numbers." },
          citations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                passage: { type: "integer", minimum: 1, maximum: passages.length },
                quote: { type: "string", description: "Copied word for word from the passage." },
              },
              required: ["passage", "quote"],
            },
          },
        },
        required: ["text", "citations"],
      },
    },
  },
  required: ["parts"],
});

type GeminiPart = { text: string; citations: { passage: number; quote: string }[] };

export function readParts(json: string, passages: Passage[]): CitedBlock[] {
  let parts: GeminiPart[];
  try {
    parts = (JSON.parse(json) as { parts: GeminiPart[] }).parts.filter((part) => part.text.trim());
    return parts.map((part, i) => ({
      text: (i ? " " : "") + part.text.trim(),
      citations: part.citations.map(({ passage, quote }) => {
        const source = passages[passage - 1];
        if (!source) throw new RangeError(`There is no passage ${passage}.`);
        return { passage: passage - 1, quote, ...findQuote(quote, source.text) };
      }),
    }));
  } catch (error) {
    console.error("Unreadable Gemini answer:", error, json);
    throw new AnswerError("Gemini sent back an answer the app couldn't read. Ask again.");
  }
}

/** Google puts the useful message in the response body, which is sometimes wrapped in a list. */
function messageFrom(error: Error): string {
  const body = "body" in error && typeof error.body === "string" ? error.body : "";
  try {
    const parsed = JSON.parse(body);
    return (Array.isArray(parsed) ? parsed[0] : parsed)?.error?.message ?? error.message;
  } catch {
    return error.message;
  }
}

export function explain(error: unknown): unknown {
  if (!(error instanceof Error)) return error;
  const status = "status" in error && typeof error.status === "number" ? error.status : undefined;
  const message = messageFrom(error);
  // Google reports an unrecognized key as a 400, so the message is the only way to tell it apart.
  if (status === 401 || status === 403 || (status === 400 && /api key/i.test(message))) {
    return new AnswerError("Google didn't accept your Gemini key. Check GEMINI_API_KEY in .env.local.", 401);
  }
  if (status === 429) {
    return new AnswerError("You've reached a Gemini limit. Wait a minute, then ask again. If it still fails, you've used today's requests, and they reset at midnight Pacific time.", 429);
  }
  if (status === undefined) return new AnswerError("The app couldn't reach the Gemini API. Check your internet connection, then ask again.");
  return new AnswerError(`The Gemini API returned an error: ${message}`);
}

/** Gemini writes its own quotes, so each one is checked against the passage it names. */
export async function askGemini(system: string, question: string, passages: Passage[]): Promise<{ blocks: CitedBlock[]; model: string }> {
  const sources = passages.map(
    (passage, i) => `Passage ${i + 1}\nDoc: ${passage.docTitle}\nSection: ${passage.section}\nEffective date: ${passage.effective}\n"""\n${passage.text}\n"""`,
  );
  const interaction = await new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }).interactions
    .create(
      {
        model: GEMINI_MODEL,
        system_instruction: system + CITATION_FORMAT,
        input: `${sources.join("\n\n")}\n\nQuestion: ${question}`,
        response_format: { type: "text", mime_type: "application/json", schema: schemaFor(passages) },
        generation_config: { thinking_level: "medium" },
        store: false,
      },
      // Retries could use up a small daily allowance, so a failed request is tried once.
      { maxRetries: 0 },
    )
    .catch((error: unknown) => {
      throw explain(error);
    });

  if (interaction.status !== "completed" || !interaction.output_text) {
    throw new AnswerError("Gemini stopped before it finished the answer. Ask again, or reword the question.");
  }
  return { blocks: readParts(interaction.output_text, passages), model: interaction.model ?? GEMINI_MODEL };
}
