"use client";

import { useState, useTransition } from "react";
import { setParticipation } from "@/app/actions";
import { toast, UNEXPECTED } from "@/lib/toast";

export function ParticipationToggle({
  characterId,
  sectId,
  monthKey,
  on,
  label,
}: {
  characterId: string;
  sectId: string;
  monthKey: string;
  on: boolean;
  label: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="row">
      <button
        type="button"
        className={on ? "" : "primary"}
        disabled={pending}
        onClick={() =>
          start(async () => {
            let res: Awaited<ReturnType<typeof setParticipation>>;
            try {
              res = await setParticipation(characterId, sectId, monthKey, !on);
            } catch (err) {
              console.error(err);
              res = { ok: false, error: UNEXPECTED };
            }
            setError(res.ok ? null : res.error);
            if (res.ok) toast.ok(on ? `Left ${label}` : `Joined ${label}`);
            else toast.error(res.error);
          })
        }
      >
        {on ? `Leave ${label}` : `Join ${label}`}
      </button>
      {error && <span className="err">{error}</span>}
    </span>
  );
}
