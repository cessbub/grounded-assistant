import { expect, test } from "vitest";
import { pickModel } from "../lib/answer";
import { findQuote, toParts } from "../lib/cite";
import { explain, readParts } from "../lib/gemini";
import { toCsvLine } from "../lib/log";
import type { Passage } from "../lib/types";

const passage: Passage = { id: "d#1", docId: "d", docTitle: "D", effective: "2026-01-01", section: "S", text: "One. Two.", start: 100, end: 109, score: 0.5, meaningRank: 1 };

test("citations point at the full doc, and a repeated quote keeps its number", () => {
  const two = { passage: 0, start: 5, end: 9, quote: "Two." };
  const one = { passage: 0, start: 0, end: 5, quote: "One. " };
  const parts = toParts([{ text: "a", citations: [two] }, { text: "b", citations: [] }, { text: "c", citations: [one, two] }], [passage]);
  expect(parts[0].citations[0]).toMatchObject({ number: 1, start: 105, end: 109 });
  expect(parts[1].citations).toEqual([]);
  expect(parts[2].citations.map((citation) => citation.number)).toEqual([2, 1]);
});

test("log rows survive commas, quotes, and line breaks", () => {
  expect(toCsvLine(["plain", 'say "hi", ok', "two\nlines"])).toBe('plain,"say ""hi"", ok","two\nlines"\n');
});

test("a quote matches across line breaks but not with changed words", () => {
  expect(findQuote("within 14 days", "Send it within\n14 days.")).toEqual({ start: 8, end: 22 });
  expect(findQuote("within 30 days", "Send it within\n14 days.")).toBeUndefined();
  expect(findQuote("  ", "Text")).toBeUndefined();
});

test("a Gemini quote that isn't in the passage is kept and marked unverified", () => {
  const json = JSON.stringify({ parts: [{ text: "A.", citations: [{ passage: 1, quote: "Two." }] }, { text: "B.", citations: [{ passage: 1, quote: "Three." }] }] });
  const parts = toParts(readParts(json, [passage]), [passage]);
  expect(parts.map((part) => part.text).join("")).toBe("A. B.");
  expect(parts[0].citations[0]).toMatchObject({ verified: true, start: 105, end: 109 });
  expect(parts[1].citations[0]).toMatchObject({ verified: false, start: 100, end: 109, quote: "Three." });
});

test("unreadable Gemini answers give a clear error", () => {
  expect(() => readParts("not json", [passage])).toThrow("couldn't read");
  expect(() => readParts('{"parts":[{"text":"A.","citations":[{"passage":9,"quote":"x"}]}]}', [passage])).toThrow("couldn't read");
});

test("the key decides which model answers, unless ANSWER_WITH is set", () => {
  expect(pickModel({})).toBe("claude");
  expect(pickModel({ GEMINI_API_KEY: "x" })).toBe("gemini");
  expect(pickModel({ GEMINI_API_KEY: "x", ANSWER_WITH: "claude" })).toBe("claude");
  expect(() => pickModel({ ANSWER_WITH: "gpt" })).toThrow("ANSWER_WITH");
});

test("a rejected Gemini key is explained from Google's response body", () => {
  const body = JSON.stringify([{ error: { code: 400, message: "API key not valid. Please pass a valid API key." } }]);
  const error = Object.assign(new Error("400 API error occurred"), { status: 400, body });
  expect(explain(error)).toMatchObject({ status: 401, message: expect.stringContaining("didn't accept your Gemini key") });
});
