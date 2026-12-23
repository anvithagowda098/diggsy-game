// What Diggsy has already talked about, and everything it has noticed.
// data/engine/memory.json is saved with each build. It remembers subjects, not wordings: the
// same trend under a new headline is still the same trend.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { Dig, Quiz } from "../../src/types.ts";
import { wordsOf } from "./find.mts";

const FILE = new URL("../../data/engine/memory.json", import.meta.url);

export type Use = { on: string; asked: string };
export type Seen = {
  subject: string;
  first: string; // the day it was first noticed
  last: string; // the last day something was said about it
  heat: [day: string, places: number][]; // how many places talked about it, day by day
  urls: string[];
  used?: Use[]; // questions already asked about it
};
export type Memory = { seen: Seen[] };

const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400e3);

export async function loadMemory(): Promise<Memory> {
  const raw = await readFile(FILE, "utf8").catch(() => null);
  return raw ? (JSON.parse(raw) as Memory) : { seen: [] };
}

/** Things never asked about fade after three weeks of silence; things asked about stay for good. */
export async function saveMemory(m: Memory, today: string) {
  const seen = m.seen.filter((s) => s.used?.length || days(s.last, today) <= 21).map((s) => ({ ...s, heat: s.heat.slice(-21), urls: s.urls.slice(-8) }));
  await mkdir(new URL("./", FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify({ seen }, null, 1));
}

// Tracking tags go, but "?p=123" and "?v=abc" stay: on some sites that's the only difference between two pages.
const TRACKING = /^(utm.*|fbclid|gclid|igshid|mc_[ce]id|ref|ref_src|source|src|cmpid|share|si|feature)$/i;
const cleanUrl = (u: string) => {
  const [path, query = ""] = u.replace(/#.*$/, "").split(/\?(.*)/s);
  const kept = query.split("&").filter((p) => p && !TRACKING.test(p.split("=")[0])).sort().join("&");
  return path.replace(/^https?:\/\/(www\.|en\.)?/, "").replace(/\/$/, "").toLowerCase() + (kept ? `?${kept}` : "");
};

/** The same thing: a shared link, the same name, or names that mostly overlap. */
export function sameSubject(a: { subject: string; urls: string[] }, b: { subject: string; urls: string[] }): boolean {
  const links = new Set(a.urls.map(cleanUrl));
  if (b.urls.some((u) => links.has(cleanUrl(u)))) return true;
  const x = new Set(wordsOf(a.subject));
  const y = new Set(wordsOf(b.subject));
  if (!x.size || !y.size) return a.subject.trim().toLowerCase() === b.subject.trim().toLowerCase();
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.min(x.size, y.size) >= 0.99 ? both >= 2 || (x.size === 1 && y.size === 1) : both / (x.size + y.size - both) >= 0.6;
}

export const sameAsAny = (b: { subject: string; urls: string[] }, j: { subject: string; finds: { url: string }[] }) => sameSubject(b, { subject: j.subject, urls: j.finds.map((f) => f.url) });
export const recall = (m: Memory, s: { subject: string; urls: string[] }) => m.seen.find((x) => sameSubject(x, s));

/** Notice a subject today: when it was first seen, and whether more places talk about it than before. */
export function notice(m: Memory, s: { subject: string; urls: string[] }, today: string, places: number): Seen {
  let k = recall(m, s);
  if (!k) m.seen.push((k = { subject: s.subject, first: today, last: today, heat: [], urls: [] }));
  k.last = today;
  k.urls = [...new Set([...k.urls, ...s.urls])];
  const at = k.heat.find((h) => h[0] === today);
  if (at) at[1] = Math.max(at[1], places);
  else k.heat.push([today, places]);
  return k;
}

/** rising, steady or fading, from how many places talk about it now against the days before. */
export function direction(k: Seen, today: string): "new" | "rising" | "steady" | "fading" {
  if (days(k.first, today) <= 2) return "new";
  const mean = (from: number, to: number) => {
    const hs = k.heat.filter(([d]) => days(d, today) >= from && days(d, today) <= to);
    return hs.length ? hs.reduce((a, [, n]) => a + n, 0) / hs.length : 0;
  };
  const now = mean(0, 2);
  const before = mean(3, 14);
  return now > before * 1.3 ? "rising" : now < before * 0.6 ? "fading" : "steady";
}

/**
 * May this be asked about? New subjects: yes. Used ones: not for half a year, unless it has been
 * 45 days and it's clearly picking up again in several places, and then only from a new angle.
 */
export function mayAsk(k: Seen | undefined, today: string, places: number): { ok: boolean; before: string[] } {
  if (!k?.used?.length) return { ok: true, before: [] };
  const before = k.used.map((u) => u.asked);
  const gap = days(k.used[k.used.length - 1].on, today);
  return { ok: gap >= 180 || (gap >= 45 && places >= 3 && direction(k, today) === "rising"), before };
}

/** What an old question was about: the name in its prompt, or its page. */
export function subjectOfQuiz(q: Quiz): string {
  if (q.about) return q.about;
  const named = q.prompt.match(/“([^”]+)”/)?.[1];
  if (named) return named;
  const page = q.link.match(/wikipedia\.org\/wiki\/(.+)$/)?.[1];
  return page ? decodeURIComponent(page).replace(/_/g, " ").replace(/\s*\([^)]*\)$/, "") : q.clue || q.opts[q.answer]?.t || q.prompt;
}

/** Every Daily so far counts as asked, so a fresh memory still knows them. */
export function learnDigs(m: Memory, digs: Dig[]) {
  const learn = (s: { subject: string; urls: string[] }, on: string, asked: string) => {
    const k = recall(m, s) || notice(m, s, on, 1);
    k.used ??= [];
    if (!k.used.some((u) => u.on === on)) k.used.push({ on, asked });
    k.used.sort((a, b) => a.on.localeCompare(b.on));
  };
  for (const d of digs) {
    for (const r of d.rounds) if (r.kind === "quiz") learn({ subject: subjectOfQuiz(r.q), urls: [r.q.link] }, d.date, r.q.prompt);
    if (d.hole?.link) learn({ subject: d.hole.title, urls: [d.hole.link] }, d.date, "rabbit hole");
  }
}
