import { mkdir, writeFile } from "node:fs/promises";
import { embed } from "../lib/embed";
import { similarity } from "../lib/search";

// Draws the embedding picture in the README from real model output.
const question = "How do I get my money back?";
const others = [
  "When will I be paid back for a purchase?",
  "Submitting a reimbursement claim",
  "How do I connect to the wifi?",
  "Office wifi password",
  "How many vacation days do I get?",
];
const SHOWN = 48; // How many of the 384 numbers fit in the picture.

const [questionVector, ...otherVectors] = await embed([question, ...others]);
const rows = others
  .map((text, i) => ({ text, vector: otherVectors[i], score: similarity(questionVector, otherVectors[i]) }))
  .sort((a, b) => b.score - a.score);
const shownNumbers = [questionVector, ...otherVectors].flatMap((vector) => vector.slice(0, SHOWN));
const limit = Math.ceil(Math.max(...shownNumbers.map(Math.abs)) * 20) / 20;

const themes = {
  light: { surface: "#ffffff", ink: "#191919", muted: "#666666", axis: "#c2c2c2", middle: "#efefef", low: "#ec4647", high: "#257de0" },
  dark: { surface: "#191919", ink: "#efefef", muted: "#9c9c9c", axis: "#474747", middle: "#383838", low: "#eb6263", high: "#338ced" },
};
type Theme = (typeof themes)["light"];

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function color(value: number, theme: Theme): string {
  const pole = channels(value < 0 ? theme.low : theme.high);
  const amount = Math.min(Math.abs(value) / limit, 1);
  return `rgb(${channels(theme.middle).map((from, i) => Math.round(from + (pole[i] - from) * amount)).join(" ")})`;
}

const STRIP = 304;
const BAR = 668;
const BAR_WIDTH = 170;

function draw(theme: Theme): string {
  const strip = (vector: number[], y: number) =>
    vector.slice(0, SHOWN).map((value, i) => `<rect x="${STRIP + i * 7}" y="${y - 11}" width="6" height="22" fill="${color(value, theme)}"/>`).join("");
  const text = (x: number, y: number, value: string, attributes = "") => `<text x="${x}" y="${y}" ${attributes}>${value}</text>`;
  const muted = `fill="${theme.muted}" font-size="13"`;
  const barPath = (y: number, width: number) =>
    `<path d="M${BAR} ${y - 8}h${width - 4}a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h${4 - width}z" fill="${theme.high}"/>`;

  const body = rows.map(({ text: label, vector, score }, i) => {
    const y = 158 + i * 38;
    const width = Math.max(score, 0) * BAR_WIDTH;
    return text(20, y + 5, label) + strip(vector, y) + barPath(y, width) + text(BAR + width + 8, y + 5, score.toFixed(2));
  });
  const end = 158 + rows.length * 38;
  const legend = Array.from({ length: 21 }, (_, i) => `<rect x="${STRIP + 40 + i * 7}" y="${end + 5}" width="7" height="10" fill="${color(((i - 10) / 10) * limit, theme)}"/>`).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 ${end + 34}" font-family="system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif" font-size="14" fill="${theme.ink}">
<rect width="900" height="${end + 34}" rx="6" fill="${theme.surface}"/>
${text(20, 34, "Text", muted)}${text(STRIP, 34, `First ${SHOWN} of its ${questionVector.length} numbers`, muted)}${text(BAR, 34, "Similarity to the question", muted)}
${text(20, 69, question, 'font-weight="600"')}${strip(questionVector, 64)}${text(BAR, 69, "The question", muted)}
<path d="M20 98H880" stroke="${theme.axis}"/>
${text(BAR, 126, "0", muted)}${text(BAR + BAR_WIDTH, 126, "1", `${muted} text-anchor="end"`)}
<path d="M${BAR} 134V${end - 16}" stroke="${theme.axis}"/>
${body.join("\n")}
${text(STRIP, end + 15, `-${limit.toFixed(2)}`, muted)}${legend}${text(STRIP + 193, end + 15, `+${limit.toFixed(2)}`, muted)}
</svg>
`;
}

await mkdir("assets", { recursive: true });
for (const [name, theme] of Object.entries(themes)) await writeFile(`assets/embeddings-${name}.svg`, draw(theme));
console.log(rows.map(({ text, score }) => `${score.toFixed(2)}  ${text}`).join("\n"));
