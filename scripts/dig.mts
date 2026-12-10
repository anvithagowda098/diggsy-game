// The Daily Dig: five questions about this week on the internet, drawn by the date's seed.
import type { Dig, Genre, Hole, Quiz, Round } from "../src/types.ts";
import type { FeedData } from "./feed.mts";
import type { Questions } from "./quiz.mts";
import { rng, shuffle, wikiLink } from "./lib.mts";

// When trends run thin, the rest comes from these.
const DIG_GENRES: Genre[] = ["space", "physics", "life", "brain", "maths", "games", "words", "history", "maps"];

const duo = (f: string) => f === "bigger" || f === "first";
/** What a question is about, so the five are about five different things. */
const subject = (q: Quiz) => (q.pic || q.clue || q.prompt).toLowerCase();

/**
 * Five questions about this week on the internet (memes, slang, who everyone looked up,
 * why things trended), each in a different format and about a different thing, in a random
 * order. If there aren't five, the rest come from other genres, one each.
 */
export function buildDig(date: string, n: number, data: FeedData, qs: Questions, dataDate: string): Dig {
  const r = rng(`diggsy:${date}`);
  const rounds: Round[] = [];
  const formats = new Set<string>();
  const about = new Set<string>();
  const take = (q: Quiz) => {
    rounds.push({ kind: "quiz", q });
    formats.add(q.f);
    about.add(subject(q));
  };
  // Trending: a different format each time.
  const trend = shuffle(r, qs.sets.get("trending") || []);
  for (const f of shuffle(r, [...new Set(trend.map((q) => q.f))])) {
    if (rounds.length >= 5) break;
    const q = trend.find((x) => x.f === f && !about.has(subject(x)));
    if (q) take(q);
  }
  // Fewer than five formats this week: a second question in one of them.
  for (const q of trend) {
    if (rounds.length >= 5) break;
    if (!about.has(subject(q)) && !rounds.some((x) => x.kind === "quiz" && x.q === q)) take(q);
  }
  // Still short: one question from each of a few other genres.
  let duos = 0;
  for (const g of shuffle(r, DIG_GENRES).filter((g) => (qs.sets.get(g) || []).length)) {
    if (rounds.length >= 5) break;
    const list = shuffle(r, qs.sets.get(g) || []);
    const q = list.find((x) => !formats.has(x.f) && !(duo(x.f) && duos >= 1)) || list[0];
    if (!q) continue;
    if (duo(q.f)) duos += 1;
    take(q);
  }
  const order = shuffle(r, rounds);
  rounds.splice(0, rounds.length, ...order);
  if (rounds.length < 5) throw new Error(`Only ${rounds.length} rounds could be built`);

  // The rabbit hole: a Did-you-know fact with a picture, if there is one.
  const facts = shuffle(r, data.facts);
  const f = facts.find((x) => x.img) || facts[0];
  const hole: Hole = f
    ? { title: f.title, extract: `${f.hook} ${f.extract}`, link: f.link, img: f.img }
    : { title: "Wikipedia:Unusual articles", extract: "The strangest corners of Wikipedia, collected by its editors.", link: wikiLink("Wikipedia:Unusual articles") };
  return { n, date, dataDate, rounds, hole, builtAt: new Date().toISOString() };
}
