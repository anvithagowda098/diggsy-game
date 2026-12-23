// The Daily Dig: five questions, half internet culture and half the wider, stranger world.
// They come from the content engine (scripts/engine). If it can't fill a day, the week's memes
// and trends top it up, then odd facts, never school general knowledge.
import type { Dig, FeedId, Format, Genre, Hole, Post, Quiz, Round } from "../src/types.ts";
import { okay } from "../src/filters.ts";
import type { FeedData } from "./feed.mts";
import type { Questions } from "./quiz.mts";
import { addDays, rng, shuffle, wikiLink, type Rand } from "./lib.mts";
import { mayAsk, notice, recall, sameSubject, subjectOfQuiz, type Memory } from "./engine/memory.mts";

/** The Dig goes live at 8 pm IST, which is 14:30 UTC. */
export const dropOf = (date: string) => `${date}T14:30:00Z`;

/**
 * The days that need a Dig now: the one that should be live already, and every one going live in
 * the next 36 hours. GitHub starts the daily job hours late, so each Dig has to be waiting.
 */
export function daysToBuild(now: Date, have: string[]): string[] {
  const day = now.toISOString().slice(0, 10);
  const newest = [...have].sort().pop() || "";
  return [-1, 0, 1, 2].map((k) => addDays(day, k)).filter((d) => {
    const until = Date.parse(dropOf(d)) - now.getTime();
    return d > newest && until > -86400e3 && until <= 36 * 3600e3;
  });
}

const BACKUP: Genre[] = ["life", "brain", "words", "tech", "games", "history"];
const BACKUP_FORMATS = new Set<Format>(["link", "origin", "phobia", "spot", "myth"]);

/** Where the closing rabbit hole comes from: strange art, rituals and internet lore, not history lessons. */
const HOLES: FeedId[] = ["nicheart", "rituals", "lore"];
const SOLD = /\b(brand|sold (by|in|at)|restaurant chain|fast food|franchise|launched by|owned by|manufactured by|alcohol\w*|drink(ing)?|vodka)\b/i;
function findHole(r: Rand, date: string, culture: Map<FeedId, Post[]>, memory: Memory, asked: Quiz[]): Hole | null {
  const today = asked.map((q) => ({ subject: subjectOfQuiz(q), urls: [q.link] }));
  for (const id of shuffle(r, HOLES))
    for (const p of shuffle(r, culture.get(id) || [])) {
      const link = p.links[0]?.u;
      if (!p.img || !link || p.text.length < 110 || !okay(`${p.title} ${p.text}`) || SOLD.test(p.text)) continue;
      const s = { subject: p.title, urls: [link] };
      if (today.some((x) => sameSubject(x, s)) || recall(memory, s)?.used?.length) continue;
      (notice(memory, s, date, 1).used ??= []).push({ on: date, asked: "rabbit hole" });
      return { title: p.title, extract: p.text, link, img: p.img };
    }
  return null;
}

export function buildDig(date: string, n: number, data: FeedData, qs: Questions, dataDate: string, chosen: Quiz[], memory: Memory, culture: Map<FeedId, Post[]> = new Map()): Dig {
  const r = rng(`diggsy:${date}`);
  const picked: Quiz[] = [...chosen];
  const formats = new Set(picked.map((q) => q.f));
  // One subject, one question: not twice in a day, and not again on another day.
  const free = (q: Quiz) => {
    const s = { subject: subjectOfQuiz(q), urls: [q.link] };
    const k = recall(memory, s);
    return !k?.used?.length || mayAsk(k, date, 1).ok;
  };
  const take = (q: Quiz) => {
    const s = { subject: subjectOfQuiz(q), urls: [q.link] };
    const k = recall(memory, s) || notice(memory, s, date, 1);
    (k.used ??= []).push({ on: date, asked: q.clue ? `${q.prompt} ${q.clue}` : q.prompt });
    formats.add(q.f);
    picked.push(q);
  };
  const online = () => picked.filter((q) => q.g === "trending").length;
  // This week's memes and trends, for whatever the internet half is missing.
  for (const q of shuffle(r, qs.sets.get("trending") || [])) {
    if (picked.length >= 5 || online() >= 3) break;
    if (!formats.has(q.f) && free(q)) take(q);
  }
  for (const g of shuffle(r, BACKUP)) {
    if (picked.length >= 5) break;
    const q = shuffle(r, qs.sets.get(g) || []).find((x) => BACKUP_FORMATS.has(x.f) && !formats.has(x.f) && free(x));
    if (q) take(q);
  }
  // A very thin day: drop the "different format each time" rule rather than the Dig.
  for (const g of ["trending", ...BACKUP] as Genre[])
    for (const q of shuffle(r, qs.sets.get(g) || [])) {
      if (picked.length >= 5) break;
      if ((g === "trending" || BACKUP_FORMATS.has(q.f)) && free(q)) take(q);
    }
  if (picked.length < 5) throw new Error(`Only ${picked.length} questions could be found`);
  const rounds: Round[] = shuffle(r, picked.slice(0, 5)).map((q) => ({ kind: "quiz", q }));

  // A Did-you-know fact with a picture only if none of those will do.
  const facts = shuffle(r, data.facts);
  const f = facts.find((x) => x.img) || facts[0];
  const found = findHole(r, date, culture, memory, picked);
  const hole: Hole = found
    ? found
    : f
    ? { title: f.title, extract: `${f.hook} ${f.extract}`, link: f.link, img: f.img }
    : { title: "Wikipedia:Unusual articles", extract: "The strangest corners of Wikipedia, collected by its editors.", link: wikiLink("Wikipedia:Unusual articles") };
  return { n, date, drop: dropOf(date), dataDate, rounds, hole, builtAt: new Date().toISOString() };
}
