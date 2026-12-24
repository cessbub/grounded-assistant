"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { MAX_QUESTION_CHARS, TOP_K } from "@/lib/config";
import { postJson } from "@/lib/post-json";
import type { Answer, Doc, Passage } from "@/lib/types";
import { DocList, DocView, type OpenDoc } from "./doc-pane";
import { Exchange, type ExchangeState } from "./exchange";

export function Workspace({ docs }: { docs: Doc[] }) {
  const [exchanges, setExchanges] = useState<ExchangeState[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<OpenDoc | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const latest = useRef<HTMLDivElement>(null);
  const openDoc = docs.find((doc) => doc.id === open?.docId);

  useEffect(() => {
    if (exchanges.length) latest.current?.scrollIntoView({ block: "start" });
  }, [exchanges.length]);

  function show(next: OpenDoc) {
    if (!open) opener.current = document.activeElement as HTMLElement;
    setOpen(next);
  }

  function close() {
    setOpen(null);
    requestAnimationFrame(() => opener.current?.isConnected && opener.current.focus());
  }

  async function ask(event?: FormEvent) {
    event?.preventDefault();
    const text = question.trim();
    if (!text || busy) return;
    const id = Date.now();
    const update = (change: Partial<ExchangeState>) =>
      setExchanges((all) => all.map((exchange) => (exchange.id === id ? { ...exchange, ...change } : exchange)));

    setBusy(true);
    setQuestion("");
    setExchanges((all) => [...all, { id, question: text }]);
    try {
      const { passages } = await postJson<{ passages: Passage[] }>("/api/search", { question: text });
      update({ passages });
      const answer = await postJson<Answer>("/api/ask", { question: text });
      update({ answer, passages: answer.passages });
    } catch (error) {
      update({ error: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void ask();
    }
  }

  return (
    <div className="grid h-dvh grid-cols-1 lg:grid-cols-[7fr_5fr]">
      <main className={`flex min-h-0 flex-col ${openDoc ? "max-lg:invisible" : ""}`}>
        <header className="border-b border-line px-6 py-4">
          <h1 className="text-xl font-semibold">Ask the handbook</h1>
          <p className="text-sm text-muted">Sandpiper Commons is a fictional nonprofit. Its docs disagree in places on purpose.</p>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="max-w-3xl px-6 py-8">
            {exchanges.length === 0 && (
              <p className="max-w-prose leading-relaxed">
                Ask about expenses, travel, events, donor reports, privacy, or leave. The app finds the {TOP_K} closest passages, and an AI model answers from
                those alone.
              </p>
            )}
            {exchanges.map((exchange, i) => (
              <div key={exchange.id} ref={i === exchanges.length - 1 ? latest : undefined}>
                <Exchange exchange={exchange} onOpen={show} />
              </div>
            ))}
          </div>
          {exchanges.length === 0 && (
            <div className="border-t border-line lg:hidden">
              <DocList docs={docs} onOpen={show} />
            </div>
          )}
        </div>

        <form onSubmit={ask} className="border-t border-line px-6 py-4">
          <div className="max-w-3xl">
            <label htmlFor="question" className="mb-1 block font-medium">
              Your question
            </label>
            <div className="flex items-end gap-3">
              <textarea
                id="question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={onKeyDown}
                maxLength={MAX_QUESTION_CHARS}
                rows={2}
                aria-describedby="question-hint"
                className="field resize-none"
              />
              <button type="submit" className="btn btn-primary" disabled={busy || !question.trim()}>
                {busy ? "Asking" : "Ask"}
              </button>
            </div>
            <p id="question-hint" className="mt-1 text-sm text-muted">
              The app doesn't remember earlier questions, so include the details each time.
            </p>
          </div>
        </form>
      </main>

      <aside
        aria-label="Source docs"
        className={`min-h-0 overflow-y-auto bg-surface-1 lg:static lg:block lg:border-l lg:border-line ${openDoc ? "fixed inset-0" : "hidden"}`}
      >
        {openDoc && <DocView doc={openDoc} range={open?.range} onClose={close} />}
        {/* The list stays mounted so focus can return to the row that opened the doc. */}
        <div hidden={Boolean(openDoc)}>
          <DocList docs={docs} onOpen={show} />
        </div>
      </aside>
    </div>
  );
}
