import { expect, test } from "vitest";
import { chunkDoc, plainHeadings } from "../lib/chunk";
import { loadDocs, parseDoc } from "../lib/docs";
import { toLines } from "../lib/lines";

test("every chunk is an exact slice of its doc", async () => {
  for (const doc of await loadDocs()) {
    const chunks = chunkDoc(doc);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(doc.body.slice(chunk.start, chunk.end)).toBe(chunk.text);
  }
});

test("a long section splits at blank lines and keeps all its text", () => {
  const paragraphs = ["a".repeat(60), "b".repeat(60), "c".repeat(60)];
  const doc = parseDoc("x", `---\ntitle: X\nowner: Y\neffective: 2026-01-01\n---\n\n## Long\n\n${paragraphs.join("\n\n")}\n`);
  const chunks = chunkDoc(doc, 130);
  expect(chunks.map((chunk) => chunk.text)).toEqual([`${paragraphs[0]}\n\n${paragraphs[1]}`, paragraphs[2]]);
  expect(chunks.every((chunk) => chunk.section === "Long")).toBe(true);
});

test("text without blank lines still splits, at line breaks and then at sentences", () => {
  const sentences = Array.from({ length: 6 }, (_, i) => `Sentence number ${i} has some words in it.`);
  const lines = [sentences.slice(0, 2).join(" "), "Short line.", sentences.slice(2).join(" ")];
  const body = lines.join("\n");
  const chunks = chunkDoc({ id: "x", title: "X", owner: "Y", effective: "2026-01-01", body }, 100);
  for (const chunk of chunks) {
    expect(chunk.text.length).toBeLessThanOrEqual(100);
    expect(body.slice(chunk.start, chunk.end)).toBe(chunk.text);
  }
  expect(chunks.map((chunk) => chunk.text).join(" ").split(/\s+/)).toEqual(body.split(/\s+/));
});

test("a split passage keeps the plain heading above it", () => {
  const item = (word: string) => `The ${word} change is described here in one full sentence.`;
  const body = [item("intro"), "v2.1 Update", "", item("first"), "Bug fixes", item("second"), item("third"), "v2.0 Update", "", item("fourth"), item("fifth")].join("\n");
  const chunks = chunkDoc({ id: "x", title: "X", owner: "Y", effective: "2026-01-01", body }, 100);
  const sectionOf = (word: string) => chunks.find((chunk) => chunk.text.includes(`The ${word} `))?.section;
  expect(["intro", "first", "third", "fifth"].map(sectionOf)).toEqual(["Introduction", "v2.1 Update", "v2.1 Update > Bug fixes", "v2.0 Update"]);
  for (const chunk of chunks) {
    expect(chunk.text).not.toMatch(/\S\s+(v2\.\d Update|Bug fixes)$/);
    expect(body.slice(chunk.start, chunk.end)).toBe(chunk.text);
  }
});

test("a version number on its own line is a heading, even after a line without a full stop", () => {
  const body = "1.6.4\nFixed one thing\n1.6.3\nFixed another thing";
  expect(plainHeadings(body, { start: 0, end: body.length }).map(({ text }) => text)).toEqual(["1.6.4", "1.6.3"]);
});

test("a line of ordinary text is not a heading", () => {
  const body = "First line of a paragraph that\ncarries on here without a stop\nand ends.\n\nI said, “No way!”\nThey left.\n\nReal heading\nText follows it.";
  expect(plainHeadings(body, { start: 0, end: body.length }).map(({ text }) => text)).toEqual(["Real heading"]);
});

test("a doc without its details is rejected", () => {
  expect(() => parseDoc("x", "Just text")).toThrow("front matter");
});

test("display lines keep their position in the doc", () => {
  const body = "Intro.\n\n## Head\n\n1. First\n- Dot";
  expect(toLines(body).map((line) => [line.kind, body.slice(line.start, line.end)])).toEqual([
    ["text", "Intro."],
    ["heading", "Head"],
    ["step", "First"],
    ["bullet", "Dot"],
  ]);
});
