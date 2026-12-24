import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { chunkDoc } from "../lib/chunk";
import { loadDocs } from "../lib/docs";
import { embed } from "../lib/embed";
import { INDEX_PATH } from "../lib/search";

const docs = await loadDocs();
const chunks = docs.flatMap((doc) => chunkDoc(doc));
const vectors = await embed(chunks.map((chunk) => `${chunk.docTitle}. ${chunk.section}.\n${chunk.text}`));

await mkdir(path.dirname(INDEX_PATH), { recursive: true });
// Writing to a second file first means a running app never reads a half-written index.
await writeFile(`${INDEX_PATH}.tmp`, JSON.stringify(chunks.map((chunk, i) => ({ ...chunk, vector: vectors[i] }))));
await rename(`${INDEX_PATH}.tmp`, INDEX_PATH);
console.log(`Indexed ${chunks.length} passages from ${docs.length} docs.`);
