import { expect, test } from "vitest";
import { checkAnswer, loadQuestions, neededRanks, parseCsv, wilson, type EvalQuestion } from "../lib/evals";
import { loadIndex } from "../lib/search";

const question: EvalQuestion = {
  id: "1",
  split: "dev",
  type: "plain",
  question: "How long?",
  rightAnswer: "Two weeks.",
  needs: [["a > One", "b > Two"], ["c > Three"]],
  keyFacts: [["two weeks", "2 weeks"], ["$15", "15"]],
};

test("reads quoted CSV fields", () => {
  expect(parseCsv('id,text\n1,"a, ""b""\nc"\n2,plain\n')).toEqual([
    { id: "1", text: 'a, "b"\nc' },
    { id: "2", text: "plain" },
  ]);
});

test("uses the best passage in each needed group", () => {
  const ranking = [{ docId: "x", section: "Other" }, { docId: "b", section: "Two" }, { docId: "a", section: "One" }];
  expect(neededRanks(question, ranking)).toEqual([2, Infinity]);
});

test("checks key facts as whole words", () => {
  expect(checkAnswer(question, "You have two weeks and $15.").pass).toBe(true);
  expect(checkAnswer(question, "You have two-weeks and $150.")).toEqual({ pass: false, reason: "missing: $15 or 15" });
  expect(checkAnswer(question, "I don't know. The passages I found don't cover that.").pass).toBe(false);
});

test("expects a question the docs don't cover to get no answer", () => {
  const uncovered = { ...question, needs: [], keyFacts: [] };
  expect(checkAnswer(uncovered, "I don’t know.").pass).toBe(true);
  expect(checkAnswer(uncovered, "It costs $5.").pass).toBe(false);
});

test("gives a Wilson interval inside 0 and 1", () => {
  const [low, high] = wilson(10, 10);
  expect(low).toBeCloseTo(0.722, 3);
  expect(high).toBeCloseTo(1, 5);
});

test("every needed passage in questions.csv exists in the docs", async () => {
  const names = new Set((await loadIndex()).map(({ docId, section }) => `${docId} > ${section}`));
  const missing = (await loadQuestions()).flatMap(({ needs }) => needs.flat()).filter((name) => !names.has(name));
  expect(missing).toEqual([]);
});
