"use client";

import { useState, useTransition } from "react";
import { setParticipation } from "@/app/actions";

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
            const res = await setParticipation(characterId, sectId, monthKey, !on);
            setError(res.ok ? null : res.error);
          })
        }
      >
        {on ? `Leave ${label}` : `Join ${label}`}
      </button>
      {error && <span className="err">{error}</span>}
    </span>
  );
}
