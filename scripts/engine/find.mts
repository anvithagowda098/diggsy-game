// Layer 1, discovery: read every source, then group what they say into subjects.
// A subject is the thing itself (a practice, a joke, a place), not one article about it:
// the same trend in three places is one subject seen in three places, which is also the
// best sign that it's real.

import { readFile } from "node:fs/promises";
import type { Feed, Pool, Post } from "../../src/types.ts";
import { LOCAL, SPORTY } from "../../src/filters.ts";
import { FILLER, GENERIC, SOMEONE, good } from "../culture.mts";
import { bluesky, clean, explain, googleTrends, parseFeed } from "../feed.mts";
import { attempt, get, shuffle, type Rand } from "../lib.mts";
import { grab, hostOf, pool } from "./net.mts";
import { LEMMY, SOURCES, YT_REGIONS, YT_SHAPES, type Side } from "./sources.mts";

export type Find = { title: string; text: string; url: string; host: string; source: string; side: Side; niche?: boolean; date?: string; img?: string };
export type Topic = {
  finds: Find[]; // best first
  hosts: string[]; // the different sites that talk about it
  side: Side;
  niche: boolean;
  newest?: string; // ISO date of the latest find
  signals: string[]; // where people are searching for it or talking about it right now
  words: Set<string>;
  score: number;
};

// ---------- words ----------

const STOP = new Set(
  "the a an and or but of to in on at by for from with without into over under about after before is are was were be been being it its this that these those there here what which who whom whose how why when where will would can could should has have had do does did not no nor so than then too very just you your yours we our ours they their them he him his she her hers i me my one two three new first last most more many much some any all each every other another such own same also says said say get gets got make makes made year years day days week month time people thing things way ways like really still even ever never now up out off down as if while during between because through against among around per via vs best top world inside story history guide everything things video watch photos series season episode".split(" "),
);
const stem = (w: string) => w.replace(/['’]s$/, "").replace(/(ies)$/, "y").replace(/([^s])s$/, "$1");
export const wordsOf = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .split(/[^\p{L}\p{N}'-]+/u)
    .map((w) => stem(w.replace(/^['-]+|['-]+$/g, "")))
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));

// ---------- reading the sources ----------

const PROMO = /\b(sponsored|partner content|presented by|paid (post|partnership)|affiliate|in partnership with|brand partner|now available|pre-?order|collab(oration)? with|launch(es|ed|ing)? (a |its |new |the )|limited[- ]edition|press release)\b/i;
// A release, a review or a ranking is news about a product, not something people do.
const PRODUCT = /\b(review(ed)?:?|trailer|teaser|box office|casting|cast as|renewed|cancell?ed|premieres?|recap|finale|spoilers?|ranked|the \d+ best|best .* of 20\d\d|patch notes|update \d|season \d+|episode \d+|tracklist|tour dates|earnings|ceo|funding|raises \$)\b/i;
const HOWTO = /^(how to|where to|when (is|does)|what time|\d+ (ways|things|tips|best|products|ideas|recipes))\b/i;
// A site talking about itself, or a post that's only a feeling.
const ABOUT_US = /^(listen|watch|video|podcast|photos?|links?|this is|our|service request|open thread|\[?solved)\b|\b(i tried|my favou?rite|our favou?rite|how do i|why do i|can i|should i)\b/i;
const RIP = /\b(rip\b|obituar\w*|dies at|dead at|passed away|in memoriam|funeral)/i;

const age = (iso?: string) => (iso ? (Date.now() - Date.parse(iso)) / 86400e3 : 0);
const usable = (title: string, text: string) => {
  const all = `${title} ${text}`;
  return title.length >= 6 && text.length >= 50 && good(all) && !LOCAL.test(all) && !FILLER.test(title) && !SOMEONE.test(title) && !SPORTY.test(title) && !PRODUCT.test(title) && !HOWTO.test(title) && !PROMO.test(title) && !RIP.test(all) && !GENERIC.test(title) && !ABOUT_US.test(title);
};
const fromPost = (p: Post, source: string, side: Side, niche = false): Find => ({ title: p.title, text: p.text, url: p.links[0].u, host: hostOf(p.links[0].u), source, side, niche, img: p.img });

async function feeds(): Promise<Find[]> {
  const down: string[] = [];
  const got = await pool(8, SOURCES, async (s) => {
    const xml = await grab(s.url);
    if (!xml) {
      down.push(s.name);
      return [];
    }
    return parseFeed(xml)
      .filter((e) => /^https?:\/\//.test(e.link) && age(e.date) <= (s.age ?? 30) && (!s.keep || s.keep.test(`${e.title} ${e.summary.slice(0, 200)}`)))
      .map((e): Find => ({ title: clean(e.title), text: explain(e.summary, 420), url: e.link.replace(/[?#].*$/, (q) => (/[?&]p=|[?&]v=/.test(q) ? q : "")), host: hostOf(e.link), source: s.name, side: s.side, niche: s.niche, date: e.date, img: e.img }))
      .filter((f) => usable(f.title, f.text))
      .slice(0, 40);
  });
  const all = got.flatMap((x) => x || []);
  console.info(`  sources: ${SOURCES.length - down.length} of ${SOURCES.length} answered, ${all.length} finds${down.length ? `; no answer from ${down.join(", ")}` : ""}`);
  return all;
}

/** After School packs a dozen Gen Z trends into each issue; the culture feed has already split them. */
async function kept(id: string, source: string, side: Side, max: number, r: Rand): Promise<Find[]> {
  const raw = await readFile(new URL(`../../public/feed/${id}.json`, import.meta.url), "utf8").catch(() => null);
  if (!raw) return [];
  return shuffle(r, (JSON.parse(raw) as Feed).posts)
    .filter((p) => usable(p.title.padEnd(6, " "), p.text))
    .slice(0, max)
    .map((p) => fromPost(p, source, side));
}

async function lemmy(): Promise<Find[]> {
  const got = await pool(2, LEMMY, async ([where, side]) => {
        const j = JSON.parse((await grab(`https://lemmy.world/api/v3/post/list?sort=TopMonth&limit=30&community_name=${where}`, 1)) || "{}");
    return ((j.posts || []) as any[]).flatMap((p): Find[] => {
      const title = clean(String(p.post?.name || "")).replace(/^\s*(TIL|YSK)\b[:,]?\s*(that\b|about\b)?\s*/i, "");
      const url = String(p.post?.url || p.post?.ap_id || "");
      const text = clean(String(p.post?.body || p.post?.embed_description || ""));
      if (!url || p.post?.nsfw || Number(p.counts?.score) < 60 || !usable(title, text.length >= 50 ? text : `${title} ${title}`)) return [];
      return [{ title, text: explain(text || title, 420), url, host: hostOf(url), source: `Lemmy ${where.split("@")[0]}`, side, niche: true, date: p.post?.published }];
    });
  });
  return got.flatMap((x) => x || []);
}

/**
 * YouTube, only with the optional key. It searches shapes of video ("a strange community you've
 * never heard of"), not subjects, newest week first, across several countries, so nobody's own
 * feed or one country's taste decides. A key reads public data only; it isn't tied to a viewer.
 */
async function youtubeFinds(r: Rand): Promise<Find[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) return [];
  const since = new Date(Date.now() - 14 * 86400e3).toISOString();
  // The free limit is 100 searches a day. This makes 12 a run, so at most 24 a day.
  const jobs = shuffle(r, YT_SHAPES).slice(0, 4).flatMap((q) => shuffle(r, YT_REGIONS).slice(0, 3).map((region) => ({ q, region })));
  const got = await pool(3, jobs, async ({ q, region }) => {
    const qs = new URLSearchParams({ part: "snippet", type: "video", maxResults: "20", order: "viewCount", publishedAfter: since, relevanceLanguage: "en", regionCode: region, safeSearch: "strict", q, key });
    const j = await get(`https://www.googleapis.com/youtube/v3/search?${qs}`).catch(() => null);
    return ((j?.items || []) as any[]).flatMap((v): Find[] => {
      const title = clean(String(v.snippet?.title || ""));
      const text = clean(String(v.snippet?.description || ""));
      if (!v.id?.videoId || !usable(title, text)) return [];
      return [{ title, text, url: `https://www.youtube.com/watch?v=${v.id.videoId}`, host: "youtube.com", source: `YouTube ${String(v.snippet?.channelTitle || "")}`.trim(), side: "both", date: v.snippet?.publishedAt, img: v.snippet?.thumbnails?.high?.url }];
    });
  });
  return got.flatMap((x) => x || []);
}

async function oddities(r: Rand): Promise<Find[]> {
  const raw = await readFile(new URL("../../public/pools/oddities.json", import.meta.url), "utf8").catch(() => null);
  if (!raw) return [];
  return shuffle(r, (JSON.parse(raw) as Pool).items)
    .filter((i) => i.text && usable(i.title.padEnd(6, " "), i.text))
    .slice(0, 25)
    .map((i) => ({ title: i.title, text: i.text!, url: i.link, host: hostOf(i.link), source: "Wikipedia", side: "world" as Side, img: i.img }));
}

export async function findAll(r: Rand): Promise<Find[]> {
  const live = !process.env.DIGGSY_OFFLINE;
  const [a, b, c, d, e] = await Promise.all([
    feeds(),
    attempt("Lemmy", lemmy),
    live ? attempt("YouTube", () => youtubeFinds(r)) : [],
    live ? attempt("Google Trends", async () => (await googleTrends(r)).map((p) => fromPost(p, "Google Trends", "online"))) : [],
    live ? attempt("Bluesky", async () => (await bluesky()).map((p) => fromPost(p, "Bluesky", "online"))) : [],
  ]);
  // Wikipedia is one voice among many here: a few pages a day, never the backbone.
  const wiki = await Promise.all([kept("trends", "After School", "online", 30, r), kept("tiktok", "Wikipedia", "online", 8, r), kept("newmemes", "Know Your Meme", "online", 20, r), kept("aesthetics", "Wikipedia", "online", 6, r), kept("slang", "Wikipedia", "online", 5, r), kept("lore", "Wikipedia", "online", 6, r), kept("rituals", "Wikipedia", "world", 8, r), kept("nicheart", "Colossal", "world", 12, r)]);
  const seen = new Set<string>();
  const all = [...a, ...(b || []), ...(c || []), ...(d || []), ...(e || []), ...wiki.flat(), ...(await oddities(r))].filter((f) => f.host && !seen.has(f.url) && seen.add(f.url));
  console.info(`  lemmy ${(b || []).length}, youtube ${(c || []).length}, google trends ${(d || []).length}, bluesky ${(e || []).length}, kept pages ${wiki.flat().length}; ${all.length} finds in all`);
  return all;
}

// ---------- grouping ----------

/** Finds about the same thing become one subject, compared by their unusual words. */
export function group(finds: Find[]): Topic[] {
  const docs = finds.map((f) => ({ f, title: new Set(wordsOf(f.title)), all: new Set([...wordsOf(f.title), ...wordsOf(f.text)]) }));
  const df = new Map<string, number>();
  for (const d of docs) for (const w of d.all) df.set(w, (df.get(w) || 0) + 1);
  const n = docs.length;
  const idf = (w: string) => Math.log((n + 1) / ((df.get(w) || 0) + 0.5));
  const vec = docs.map((d) => {
    const v = new Map<string, number>();
    for (const w of d.all) v.set(w, idf(w) * (d.title.has(w) ? 2 : 1));
    const len = Math.hypot(...v.values()) || 1;
    for (const [w, x] of v) v.set(w, x / len);
    return v;
  });
  const rare = (w: string) => (df.get(w) || 0) <= Math.max(4, n * 0.01);
  const like = (i: number, j: number) => {
    let dot = 0;
    let shared = 0;
    const [a, b] = vec[i].size < vec[j].size ? [i, j] : [j, i];
    for (const [w, x] of vec[a]) {
      const y = vec[b].get(w);
      if (!y) continue;
      dot += x * y;
      if (rare(w) && (docs[a].title.has(w) || docs[b].title.has(w))) shared += 1;
    }
    return shared >= 2 ? dot : 0;
  };
  // Each find joins the first subject whose lead find it matches, so chains don't drift.
  const leads: number[] = [];
  const groups = new Map<number, number[]>();
  docs.forEach((_, i) => {
    let best = -1;
    let top = 0.3;
    for (const l of leads) {
      const s = like(i, l);
      if (s > top) [best, top] = [l, s];
    }
    if (best < 0) {
      leads.push(i);
      groups.set(i, [i]);
    } else groups.get(best)!.push(i);
  });
  return [...groups.values()].map((ids) => {
    const fs = ids.map((i) => docs[i].f).sort((a, b) => b.text.length - a.text.length);
    const sides = new Set(fs.map((f) => f.side));
    const newest = fs.map((f) => f.date).filter(Boolean).sort().pop();
    return {
      finds: fs,
      hosts: [...new Set(fs.map((f) => f.host))],
      side: sides.has("online") ? "online" : sides.has("world") ? "world" : "both",
      niche: fs.some((f) => f.niche),
      newest,
      signals: [...new Set(fs.map((f) => f.source).filter((s) => /^(Google Trends|Bluesky|YouTube)/.test(s)).map((s) => s.split(" ")[0]))],
      words: new Set(ids.flatMap((i) => [...docs[i].title])),
      score: 0,
    };
  });
}
