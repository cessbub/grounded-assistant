import { search } from "../lib/search";

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
  console.error('Usage: npm run search -- "your question"');
  process.exit(1);
}
for (const passage of await search(question)) {
  console.log(`meaning #${passage.meaningRank} (${passage.score.toFixed(3)}), keywords #${passage.keywordRank ?? "none"}  ${passage.docTitle} > ${passage.section}`);
}
