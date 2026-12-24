"use client";

import { useId, useState, type FormEvent } from "react";
import { FAILURE_TYPES } from "@/lib/failure-types";
import { postJson } from "@/lib/post-json";
import type { Answer } from "@/lib/types";

type Props = { question: string; answer: Answer; onSaved: () => void; onCancel: () => void };

export function LogForm({ question, answer, onSaved, onCancel }: Props) {
  const id = useId();
  const [status, setStatus] = useState<{ saving: boolean; error?: string }>({ saving: false });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setStatus({ saving: true });
    try {
      await postJson("/api/log", {
        ...fields,
        question,
        what_it_said: answer.parts
          .map((part) => part.text + part.citations.map(({ verified, quote }) => (verified ? "" : ` [quote not in passage: "${quote}"]`)).join(""))
          .join(""),
        passages_found: answer.passages.map((passage) => `${passage.docId} > ${passage.section} (${passage.score.toFixed(2)}, meaning #${passage.meaningRank}, keywords #${passage.keywordRank ?? "none"})`).join("; "),
        instructions_version: answer.instructionsVersion,
        model: answer.model,
      });
      onSaved();
    } catch (error) {
      setStatus({ saving: false, error: (error as Error).message });
    }
  }

  return (
    <form onSubmit={save} className="mt-4 grid gap-4 border-l-2 border-ink pl-4">
      <p className="text-sm text-muted">The question, the answer, and the passages found are saved with your notes in error-log.csv.</p>
      <div>
        <label htmlFor={`${id}-type`} className="mb-1 block font-medium">
          What went wrong
        </label>
        <select id={`${id}-type`} name="failure_type" required defaultValue="" className="field min-h-11">
          <option value="" disabled>
            Choose one
          </option>
          {FAILURE_TYPES.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-right`} className="mb-1 block font-medium">
          Right answer and source doc
        </label>
        <textarea id={`${id}-right`} name="right_answer_and_source" required rows={2} className="field" />
      </div>
      <div>
        <label htmlFor={`${id}-cause`} className="mb-1 block font-medium">
          Likely cause (optional)
        </label>
        <textarea id={`${id}-cause`} name="likely_cause" rows={2} className="field" />
      </div>
      {status.error && (
        <p role="alert" className="text-danger">
          {status.error}
        </p>
      )}
      <div className="flex gap-3">
        <button type="submit" className="btn btn-primary" disabled={status.saving}>
          {status.saving ? "Saving" : "Save to log"}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
