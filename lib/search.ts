import { readFile } from "node:fs/promises";
import path from "node:path";
import { TOP_K } from "./config";
import { embed } from "./embed";
import { keywordScores } from "./keywords";
import type { IndexedChunk, Passage } from "./types";

export const INDEX_PATH = path.join(process.cwd(), "data", "index.json");

/** Vectors have length 1, so the dot product equals cosine similarity. */
export function similarity(a: number[], b: number[]): number {
  return a.reduce((sum, value, i) => sum + value * b[i], 0);
}

// Standard setting for reciprocal rank fusion. It stops one very high rank from deciding the result alone.
const FUSION_OFFSET = 60;

/** Ranks from 1, highest score first. Scores of 0 or less get no rank when `matchesOnly` is set. */
function ranks(scores: number[], matchesOnly = false): Map<number, number> {
  const order = scores.map((_, i) => i).filter((i) => !matchesOnly || scores[i] > 0);
  return new Map(order.sort((a, b) => scores[b] - scores[a]).map((index, position) => [index, position + 1]));
}

export type Method = "meaning" | "keywords" | "fusion" | "alternate";

/** The sort value for each method. Higher comes first. */
const COMBINE: Record<Method, (meaningRank: number, keywordRank: number) => number> = {
  meaning: (meaningRank) => -meaningRank,
  keywords: (_, keywordRank) => -keywordRank,
  fusion: (meaningRank, keywordRank) => 1 / (FUSION_OFFSET + meaningRank) + 1 / (FUSION_OFFSET + keywordRank),
  // Takes the best by meaning, the best by keywords, the second by meaning, and so on. Meaning goes first on a tie.
  alternate: (meaningRank, keywordRank) => -Math.min(meaningRank, keywordRank + 0.5),
};

/**
 * Ranks passages by meaning and by shared words, then combines the two ranks.
 * The app always uses "alternate". The other methods are there so the evaluation can compare them.
 */
export function rank(question: string, query: number[], chunks: IndexedChunk[], topK = TOP_K, method: Method = "alternate"): Passage[] {
  const byMeaning = ranks(chunks.map(({ vector }) => similarity(query, vector)));
  const byKeyword = ranks(keywordScores(question, chunks.map((chunk) => `${chunk.docTitle} ${chunk.section} ${chunk.text}`)), true);

  return chunks
    .map(({ vector, ...chunk }, i) => ({
      passage: { ...chunk, score: similarity(query, vector), meaningRank: byMeaning.get(i)!, keywordRank: byKeyword.get(i) },
      combined: COMBINE[method](byMeaning.get(i)!, byKeyword.get(i) ?? Infinity),
    }))
    .sort((a, b) => b.combined - a.combined || a.passage.meaningRank - b.passage.meaningRank)
    .slice(0, topK)
    .map(({ passage }) => passage);
}

export async function loadIndex(): Promise<IndexedChunk[]> {
  return JSON.parse(await readFile(INDEX_PATH, "utf8")) as IndexedChunk[];
}

export async function search(question: string, topK = TOP_K): Promise<Passage[]> {
  const chunks = await loadIndex();
  const [query] = await embed([question]);
  return rank(question, query, chunks, topK);
}
