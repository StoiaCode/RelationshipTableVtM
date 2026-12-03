"use client";

import { useEffect, useState, useTransition } from "react";
import { revealCrossEntry, setCrossOptIn, setHidePlayer } from "@/app/actions";
import { toast, UNEXPECTED } from "@/lib/toast";

type Res = { ok: true } | { ok: false; error: string };

function useAction() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, okText: string, onFail?: () => void) =>
    start(async () => {
      try {
        const res = await fn();
        if (res.ok) toast.ok(okText);
        else {
          toast.error(res.error);
          onFail?.();
        }
      } catch (err) {
        console.error(err);
        toast.error(UNEXPECTED);
        onFail?.();
      }
    });
  return [pending, run] as const;
}

/** Turns cross-sect opinions on or off for a character. Off hides everything; nothing is deleted. */
export function CrossOptInToggle({ characterId, name, on }: { characterId: string; name: string; on: boolean }) {
  const [pending, run] = useAction();
  return (
    <button
      type="button"
      className={on ? "" : "primary"}
      disabled={pending}
      onClick={() =>
        run(
          () => setCrossOptIn(characterId, !on),
          on ? `Cross-sect opinions off for ${name}` : `Cross-sect opinions on for ${name}`,
        )
      }
      title={
        on
          ? "Hides this character from the cross-sect tables, and everything written by or about them there. Nothing is deleted: turning it on again brings it all back."
          : undefined
      }
    >
      {on ? "Turn cross-sect opinions off" : "Take part in cross-sect opinions"}
    </button>
  );
}

/** The same as a small switch, for the My characters page. */
export function CrossOptInSwitch({ characterId, name, on: saved }: { characterId: string; name: string; on: boolean }) {
  const [pending, run] = useAction();
  // flips at once; goes back if saving fails
  const [on, setOn] = useState(saved);
  useEffect(() => setOn(saved), [saved]);
  return (
    <label className="switch-row small" aria-busy={pending}>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={pending}
        onChange={() => {
          setOn(!on);
          run(
            () => setCrossOptIn(characterId, !on),
            on ? `Cross-sect opinions off for ${name}` : `Cross-sect opinions on for ${name}`,
            () => setOn(on),
          );
        }}
      />
      <span>Take part in cross-sect opinions</span>
      <span className="muted switch-note">
        {on ? "Shows up in the Cross-sect tables once they have written something." : "Off: other sects don't see this character."}
      </span>
    </label>
  );
}

/** Hides "Played by" from other players. */
export function HidePlayerSwitch({ characterId, name, on: saved }: { characterId: string; name: string; on: boolean }) {
  const [pending, run] = useAction();
  const [on, setOn] = useState(saved);
  useEffect(() => setOn(saved), [saved]);
  return (
    <label className="switch-row small" aria-busy={pending}>
      <input
        type="checkbox"
        checked={on}
        disabled={pending}
        onChange={() => {
          setOn(!on);
          run(
            () => setHidePlayer(characterId, !on),
            on ? `Others see who plays ${name} again` : `Others don't see who plays ${name}`,
            () => setOn(on),
          );
        }}
      />
      <span>Hide who plays this character</span>
      <span className="muted switch-note">
        {on ? "Only you and the admins see \u201cPlayed by\u201d." : "Other players see \u201cPlayed by\u201d on the character page."}
      </span>
    </label>
  );
}

/** For the player of the character an opinion is about: let everyone who sees the cell read it, or hide it again. */
export function CrossRevealButton({
  monthKey,
  fromId,
  toId,
  revealed,
}: {
  monthKey: string;
  fromId: string;
  toId: string;
  revealed: boolean;
}) {
  const [pending, run] = useAction();
  return (
    <button
      type="button"
      className="small-btn"
      disabled={pending}
      onClick={() => {
        if (
          !revealed &&
          !window.confirm(
            "Reveal this opinion?\n\nEveryone in both sects who takes part in cross-sect opinions will be able to read it. Don't reveal anything that could be used out of character (meta). When in doubt, leave it hidden.",
          )
        )
          return;
        run(() => revealCrossEntry({ monthKey, fromId, toId, revealed: !revealed }), revealed ? "Hidden again" : "Revealed");
      }}
      title={
        revealed
          ? "Only you and its writer's player can read it again; everyone else sees that there is an opinion."
          : "Everyone who sees this cell in the cross-sect tables can read it. If the writer changes it, it is hidden again."
      }
    >
      {revealed ? "Hide again" : "Reveal this opinion"}
    </button>
  );
}
