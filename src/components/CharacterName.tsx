import type { CSSProperties } from "react";
import { SYSTEM_FONTS } from "@/lib/fonts";

export type NameStyle = {
  name: string;
  nameFont: string | null;
  nameSize: number;
  nameBold: boolean;
  nameItalic: boolean;
  nameColor: string | null;
  nameBg: string | null;
  status?: string;
  /** KINDRED, GHOUL or MORTAL; ghouls and mortals get a small marker */
  kind?: string;
};

const KIND_TAG: Record<string, string> = { GHOUL: "ghoul", MORTAL: "mortal" };

/** The font size a name is shown at, in px. */
export function namePx(c: NameStyle, scale = 1, maxPx?: number): number {
  const size = maxPx ? Math.min(c.nameSize * scale, maxPx) : c.nameSize * scale;
  return Math.max(11, Math.round(size));
}

export function nameCss(c: NameStyle, scale = 1, maxPx?: number): CSSProperties {
  const font = c.nameFont
    ? SYSTEM_FONTS.includes(c.nameFont)
      ? `"${c.nameFont}", var(--script-fallback), serif`
      : `"${c.nameFont}", Georgia, var(--script-fallback), serif`
    : undefined;
  return {
    fontFamily: font,
    fontSize: `${namePx(c, scale, maxPx)}px`,
    fontWeight: c.nameBold ? 700 : 400,
    fontStyle: c.nameItalic ? "italic" : "normal",
    color: c.nameColor ?? undefined,
    background: c.nameBg ?? undefined,
  };
}

export function CharacterName({ c, scale = 1, maxPx }: { c: NameStyle; scale?: number; maxPx?: number }) {
  const tag = c.status === "DEAD" ? " †" : c.status === "RETIRED" ? " (retired)" : "";
  const kind = c.kind ? KIND_TAG[c.kind] : undefined;
  return (
    <span
      className="cname"
      style={nameCss(c, scale, maxPx)}
      data-size={namePx(c, scale, maxPx)}
      data-name={c.name}
      title={c.name + (kind ? ` (${kind})` : "") + tag}
    >
      {c.name}
      {kind && <span className="kind-tag">{kind}</span>}
      {tag && <span style={{ fontSize: ".7em", opacity: 0.7 }}>{tag}</span>}
    </span>
  );
}
