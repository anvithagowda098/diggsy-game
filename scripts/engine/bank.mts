// Layer 3, editorial selection, and the reserve it draws from.
// data/engine/bank.json holds every checked question that hasn't been in a Daily yet, so a day
// when the sources are quiet or the AI's share runs out still gets a good Dig.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { Dig, Quiz } from "../../src/types.ts";
import type { Rand } from "../lib.mts";
import { mayAsk, notice, recall, sameSubject, type Memory } from "./memory.mts";
import type { Area, Half, Stage } from "./judge.mts";
import type { Banked } from "./write.mts";

const FILE = new URL("../../data/engine/bank.json", import.meta.url);
/** Kept back for future Dailies; anything beyond goes to Scroll and Endless straight away. */
export const RESERVE = 24;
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
    const age = days(b.made, on);
    let s = b.score + (b.stage === "breaking" || b.stage === "rising" ? 6 - age * 0.5 : 0);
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

/** Beyond the reserve, the rest go to Scroll and Endless. Once there they never come back as a Daily. */
export function release(bank: Banked[], on: string) {
  for (const half of ["online", "world"] as const) {
    const ready = bank.filter((b) => !b.used && !b.for && b.half === half && fresh(b, on)).sort((a, b) => b.score - a.score);
    for (const b of ready.slice(RESERVE / 2)) b.for = "scroll";
  }
}

/** What Scroll and Endless may ask: released questions, and Dailies that are over. */
export function published(bank: Banked[], now: string): Quiz[] {
  return bank
    .filter((b) => (b.for === "scroll" ? days(b.made, now) <= 400 : b.used && days(b.used, now) >= 2))
    .map((b) => ({ ...b.q, ...(fresh(b, now) || b.half === "world" ? {} : { tag: LATER }) }));
}
