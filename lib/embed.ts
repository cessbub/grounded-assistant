import path from "node:path";
import { env, pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";
import { EMBEDDING_MODEL } from "./config";

env.cacheDir = path.join(process.cwd(), ".cache", "models");

let extractor: Promise<FeatureExtractionPipeline> | undefined;

/** Turns each text into a vector of length 1. The model runs on this computer. */
export async function embed(texts: string[]): Promise<number[][]> {
  extractor ??= pipeline("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" }).catch((error) => {
    extractor = undefined;
    throw error;
  });
  const output = await (await extractor)(texts, { pooling: "mean", normalize: true });
  return output.tolist() as number[][];
}

/**
 * Embeds questions one at a time, as the app does. In a batch, padding changes each vector slightly,
 * which can swap the passages near the limit and make an evaluation differ from the app.
 */
export async function embedQuestions(questions: string[]): Promise<number[][]> {
  const vectors: number[][] = [];
  for (const question of questions) vectors.push(...(await embed([question])));
  return vectors;
}
