"use client";

import { useState, useTransition } from "react";
import { askAboutEntry, keepEntry, withdrawQuestion } from "@/app/actions";
import { QUERY_REASONS, type QueryReasonKey, type QueryState } from "@/lib/queryReasons";
import { toast, UNEXPECTED } from "@/lib/toast";

type Res = { ok: true } | { ok: false; error: string };

function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, okText: string, then?: () => void) =>
    start(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          toast.ok(okText);
          then?.();
        } else toast.error(res.error);
      } catch (err) {
        console.error(err);
        toast.error(UNEXPECTED);
      }
    });
  return [pending, run] as const;
}

/**
 * "What?" under an entry about one of the user's characters: asks the writer's player about it with one of
 * the fixed reasons. Not "change this", only "what do you mean?"; only the writer's player sees it.
 */
export function AskAboutEntry({
  monthKey,
  scope,
  fromId,
  toId,
  writer,
  state,
  noPlayer,
  paired = false,
}: {
  monthKey: string;
  scope: string;
  fromId: string;
  toId: string;
  /** the writing character's name */
  writer: string;
  state: QueryState;
  /** nobody plays the writing character yet: there is nobody to ask */
  noPlayer: boolean;
  /** the entry has a paired type (Sire of / Childe of): "Wrong way around?" is offered too */
  paired?: boolean;
}) {
  const [pending, run] = useRun();
  const [choosing, setChoosing] = useState(false);

  if (state.status === "open")
    return (
      <div className="row query-row small">
        <span className="muted">
          You asked: &ldquo;{QUERY_REASONS[state.reason].short}&rdquo;. Only {writer}&apos;s player sees it.
        </span>
        <button type="button" className="small-btn" disabled={pending} onClick={() => run(() => withdrawQuestion(state.id), "Question withdrawn")}>
          Withdraw
        </button>
      </div>
    );
  if (state.status === "kept")
    return <div className="small muted query-row">You asked about this; {writer}&apos;s player kept it as it is.</div>;
  if (noPlayer)
    return (
      <div className="row query-row small">
        <button type="button" className="small-btn" disabled title={`Nobody plays ${writer} yet`}>
          What?
        </button>
        <span className="muted">Nobody plays {writer} yet.</span>
      </div>
    );
  if (!choosing)
    return (
      <div className="row query-row">
        <button
          type="button"
          className="small-btn"
          onClick={() => setChoosing(true)}
          title={`Ask ${writer}'s player what this is about, e.g. if they may have mixed your character up with someone else`}
        >
          What?
        </button>
      </div>
    );
  return (
    <div className="row query-row small">
      <span className="muted">Ask {writer}&apos;s player:</span>
      {(Object.keys(QUERY_REASONS) as QueryReasonKey[])
        .filter((r) => paired || r !== "WRONG_WAY")
        .map((r) => (
        <button
          key={r}
          type="button"
          className="small-btn"
          disabled={pending}
          title={QUERY_REASONS[r].full}
          onClick={() => run(() => askAboutEntry({ monthKey, scope, fromId, toId, reason: r }), `Asked ${writer}'s player`, () => setChoosing(false))}
        >
          {QUERY_REASONS[r].short}
        </button>
      ))}
      <button type="button" className="small-btn" disabled={pending} onClick={() => setChoosing(false)}>
        Cancel
      </button>
    </div>
  );
}

/** For the writer, next to their entry (and on the Updates page): an open question about it. */
export function QuestionNote({ queryId, asker, reason, hint = true }: { queryId: string; asker: string; reason: QueryReasonKey; hint?: boolean }) {
  const [pending, run] = useRun();
  return (
    <div className="notice query-note small row">
      <span>
        <strong>{asker}&apos;s player asks:</strong> &ldquo;{QUERY_REASONS[reason].full}&rdquo;
        {hint && <span className="muted"> Changing the entry answers it too.</span>}
      </span>
      <span className="spacer" />
      <button type="button" className="small-btn" disabled={pending} onClick={() => run(() => keepEntry(queryId), "Kept as it is")}>
        Fine as it is
      </button>
    </div>
  );
}
