export type Line = { kind: "heading" | "bullet" | "step" | "text"; marker?: string; start: number; end: number };

/** Splits a doc body into display lines and keeps each line's position, so a cited range can be highlighted. */
export function toLines(body: string): Line[] {
  const lines: Line[] = [];
  let offset = 0;
  for (const raw of body.split("\n")) {
    const prefix = /^(## |- |\d+\. )/.exec(raw)?.[0] ?? "";
    if (raw.trim()) {
      lines.push({
        kind: prefix === "## " ? "heading" : prefix === "- " ? "bullet" : prefix ? "step" : "text",
        marker: prefix.trim() || undefined,
        start: offset + prefix.length,
        end: offset + raw.length,
      });
    }
    offset += raw.length + 1;
  }
  return lines;
}
