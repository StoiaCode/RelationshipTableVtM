import { ImageResponse } from "next/og";
import { DEFAULT_RELATION_TYPES } from "@/lib/defaults";

// The link preview image (Discord, Slack, …). Public on purpose: it contains no character data.
export const alt = "The Ivory Tower of Philadelphia: who thinks what of whom";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const revalidate = 86400;

/** Cinzel (the site's heading font) as TTF; the preview falls back to the default font if Google Fonts is unreachable. */
async function cinzel(text: string): Promise<ArrayBuffer | null> {
  try {
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=Cinzel:wght@700&text=${encodeURIComponent(text)}`, {
        headers: { "User-Agent": "Mozilla/4.0" }, // an old user agent gets TTF instead of WOFF2
      })
    ).text();
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

// A small grid in the relationship colours, like a corner of the table.
const COLOURS = DEFAULT_RELATION_TYPES.map((t) => t.color);
const MOSAIC = Array.from({ length: 6 }, (_, r) =>
  Array.from({ length: 6 }, (_, c) => (r === c ? "#2a222c" : COLOURS[(r * 7 + c * 5 + r * c) % COLOURS.length])),
);

export default async function OgImage() {
  const lines = ["The Ivory Tower", "of Philadelphia", "Who thinks what of whom"];
  const font = await cinzel(lines.join(""));
  const heading = font ? "Cinzel" : undefined;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 80px",
          background: "linear-gradient(135deg, #0e0c0f 0%, #1d1420 60%, #2b0f17 100%)",
          color: "#ece6ea",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", maxWidth: 640 }}>
          <div style={{ fontFamily: heading, fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}>{lines[0]}</div>
          <div style={{ fontFamily: heading, fontSize: 56, fontWeight: 700, color: "#d14a62", marginTop: 8 }}>{lines[1]}</div>
          <div style={{ width: 120, height: 4, background: "#a3243b", margin: "36px 0 28px" }} />
          <div style={{ fontFamily: heading, fontSize: 34, color: "#a3949f" }}>{lines[2]}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, transform: "rotate(-6deg)" }}>
          {MOSAIC.map((row, r) => (
            <div key={r} style={{ display: "flex", gap: 8 }}>
              {row.map((c, i) => (
                <div key={i} style={{ width: 56, height: 56, borderRadius: 8, background: c, opacity: r === i ? 0.6 : 0.92 }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size, fonts: font ? [{ name: "Cinzel", data: font, weight: 700, style: "normal" }] : undefined },
  );
}
