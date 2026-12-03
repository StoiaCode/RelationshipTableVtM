"use client";

import { usePathname, useRouter } from "next/navigation";
import type { SectLite } from "@/lib/sects";
import { LAST_SECT_COOKIE } from "@/lib/lastSect";

/** Switches between the sects the viewer can see, staying on the same kind of page where it makes sense. */
export function SectSwitcher({ sects, current }: { sects: SectLite[]; current?: string }) {
  const router = useRouter();
  const path = usePathname();
  return (
    <label className="inline sect-switch">
      <span className="muted small">Sect</span>
      <select
        value={current ?? ""}
        onChange={(e) => {
          const slug = e.target.value;
          if (!slug) return;
          // inside a sect: stay on the same kind of page (character and history pages don't carry over).
          // elsewhere (My characters, Admin): just switch which sect the tabs point at
          if (!path.startsWith("/s/")) {
            document.cookie = `${LAST_SECT_COOKIE}=${encodeURIComponent(slug)}; path=/; max-age=31536000; samesite=lax`;
            router.refresh();
          } else router.push(path.endsWith("/sects") ? `/s/${slug}/sects` : `/s/${slug}`);
        }}
      >
        {!current && <option value="">choose…</option>}
        {sects.map((s) => (
          <option key={s.id} value={s.slug}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}
