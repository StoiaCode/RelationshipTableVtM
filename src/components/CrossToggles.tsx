"use client";

import { useTransition } from "react";
import { revealCrossEntry, setCrossOptIn } from "@/app/actions";
import { toast, UNEXPECTED } from "@/lib/toast";

type Res = { ok: true } | { ok: false; error: string };

function useAction() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<Res>, okText: string) =>
    start(async () => {
      try {
        const res = await fn();
        if (res.ok) toast.ok(okText);
        else toast.error(res.error);
      } catch (err) {
        console.error(err);
        toast.error(UNEXPECTED);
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
