import type { AnswerPart, Citation, Passage } from "./types";

/** A piece of an answer. Positions are inside the passage; a citation without them couldn't be found there. */
export type CitedBlock = {
  text: string;
  citations: { passage: number; quote: string; start?: number; end?: number }[];
};

/** Finds a quote in a passage. Only differences in whitespace are allowed. */
export function findQuote(quote: string, text: string): { start: number; end: number } | undefined {
  const words = quote.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return undefined;
  const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+");
  const match = new RegExp(pattern).exec(text);
  return match ? { start: match.index, end: match.index + match[0].length } : undefined;
}

/** Converts positions inside a passage to positions inside the full doc, and numbers each distinct quote. */
export function toParts(blocks: CitedBlock[], passages: Passage[]): AnswerPart[] {
  const seen = new Map<string, Citation>();
  return blocks.map((block) => {
    const citations = new Map<string, Citation>();
    for (const { passage: index, quote, start, end } of block.citations) {
      const passage = passages[index];
      if (!passage) continue;
      const verified = start !== undefined && end !== undefined;
      const key = verified ? `${passage.id}:${start}-${end}` : `${passage.id}:${quote}`;
      const citation = seen.get(key) ?? {
        number: seen.size + 1,
        docId: passage.docId,
        docTitle: passage.docTitle,
        passageId: passage.id,
        start: verified ? passage.start + start : passage.start,
        end: verified ? Math.min(passage.start + end, passage.end) : passage.end,
        quote: quote.trim(),
        verified,
      };
      seen.set(key, citation);
      citations.set(key, citation);
    }
    return { text: block.text, citations: [...citations.values()] };
  });
}
