import { MAX_CHUNK_CHARS } from "./config";
import type { Chunk, Doc } from "./types";

type Span = { start: number; end: number };

function trimSpan(body: string, { start, end }: Span): Span {
  while (start < end && /\s/.test(body[start])) start++;
  while (end > start && /\s/.test(body[end - 1])) end--;
  return { start, end };
}

type Heading = { text: string; start: number };

const MAX_HEADING_CHARS = 80;
const MAX_HEADING_WORDS = 10;
const NUMBERED = /\d+(\.\d+)+/;
const ONLY_A_NUMBER = /^v?\d+(\.\d+)+$/;

/**
 * Finds headings that are plain lines, as on a page copied from the web. A heading is short, starts with
 * a capital letter or a number, has no closing punctuation except a question mark, and stands apart from
 * the lines around it. A line with only a version or section number always counts, because missing one
 * would put the wrong number on everything below it. A next line that starts in lowercase means the sentence carries on, so it isn't one.
 */
export function plainHeadings(body: string, { start, end }: Span): Heading[] {
  const lines = [...body.slice(start, end).matchAll(/^.*$/gm)].map((match) => ({ text: match[0].trim(), start: start + match.index }));
  return lines.filter(({ text }, i) => {
    const before = lines[i - 1]?.text ?? "";
    const after = lines[i + 1]?.text;
    if (ONLY_A_NUMBER.test(text)) return true;
    return (
      /^(\p{Lu}|v?\d)/u.test(text) &&
      !/([.,;:!]|\?["”'’)])["”'’)]*$/.test(text) &&
      text.length <= MAX_HEADING_CHARS &&
      text.split(/\s+/).length <= MAX_HEADING_WORDS &&
      after !== undefined &&
      !/^\p{Ll}/u.test(after) &&
      (before === "" || after === "" || /[.!?:]$/.test(before))
    );
  });
}

/** The heading above a position. A numbered one, such as "1.4" or "v0.2.7", stays until the next number, because plain headings sit under it. */
function headingAt(headings: Heading[], position: number): string {
  const above = headings.filter(({ start }) => start <= position);
  const numbered = above.findLast(({ text }) => NUMBERED.test(text));
  const last = above.at(-1);
  return [...new Set([numbered?.text, last?.text])].filter(Boolean).join(" > ");
}

// Tried in order. A later one is only used on a piece that is still too long, such as a page without blank lines.
const BREAKS = [/\n{2,}/g, /\n/g, /(?<=[.!?])\s+/g, /\s+/g];

/** Cuts a long section before each heading, so a heading stays with the text under it. */
function splitAtHeadings(body: string, span: Span, headings: Heading[], maxChars: number): Span[] {
  const starts = [span.start, ...headings.map(({ start }) => start).filter((start) => start > span.start)];
  const pieces = starts.map((start, i) => trimSpan(body, { start, end: starts[i + 1] ?? span.end }));
  return joinShort(pieces, maxChars).flatMap((piece) => splitLong(body, piece, maxChars));
}

function joinShort(pieces: Span[], maxChars: number): Span[] {
  const spans: Span[] = [];
  for (const piece of pieces) {
    const last = spans.at(-1);
    if (last && piece.end - last.start <= maxChars) last.end = piece.end;
    else spans.push({ ...piece });
  }
  return spans;
}

/** Splits a long section at the largest natural break that works, and joins short neighbors back together. */
function splitLong(body: string, span: Span, maxChars: number, level = 0): Span[] {
  if (span.end - span.start <= maxChars || level === BREAKS.length) return [span];
  const pieces: Span[] = [];
  let cursor = span.start;
  for (const gap of body.slice(span.start, span.end).matchAll(BREAKS[level])) {
    pieces.push({ start: cursor, end: span.start + gap.index });
    cursor = span.start + gap.index + gap[0].length;
  }
  pieces.push({ start: cursor, end: span.end });

  return joinShort(pieces, maxChars).flatMap((part) => splitLong(body, part, maxChars, level + 1));
}

const NO_HEADING = "Introduction";

/** Splits a section that is too long, and adds the nearest heading to the section name of each part. */
function splitSection(body: string, section: string, whole: Span, maxChars: number): (Span & { section: string })[] {
  const span = trimSpan(body, whole);
  if (span.end - span.start <= maxChars) return [{ section, ...span }];
  const headings = plainHeadings(body, span);
  return splitAtHeadings(body, span, headings, maxChars).map((part) => {
    const heading = headingAt(headings, part.start);
    if (!heading) return { section, ...part };
    return { section: section === NO_HEADING ? heading : `${section} > ${heading}`, ...part };
  });
}

/** Makes one chunk per `##` section, and splits sections longer than `maxChars`. */
export function chunkDoc(doc: Doc, maxChars = MAX_CHUNK_CHARS): Chunk[] {
  const headings = [...doc.body.matchAll(/^## (.+)$/gm)];
  const sections = [
    { section: NO_HEADING, start: 0, end: headings[0]?.index ?? doc.body.length },
    ...headings.map((heading, i) => ({
      section: heading[1].trim(),
      start: heading.index + heading[0].length,
      end: headings[i + 1]?.index ?? doc.body.length,
    })),
  ];

  return sections
    .flatMap(({ section, ...span }) => splitSection(doc.body, section, span, maxChars))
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
