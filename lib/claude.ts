import Anthropic from "@anthropic-ai/sdk";
import { AnswerError, NOT_CONNECTED } from "./answer-error";
import type { CitedBlock } from "./cite";
import { CLAUDE_MODEL } from "./config";
import type { Passage } from "./types";

function explain(error: unknown): unknown {
  if (error instanceof Anthropic.AuthenticationError) return new AnswerError("Claude didn't accept your sign-in or API key. Check it, then restart the app.", 401);
  if (error instanceof Anthropic.RateLimitError) return new AnswerError("The Claude API is limiting requests. Wait a minute, then ask again.", 429);
  if (error instanceof Anthropic.APIConnectionError) return new AnswerError("The app couldn't reach the Claude API. Check your internet connection, then ask again.");
  if (error instanceof Anthropic.APIError) return new AnswerError(`The Claude API returned an error: ${error.message}`);
  if (error instanceof Anthropic.AnthropicError) return new AnswerError(NOT_CONNECTED, 401);
  return error;
}

/** Claude's citations feature returns the position of each quote, so the quotes need no extra check. */
export async function askClaude(system: string, question: string, passages: Passage[]): Promise<{ blocks: CitedBlock[]; model: string }> {
  const response = await new Anthropic().beta.messages
    .create({
      model: CLAUDE_MODEL,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system,
      messages: [
        {
          role: "user",
          content: [
            ...passages.map((passage) => ({
              type: "document" as const,
              source: { type: "text" as const, media_type: "text/plain" as const, data: passage.text },
              title: passage.docTitle,
              context: `Section: ${passage.section}. Effective date: ${passage.effective}.`,
              citations: { enabled: true },
            })),
            { type: "text" as const, text: question },
          ],
        },
      ],
    })
    .catch((error) => {
      throw explain(error);
    });

  if (response.stop_reason === "refusal") throw new AnswerError("Claude declined to answer this question. Try rewording it.");
  if (response.stop_reason === "max_tokens") throw new AnswerError("The answer was cut off before it finished. Ask again.");

  const blocks = response.content.flatMap((block) =>
    block.type === "text"
      ? [
          {
            text: block.text,
            citations: (block.citations ?? []).flatMap((citation) =>
              citation.type === "char_location"
                ? [
                    {
                      passage: citation.document_index,
                      quote: citation.cited_text,
                      start: citation.start_char_index,
                      end: citation.end_char_index,
                    },
                  ]
                : [],
            ),
          },
        ]
      : [],
  );
  return { blocks, model: response.model };
}
