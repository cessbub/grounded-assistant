import { MAX_CHUNK_CHARS } from "./config";
import type { Chunk, Doc } from "./types";

type Span = { start: number; end: number };

function trimSpan(body: string, { start, end }: Span): Span {
  while (start < end && /\s/.test(body[start])) start++;
  while (end > start && /\s/.test(body[end - 1])) end--;
  return { start, end };
}

/** Splits a long section at blank lines, so a paragraph is never cut in half. */
function splitLong(body: string, span: Span, maxChars: number): Span[] {
  if (span.end - span.start <= maxChars) return [span];
  const paragraphs: Span[] = [];
  let cursor = span.start;
  for (const gap of body.slice(span.start, span.end).matchAll(/\n{2,}/g)) {
    paragraphs.push({ start: cursor, end: span.start + gap.index });
    cursor = span.start + gap.index + gap[0].length;
  }
  paragraphs.push({ start: cursor, end: span.end });

  const spans: Span[] = [];
  for (const paragraph of paragraphs) {
    const last = spans.at(-1);
    if (last && paragraph.end - last.start <= maxChars) last.end = paragraph.end;
    else spans.push({ ...paragraph });
  }
  return spans;
}

/** Makes one chunk per `##` section, and splits sections longer than `maxChars`. */
export function chunkDoc(doc: Doc, maxChars = MAX_CHUNK_CHARS): Chunk[] {
  const headings = [...doc.body.matchAll(/^## (.+)$/gm)];
  const sections = [
    { section: "Introduction", start: 0, end: headings[0]?.index ?? doc.body.length },
    ...headings.map((heading, i) => ({
      section: heading[1].trim(),
      start: heading.index + heading[0].length,
      end: headings[i + 1]?.index ?? doc.body.length,
    })),
  ];

  return sections
    .flatMap(({ section, ...span }) => splitLong(doc.body, trimSpan(doc.body, span), maxChars).map((part) => ({ section, ...part })))
    .filter(({ start, end }) => end > start)
    .map(({ section, start, end }, i) => ({
      id: `${doc.id}#${i}`,
      docId: doc.id,
      docTitle: doc.title,
      effective: doc.effective,
      section,
      text: doc.body.slice(start, end),
      start,
      end,
    }));
}
