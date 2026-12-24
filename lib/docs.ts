import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import type { Doc } from "./types";

const DOCS_DIR = path.join(process.cwd(), "docs");

export function parseDoc(id: string, raw: string): Doc {
  const match = /^---\n([\s\S]*?)\n---\n+/.exec(raw);
  if (!match) throw new Error(`docs/${id}.md needs a front matter block with title, owner, and effective.`);
  const meta: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const colon = line.indexOf(":");
    if (colon > 0) meta[line.slice(0, colon).trim()] = line.slice(colon + 1).trim().replace(/^"(.*)"$/, "$1");
  }
  for (const field of ["title", "owner", "effective"]) {
    if (!meta[field]) throw new Error(`docs/${id}.md is missing "${field}" in its front matter.`);
  }
  return { id, title: meta.title, owner: meta.owner, effective: meta.effective, body: raw.slice(match[0].length).trimEnd() };
}

export async function loadDocs(): Promise<Doc[]> {
  const files = (await readdir(DOCS_DIR)).filter((name) => name.endsWith(".md")).sort();
  return Promise.all(
    files.map(async (name) => {
      const raw = await readFile(path.join(DOCS_DIR, name), "utf8");
      return parseDoc(name.replace(/\.md$/, ""), raw.replace(/\r\n/g, "\n"));
    }),
  );
}
