import { expect, test } from "vitest";
import { chunkDoc } from "../lib/chunk";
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
