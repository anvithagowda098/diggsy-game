// Layer 3, editorial selection, and the reserve it draws from.
// data/engine/bank.json holds every question that hasn't been in a Daily yet, about two weeks of
// them, so a few days when nothing new gets written still have good Digs. New ones arrive as files
// in data/engine/new/: whoever writes them only ever adds a file, so it can't clash with the daily
// build, which takes them in and marks the used ones.

import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { okay } from "../../src/filters.ts";
import type { Dig, Quiz } from "../../src/types.ts";
import type { Rand } from "../lib.mts";
import { mayAsk, notice, recall, sameSubject, type Memory } from "./memory.mts";
import { AREAS, type Area, type Half, type Stage } from "./judge.mts";
import { SHAPES, TAGS, type Banked } from "./write.mts";

const FILE = new URL("../../data/engine/bank.json", import.meta.url);
/** Where new questions wait to be taken in. */
export const INBOX = new URL("../../data/engine/new/", import.meta.url);
/** What a full reserve holds: sixteen days, half internet culture and half the wider world. */
export const RESERVE = 80;
/** New questions are written once this many are missing, and never more than BATCH at a time. */
const WORTH_IT = 14;
const BATCH = 36;
/** How many days a question stays true to its sticker. A trend goes stale; a strange village doesn't. */
const KEEPS: Record<Stage, number> = { breaking: 9, rising: 12, established: 120, niche: 240, evergreen: 400 };
/** What a question that is no longer news becomes, rather than being called new. */
const LATER = "Internet lore";

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);

export async function loadBank(): Promise<Banked[]> {
  const raw = await readFile(FILE, "utf8").catch(() => null);
  return raw ? (JSON.parse(raw) as Banked[]) : [];
}
export async function saveBank(bank: Banked[], today: string) {
  await mkdir(new URL("./", FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(bank.filter((b) => days(b.made, today) <= 400), null, 1));
}

const text = (s: unknown, min: number, max: number): s is string => typeof s === "string" && s.length >= min && s.length <= max;
const page = (s: unknown) => typeof s === "string" && /^https:\/\/[^\s"<>]+$/.test(s);
/** Is this a whole, harmless question? Nobody looks at them on the way in, so anything odd stays out. */
export function sound(b: Banked): boolean {
  const q = b?.q;
  return Boolean(
    q && text(b.subject, 2, 80) && ["online", "world"].includes(b.half) && b.stage in KEEPS && (AREAS as readonly string[]).includes(b.area) &&
      /^\d{4}-\d\d-\d\d$/.test(b.made) && b.score >= 0 && b.score <= 40 && !b.used && !b.for &&
      Array.isArray(b.hosts) && b.hosts.length >= 2 && Array.isArray(b.urls) && b.urls.length >= 2 && b.urls.every(page) &&
      q.f in SHAPES && q.g === (b.half === "online" ? "trending" : "world") && q.tag === TAGS[b.stage] &&
      text(q.prompt, 15, 190) && (q.f === "finish" ? text(q.clue, 20, 190) && q.clue.includes("___") : !q.clue) && text(q.why, 30, 330) &&
      Array.isArray(q.opts) && q.opts.length === 4 && q.opts.every((o) => text(o.t, 2, 95)) && new Set(q.opts.map((o) => o.t.toLowerCase())).size === 4 &&
      Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4 && page(q.link) && (q.img === undefined || page(q.img)) &&
      okay(`${q.prompt} ${q.clue || ""} ${q.opts.map((o) => o.t).join(" ")} ${q.why}`),
  );
}

const arrivals = async () => (await readdir(INBOX).catch(() => [])).filter((f) => f.endsWith(".json")).sort();
/** Everything waiting in the inbox. A file that can't be read is skipped, never a reason to stop. */
export async function waiting(): Promise<Banked[]> {
  const files = await Promise.all((await arrivals()).map(async (f) => JSON.parse(await readFile(new URL(f, INBOX), "utf8").catch(() => "[]")) as Banked[]).map((p) => p.catch(() => [])));
  return files.flatMap((x) => (Array.isArray(x) ? x : []));
}
/** Takes the new questions into the bank, leaving out broken ones and subjects it already has. */
export function takeIn(bank: Banked[], news: Banked[]): number {
  const before = bank.length;
  for (const b of news) if (sound(b) && !bank.some((x) => sameSubject(x, b))) bank.push(b);
  return bank.length - before;
}
export async function absorb(bank: Banked[]) {
  const news = await waiting();
  if (news.length) console.info(`Took in ${takeIn(bank, news)} of ${news.length} new questions`);
}
/** Once the bank is saved, the files it came from can go. */
export async function clearInbox() {
  for (const f of await arrivals()) await rm(new URL(f, INBOX));
}

export const fresh = (b: Banked, on: string) => days(b.made, on) <= KEEPS[b.stage];

/** What a Dig was made of, for the days after it. */
type Mix = { half: Half; area?: Area; host: string };
const mixOf = (q: Quiz, bank: Banked[]): Mix => {
  const b = bank.find((x) => x.q.prompt === q.prompt && x.q.link === q.link);
  return { half: b?.half ?? (q.g === "trending" ? "online" : "world"), area: b?.area, host: b?.hosts[0] ?? "" };
};

/**
 * How many of today's five are internet culture: 3 one day, 2 the next. Counted from the last
 * week of Digs rather than the calendar, so the balance comes back by itself after an odd day.
 */
export function onlineShare(recent: Dig[]): number {
  const qs = recent.filter((d) => d.drop).slice(-7).flatMap((d) => d.rounds.flatMap((r) => (r.kind === "quiz" ? [r.q] : [])));
  const online = qs.filter((q) => q.g === "trending").length;
  return online * 2 > qs.length ? 2 : 3;
}

/**
 * Five for a day: the 3/2 split, five different areas and shapes where possible, a mix of
 * well-known and niche, of new and timeless, nothing from the same site twice, nothing asked before.
 */
export function choose(bank: Banked[], memory: Memory, digs: Dig[], on: string, r: Rand): Banked[] {
  const want: Record<Half, number> = { online: onlineShare(digs), world: 0 };
  want.world = 5 - want.online;
  const lately = digs.slice(-3).flatMap((d) => d.rounds.flatMap((x) => (x.kind === "quiz" ? [mixOf(x.q, bank)] : [])));
  const out: Banked[] = [];
  const asked = (b: Banked) => {
    const k = recall(memory, { subject: b.subject, urls: b.urls });
    return k?.used?.length ? !mayAsk(k, on, b.hosts.length).ok : false;
  };
  const open = bank.filter((b) => !b.used && b.for !== "scroll" && fresh(b, on) && !asked(b));
  const value = (b: Banked) => {
    // Trends go first: in under two weeks they're no good for a Daily.
    let s = b.score + (b.stage === "breaking" || b.stage === "rising" ? 8 : 0);
    if (out.some((x) => x.area === b.area)) s -= 9;
    if (out.some((x) => x.q.f === b.q.f)) s -= 5;
    if (out.some((x) => x.hosts[0] === b.hosts[0])) s -= 8;
    if (out.filter((x) => x.stage === b.stage).length >= 2) s -= 4;
    s -= lately.filter((x) => x.area === b.area).length * 1.5;
    s -= lately.filter((x) => x.host && x.host === b.hosts[0]).length * 2;
    return s;
  };
  const jitter = new Map(open.map((b) => [b, r() * 4]));
  while (out.length < 5) {
    const left = open.filter((b) => !out.includes(b) && !out.some((x) => sameSubject(x, b)) && out.filter((x) => x.half === b.half).length < want[b.half]);
    if (!left.length) {
      // One half has run dry: a fourth good question from the other beats a filler.
      if (want.online === 4) break;
      want.online = want.world = 4;
      continue;
    }
    out.push(left.reduce((a, b) => (value(b) + jitter.get(b)! > value(a) + jitter.get(a)! ? b : a)));
  }
  return out;
}

/** Mark them asked, in the bank and in memory. */
export function spend(picked: Banked[], memory: Memory, on: string) {
  for (const b of picked) {
    b.used = on;
    const k = recall(memory, { subject: b.subject, urls: b.urls }) || notice(memory, { subject: b.subject, urls: b.urls }, on, b.hosts.length);
    (k.used ??= []).push({ on, asked: b.q.prompt === "Finish the sentence" ? b.q.clue || b.subject : b.q.prompt });
  }
}

/** Unused questions still good for a Daily, per half. */
export function stock(bank: Banked[], on: string): Record<Half, number> {
  const ready = bank.filter((b) => !b.used && b.for !== "scroll" && fresh(b, on));
  return { online: ready.filter((b) => b.half === "online").length, world: ready.filter((b) => b.half === "world").length };
}

/** How many to write now to fill the reserve, per half. None while only a few are missing: small batches cost nearly as much as big ones. */
export function wanted(have: Record<Half, number>): Record<Half, number> {
  const need = { online: Math.max(0, RESERVE / 2 - have.online), world: Math.max(0, RESERVE / 2 - have.world) };
  const all = need.online + need.world;
  if (all < WORTH_IT) return { online: 0, world: 0 };
  const share = Math.min(1, BATCH / all);
  return { online: Math.round(need.online * share), world: Math.round(need.world * share) };
}

/** A trend that was never asked while it was news goes to Scroll and Endless, as internet lore. */
export function release(bank: Banked[], on: string) {
  for (const b of bank) if (!b.used && !b.for && !fresh(b, on)) b.for = "scroll";
}

/** What Scroll and Endless may ask: released questions, and Dailies that are over. */
export function published(bank: Banked[], now: string): Quiz[] {
  return bank
    .filter((b) => (b.for === "scroll" ? days(b.made, now) <= 400 : b.used && days(b.used, now) >= 2))
    .map((b) => ({ ...b.q, ...(fresh(b, now) || b.half === "world" ? {} : { tag: LATER }) }));
}
