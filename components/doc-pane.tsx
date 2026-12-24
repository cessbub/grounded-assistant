"use client";

import { useEffect, useRef } from "react";
import { toLines, type Line } from "@/lib/lines";
import type { Doc } from "@/lib/types";

export type OpenDoc = { docId: string; range?: { start: number; end: number } };

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" });
export const formatDate = (iso: string) => dateFormat.format(new Date(`${iso}T00:00:00Z`));

function Text({ body, line, range }: { body: string; line: Line; range: OpenDoc["range"] }) {
  const start = Math.max(line.start, range?.start ?? Infinity);
  const end = Math.min(line.end, range?.end ?? -Infinity);
  if (start >= end) return body.slice(line.start, line.end);
  return (
    <>
      {body.slice(line.start, start)}
      <mark>{body.slice(start, end)}</mark>
      {body.slice(end, line.end)}
    </>
  );
}

export function DocList({ docs, onOpen }: { docs: Doc[]; onOpen: (open: OpenDoc) => void }) {
  return (
    <section aria-label="Docs" className="p-6">
      <h2 className="text-lg font-semibold">
        The {docs.length} docs it searches
      </h2>
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {docs.map((doc) => (
          <li key={doc.id}>
            <button type="button" className="row-button" onClick={() => onOpen({ docId: doc.id })}>
              <span className="block font-medium">{doc.title}</span>
              <span className="block text-sm text-muted">
                {doc.owner}, effective {formatDate(doc.effective)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function DocView({ doc, range, onClose }: { doc: Doc; range: OpenDoc["range"]; onClose: () => void }) {
  const container = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    const mark = container.current?.querySelector("mark");
    (mark ?? heading.current)?.scrollIntoView({ block: "center" });
  }, [doc.id, range]);

  return (
    <article ref={container} aria-labelledby="doc-title" onKeyDown={(event) => event.key === "Escape" && onClose()}>
      <div className="sticky top-0 border-b border-line bg-surface-1 px-6 py-3">
        <button type="button" className="btn" onClick={onClose}>
          Close doc
        </button>
      </div>
      <div className="max-w-prose px-6 py-8">
        <h2 id="doc-title" ref={heading} tabIndex={-1} className="text-2xl font-semibold leading-tight outline-none">
          {doc.title}
        </h2>
        <p className="mt-2 text-sm text-muted">
          {doc.owner}, effective {formatDate(doc.effective)}
        </p>
        <div className="mt-6 leading-relaxed">
          {toLines(doc.body).map((line) => {
            const text = <Text body={doc.body} line={line} range={range} />;
            if (line.kind === "heading") {
              return (
                <h3 key={line.start} className="mt-8 text-lg font-semibold">
                  {text}
                </h3>
              );
            }
            if (line.kind === "text") {
              return (
                <p key={line.start} className="mt-3">
                  {text}
                </p>
              );
            }
            return (
              <p key={line.start} className="mt-2 grid grid-cols-[1.5rem_1fr] tabular-nums">
                <span>{line.marker}</span>
                <span>{text}</span>
              </p>
            );
          })}
        </div>
      </div>
    </article>
  );
}
