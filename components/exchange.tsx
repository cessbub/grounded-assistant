"use client";

import { useState } from "react";
import type { Answer, Citation, Passage } from "@/lib/types";
import type { OpenDoc } from "./doc-pane";
import { LogForm } from "./log-form";

export type ExchangeState = { id: number; question: string; passages?: Passage[]; answer?: Answer; error?: string };

function CitationButton({ citation, onOpen }: { citation: Citation; onOpen: (open: OpenDoc) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen({ docId: citation.docId, range: { start: citation.start, end: citation.end } })}
      aria-label={`Source ${citation.number}: ${citation.docTitle}${citation.verified ? "" : ", quote not found"}`}
      title={citation.docTitle}
      className={`mx-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-sm px-1 text-sm font-semibold tabular-nums hover:underline active:opacity-80 ${
        citation.verified ? "bg-highlight text-highlight-ink" : "border border-dashed border-danger text-danger"
      }`}
    >
      {citation.number}
      {!citation.verified && "?"}
    </button>
  );
}

function PassageList({ passages, answer, onOpen }: { passages: Passage[]; answer?: Answer; onOpen: (open: OpenDoc) => void }) {
  const cited = new Set(answer?.parts.flatMap((part) => part.citations.map((citation) => citation.passageId)));
  return (
    <details className="mt-4" open={!answer}>
      <summary className="min-h-11 py-2 font-medium">Passages the search found ({passages.length})</summary>
      <table className="w-full border-collapse text-left">
        <thead className="text-sm text-muted">
          <tr className="border-b border-line">
            <th scope="col" className="py-2 pr-4 font-normal">
              Doc and section
            </th>
            {answer && (
              <th scope="col" className="py-2 pr-4 font-normal">
                Cited
              </th>
            )}
            <th scope="col" className="py-2 pr-4 text-right font-normal">
              Meaning rank
            </th>
            <th scope="col" className="py-2 text-right font-normal">
              Keyword rank
            </th>
          </tr>
        </thead>
        <tbody>
          {passages.map((passage) => (
            <tr key={passage.id} className="border-b border-line">
              <td className="pr-4">
                <button
                  type="button"
                  className="row-button"
                  onClick={() => onOpen({ docId: passage.docId, range: { start: passage.start, end: passage.end } })}
                >
                  <span className="block">{passage.section}</span>
                  <span className="block text-sm text-muted">{passage.docTitle}</span>
                </button>
              </td>
              {answer && <td className="pr-4">{cited.has(passage.id) ? "Yes" : "No"}</td>}
              <td className="pr-4 text-right tabular-nums">{passage.meaningRank}</td>
              <td className="text-right tabular-nums">{passage.keywordRank ?? "None"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function Exchange({ exchange, onOpen }: { exchange: ExchangeState; onOpen: (open: OpenDoc) => void }) {
  const [log, setLog] = useState<"closed" | "open" | "saved">("closed");
  const { question, passages, answer, error } = exchange;
  const unverified = [
    ...new Map(answer?.parts.flatMap((part) => part.citations.filter((citation) => !citation.verified).map((citation) => [citation.number, citation]))).values(),
  ];

  return (
    <article className="border-b border-line py-8 first:pt-0 last:border-b-0">
      <h2 className="text-lg font-semibold wrap-anywhere">{question}</h2>

      <div aria-live="polite" className="mt-3">
        {answer && (
          <p className="whitespace-pre-wrap leading-relaxed">
            {answer.parts.map((part, i) => (
              <span key={i}>
                {part.text}
                {part.citations.map((citation) => (
                  <CitationButton key={citation.number} citation={citation} onOpen={onOpen} />
                ))}
              </span>
            ))}
          </p>
        )}
        {unverified.map((citation) => (
          <p key={citation.number} className="mt-3 text-danger">
            Source {citation.number} quotes words that aren't in the passage: "{citation.quote}"
          </p>
        ))}
        {answer && <p className="mt-3 text-sm text-muted">Answered by {answer.model}</p>}
        {error && <p className="text-danger">{error}</p>}
        {!answer && !error && <p className="text-muted">{passages ? "Writing an answer from the passages" : "Searching the docs"}</p>}
      </div>

      {passages && <PassageList key={answer ? "answered" : "searching"} passages={passages} answer={answer} onOpen={onOpen} />}

      {answer && log === "closed" && (
        <button type="button" className="btn mt-4" onClick={() => setLog("open")}>
          Log a miss
        </button>
      )}
      {answer && log === "open" && (
        <LogForm question={question} answer={answer} onSaved={() => setLog("saved")} onCancel={() => setLog("closed")} />
      )}
      {log === "saved" && (
        <p role="status" className="mt-4">
          Saved to error-log.csv.
        </p>
      )}
    </article>
  );
}
