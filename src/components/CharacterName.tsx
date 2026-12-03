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
};

export function nameCss(c: NameStyle, scale = 1, maxPx?: number): CSSProperties {
  let size = c.nameSize * scale;
  if (maxPx) size = Math.min(size, maxPx);
  const font = c.nameFont
    ? SYSTEM_FONTS.includes(c.nameFont)
      ? `"${c.nameFont}", serif`
      : `"${c.nameFont}", Georgia, serif`
    : undefined;
  return {
    fontFamily: font,
    fontSize: `${Math.max(11, Math.round(size))}px`,
    fontWeight: c.nameBold ? 700 : 400,
    fontStyle: c.nameItalic ? "italic" : "normal",
    color: c.nameColor ?? undefined,
    background: c.nameBg ?? undefined,
  };
}

export function CharacterName({ c, scale = 1, maxPx }: { c: NameStyle; scale?: number; maxPx?: number }) {
  const tag = c.status === "DEAD" ? " †" : c.status === "RETIRED" ? " (retired)" : "";
  return (
    <span className="cname" style={nameCss(c, scale, maxPx)} title={c.name + tag}>
      {c.name}
      {tag && <span style={{ fontSize: ".7em", opacity: 0.7 }}>{tag}</span>}
    </span>
  );
}
