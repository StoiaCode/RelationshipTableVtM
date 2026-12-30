import { ImageResponse } from "next/og";
import { mixHex } from "./colors";
import { DEFAULT_RELATION_TYPES } from "./defaults";
import { IMAGE_SIZE, tieText, votesText, type HomeEmbed, type SectEmbed } from "./embed";

type Font = { name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" };

/** A Google font as TTF, with only the letters of `text`; null (the default font is used) if Google can't be reached. */
async function googleFont(name: string, weight: 400 | 700, text: string): Promise<Font | null> {
  try {
    const letters = encodeURIComponent([...new Set(text)].join(""));
    const signal = AbortSignal.timeout(3000); // Discord doesn't wait long for an image
    const css = await (
      await fetch(`https://fonts.googleapis.com/css2?family=${name.replace(/ /g, "+")}:wght@${weight}&text=${letters}`, {
        headers: { "User-Agent": "Mozilla/4.0" }, // an old user agent gets TTF instead of WOFF2
        signal,
      })
    ).text();
    const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
    return url ? { name, weight, style: "normal", data: await (await fetch(url, { signal })).arrayBuffer() } : null;
  } catch {
    return null;
  }
}

// the last image of each preview: the address is public, so asking for it again must not draw it again
const drawn = new Map<string, { version: string; png: Promise<ArrayBuffer> }>();

async function respond(key: string, version: string, draw: () => Promise<ImageResponse>): Promise<Response> {
  let last = drawn.get(key);
  if (last?.version !== version) {
    last = { version, png: draw().then((r) => r.arrayBuffer()) };
    drawn.set(key, last);
    last.png.catch(() => drawn.delete(key));
  }
  return new Response(await last.png, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" } });
}

const image = (body: React.ReactElement, fonts: (Font | null)[]) => {
  const loaded = fonts.filter((f) => f !== null);
  return new ImageResponse(body, { ...IMAGE_SIZE, fonts: loaded.length ? loaded : undefined });
};

const frame = {
  width: "100%",
  height: "100%",
  display: "flex",
  padding: "56px 80px",
  background: "linear-gradient(135deg, #0e0c0f 0%, #1d1420 60%, #2b0f17 100%)",
  color: "#ece6ea",
} as const;
const MUTED = "#a3949f";
const oneLine = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } as const;

/** The question of the month with its first three answers, or the plain site image in a month without one. */
export function homeImage(e: HomeEmbed): Promise<Response> {
  return respond("/", e.version, async () => {
    if (!e.question) return siteImage();
    const site = "Kindred of Philadelphia";
    const label = "Question of the month";
    const tie = tieText(e);
    const cinzel = await googleFont("Cinzel", 700, [site, label, e.question, ...e.top.map((t) => t.name), tie ?? "", "votes0123456789…"].join(""));
    const heading = cinzel?.name;
    return image(
      <div style={{ ...frame, flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: heading, fontSize: 28 }}>
          <div style={{ color: "#d14a62" }}>{label}</div>
          <div style={{ color: MUTED }}>{site}</div>
        </div>
        <div style={{ display: "flex", fontFamily: heading, fontSize: e.question.length > 90 ? 42 : e.question.length > 45 ? 52 : 64, lineHeight: 1.15 }}>
          {e.question}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {e.top.length === 0 && <div style={{ fontSize: 34, color: MUTED }}>Nobody has voted yet.</div>}
          {e.top.map((t, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", fontSize: 38, borderTop: "2px solid #3a2f3c", paddingTop: 12 }}>
              <div style={{ width: 60, fontFamily: heading, color: "#d14a62" }}>{String(i + 1)}</div>
              <div style={{ display: "block", flex: 1, fontFamily: heading, ...oneLine }}>{t.name}</div>
              <div style={{ marginLeft: 30, fontSize: 30, color: MUTED }}>{votesText(t.votes)}</div>
            </div>
          ))}
          {tie && <div style={{ paddingLeft: 60, fontSize: 28, color: MUTED }}>{tie}</div>}
        </div>
      </div>,
      [cinzel],
    );
  });
}

/** Today's opinion from a sect's table, the censored words as black bars. */
export function sectImage(e: SectEmbed): Promise<Response> {
  return respond(e.slug, e.version, async () => {
    const label = "Overheard today";
    const text = e.words.flat().filter((p) => p !== null).join("");
    const [cinzel, garamond] = await Promise.all([googleFont("Cinzel", 700, e.name + label), googleFont("EB Garamond", 400, text + "“”")]);
    const accent = mixHex(e.accent, "#ffffff", 0.25);
    const length = e.words.reduce((n, w) => n + 1 + w.reduce((m, p) => m + (p?.length ?? 6), 0), 0);
    const fontSize = length > 220 ? 40 : length > 120 ? 48 : length > 60 ? 60 : 72;
    return image(
      <div style={{ ...frame, flexDirection: "column", justifyContent: "space-between" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: cinzel?.name, fontSize: 30 }}>
          <div style={{ color: accent }}>{e.name}</div>
          <div style={{ color: MUTED }}>{label}</div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", maxHeight: 420, overflow: "hidden", fontFamily: garamond?.name, fontSize, lineHeight: 1.25 }}>
          {e.words.map((word, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", marginRight: fontSize * 0.26, maxWidth: "100%" }}>
              {i === 0 && <div style={{ color: accent }}>“</div>}
              {word.map((p, j) =>
                p === null ? (
                  <div key={j} style={{ width: fontSize * 2.4, height: fontSize * 0.8, background: "#000000", border: "1px solid #4a3d4c", borderRadius: 4 }} />
                ) : (
                  <div key={j}>{p}</div>
                ),
              )}
              {i === e.words.length - 1 && <div style={{ color: accent }}>”</div>}
            </div>
          ))}
        </div>
        <div style={{ width: 120, height: 5, background: e.accent }} />
      </div>,
      [cinzel, garamond],
    );
  });
}

// A small grid in the relationship colours, like a corner of the table.
const COLOURS = DEFAULT_RELATION_TYPES.map((t) => t.color);
const MOSAIC = Array.from({ length: 6 }, (_, r) =>
  Array.from({ length: 6 }, (_, c) => (r === c ? "#2a222c" : COLOURS[(r * 7 + c * 5 + r * c) % COLOURS.length])),
);

async function siteImage() {
  const lines = ["Kindred", "of Philadelphia", "Who thinks what of whom"];
  const cinzel = await googleFont("Cinzel", 700, lines.join(""));
  const heading = cinzel?.name;
  return image(
    <div style={{ ...frame, padding: "0 80px", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", flexDirection: "column", maxWidth: 640 }}>
        <div style={{ fontFamily: heading, fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}>{lines[0]}</div>
        <div style={{ fontFamily: heading, fontSize: 56, fontWeight: 700, color: "#d14a62", marginTop: 8 }}>{lines[1]}</div>
        <div style={{ width: 120, height: 4, background: "#a3243b", margin: "36px 0 28px" }} />
        <div style={{ fontFamily: heading, fontSize: 34, color: MUTED }}>{lines[2]}</div>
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
    </div>,
    [cinzel],
  );
}
