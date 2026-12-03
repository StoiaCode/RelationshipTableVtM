"use client";

import { usePathname, useRouter } from "next/navigation";

export function MonthPicker({ months, value, labels }: { months: string[]; value: string; labels: Record<string, string> }) {
  const router = useRouter();
  const path = usePathname();
  return (
    <label className="inline">
      <span className="muted">Month</span>
      <select value={value} onChange={(e) => router.push(`${path}?m=${e.target.value}`)}>
        {months.map((m, i) => (
          <option key={m} value={m}>
            {labels[m]}
            {i === 0 ? " (current)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
