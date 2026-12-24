export type Doc = {
  id: string;
  title: string;
  owner: string;
  effective: string;
  body: string;
};

/** `text` is always the exact slice of the doc body from `start` to `end`. */
export type Chunk = {
  id: string;
  docId: string;
  docTitle: string;
  effective: string;
  section: string;
  text: string;
  start: number;
  end: number;
};

export type IndexedChunk = Chunk & { vector: number[] };

/**
 * `score` is the cosine similarity. The ranks count from 1 among all passages.
 * `keywordRank` is missing when the passage shares no words with the question.
 */
export type Passage = Chunk & { score: number; meaningRank: number; keywordRank?: number };

/**
 * A cited range, in character positions of the doc body.
 * When `verified` is false, the quote isn't in the passage and the range covers the whole passage.
 */
export type Citation = {
  number: number;
  docId: string;
  docTitle: string;
  passageId: string;
  start: number;
  end: number;
  quote: string;
  verified: boolean;
};

export type AnswerPart = { text: string; citations: Citation[] };

export type Answer = {
  parts: AnswerPart[];
  passages: Passage[];
  model: string;
  instructionsVersion: string;
};
