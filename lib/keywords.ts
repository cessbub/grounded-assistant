// Words that say nothing about the topic. Without this list, "how much for" can outrank a real match.
const FILLER = new Set(
  ("a about am an and any are as at be been but by can could did do does for from get gets got had has have how i if im in is it its " +
    "just like many me much my of on or our should so than that the their them then there they this to up us was we were what whats when " +
    "where which who whose why will with would you your").split(" "),
);

/** Splits text into lowercase words and numbers, without filler words. */
const words = (text: string): string[] => (text.toLowerCase().replaceAll(/['’]/g, "").match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !FILLER.has(word));

// Standard BM25 settings: how fast repeated words stop adding score, and how much long texts are held back.
const K1 = 1.2;
const B = 0.75;

/** Scores each text by the words it shares with the question (BM25). Rare words count more. */
export function keywordScores(question: string, texts: string[]): number[] {
  const docs = texts.map(words);
  const averageLength = docs.reduce((sum, doc) => sum + doc.length, 0) / docs.length;
  const terms = [...new Set(words(question))].map((term) => {
    const matches = docs.filter((doc) => doc.includes(term)).length;
    return { term, weight: Math.log(1 + (docs.length - matches + 0.5) / (matches + 0.5)) };
  });
  return docs.map((doc) =>
    terms.reduce((sum, { term, weight }) => {
      const count = doc.filter((word) => word === term).length;
      return sum + (weight * count * (K1 + 1)) / (count + K1 * (1 - B + (B * doc.length) / averageLength));
    }, 0),
  );
}
