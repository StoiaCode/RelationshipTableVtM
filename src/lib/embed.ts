import { createHash } from "node:crypto";
import type { Metadata } from "next";
import { db } from "./db";
import { censor, type CensoredWord } from "./censor";
import { plainName } from "./lookalikes";
import { currentDayKey, currentMonthKey } from "./months";

/**
 * What link previews (Discord, Slack, …) show. PUBLIC: these are fetched without a login, so anyone can read
 * them. They only read, and never depend on anything in the address but the sect.
 */
export const TITLE = "Kindred of Philadelphia";
export const DESCRIPTION = "Who thinks what of whom among the Kindred of Philadelphia, month by month.";

export const IMAGE_SIZE = { width: 1200, height: 630 };

/** `alt` says in words what the image shows. */
export function previewTags(title: string, description: string, image: string, alt: string): Pick<Metadata, "openGraph" | "twitter"> {
  const images = [{ url: image, ...IMAGE_SIZE, alt }];
  return {
    openGraph: { type: "website", siteName: TITLE, title, description, url: "/", locale: "en_US", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
/** Goes into the image's address: Discord keeps an image per address, so a new picture needs a new one. */
const versionOf = (x: unknown) => hash(JSON.stringify(x)).slice(0, 12);

/** `more`: how many others have as many votes as the last of `top`, and were only left out for lack of space. */
export type HomeEmbed = { question: string | null; top: { name: string; votes: number }[]; more: number; version: string };

export const votesText = (n: number) => (n === 1 ? "1 vote" : `${n} votes`);
/** "and 4 more with 3 votes", or null if nobody was left out on a tie. */
export const tieText = ({ top, more }: HomeEmbed) => (more ? `and ${more} more with ${votesText(top[top.length - 1].votes)}` : null);

/** This month's question and its first three answers, over all sects and without saying which. */
export async function homeEmbed(): Promise<HomeEmbed> {
  const monthKey = currentMonthKey();
  const question = (await db.month.findUnique({ where: { key: monthKey }, select: { questionText: true } }))?.questionText ?? null;
  const rows = question ? await db.questionAnswer.groupBy({ by: ["characterId"], where: { monthKey }, _count: true }) : [];
  const chars = await db.character.findMany({ where: { id: { in: rows.map((r) => r.characterId) } }, select: { id: true, name: true } });
  const nameOf = new Map(chars.map((c) => [c.id, plainName(c.name) ?? c.name]));
  const ranked = rows
    .map((r) => ({ name: nameOf.get(r.characterId) ?? "", votes: r._count }))
    .filter((r) => r.name)
    .sort((a, b) => b.votes - a.votes || a.name.localeCompare(b.name));
  const top = ranked.slice(0, 3);
  const more = ranked.slice(3).filter((r) => r.votes === top[2].votes).length;
  return { question, top, more, version: versionOf([question, top, more]) };
}

/** The home image in words. */
export function homeAlt(e: HomeEmbed): string {
  const { question, top } = e;
  if (!question) return `${TITLE}. ${DESCRIPTION}`;
  const places = top.map((t, i) => `${i + 1}. ${t.name}, ${votesText(t.votes)}`);
  const tie = tieText(e);
  if (tie) places.push(tie);
  return `${TITLE}, question of the month: “${question}” ${places.length ? `Top answers: ${places.join("; ")}.` : "Nobody has voted yet."}`;
}

export type SectEmbed = { slug: string; name: string; accent: string; words: CensoredWord[]; version: string };

const MIN_LENGTH = 12; // "text" or "ok" isn't worth quoting
const MAX_WORDS = 45;

/**
 * Today's opinion from a sect's own table, without writer or target and with names blacked out. Null if the
 * sect hasn't turned this on or has nothing to quote. Never a cross-sect opinion: those are private.
 */
export async function sectEmbed(slug: string): Promise<SectEmbed | null> {
  const sect = await db.faction.findUnique({ where: { slug }, select: { id: true, slug: true, name: true, accent: true, embedOpinion: true } });
  if (!sect?.embedOpinion) return null;
  // on the first of a month the new table may not exist yet: then the last one
  const month = await db.month.findFirst({ where: { key: { lte: currentMonthKey() } }, orderBy: { key: "desc" }, select: { key: true } });
  if (!month) return null;
  const entries = (
    await db.entry.findMany({ where: { sectId: sect.id, monthKey: month.key, text: { not: "" } }, select: { id: true, fromId: true, toId: true, text: true } })
  ).filter((e) => e.fromId !== e.toId && e.text.trim().length >= MIN_LENGTH);
  if (!entries.length) return null;
  // the lowest hash of day and entry: stays the same all day, also while others are written or deleted
  const day = currentDayKey();
  const pick = entries.map((e) => ({ e, h: hash(`${day}|${e.id}`) })).reduce((a, b) => (b.h < a.h ? b : a)).e;
  const names = await db.character.findMany({ select: { name: true } });
  const all = censor(pick.text, names.map((c) => c.name));
  const words = all.length > MAX_WORDS ? [...all.slice(0, MAX_WORDS), ["…"]] : all;
  const { name, accent } = sect;
  return { slug: sect.slug, name, accent, words, version: versionOf([day, name, accent, words]) };
}

/** A sect's image in words. Blacked-out words stay hidden here too. */
export function sectAlt({ name, words }: SectEmbed): string {
  return `${name}, overheard today: “${words.map((w) => w.map((p) => p ?? "[redacted]").join("")).join(" ")}”`;
}
