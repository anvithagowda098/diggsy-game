// This week on the internet, as questions. The Daily Dig is built from these.
//
// Where it looks (all free, no keys):
//   - Wikipedia's "Internet memes introduced in <year>" lists (6-7, aura farming, Labubu...),
//     ranked by how much they were read in the last 30 days
//   - Wikipedia's most read articles of the last 7 days: who and what everyone looked up
//   - headlines: Google Trends daily searches (with their news stories), Bluesky's trending
//     topics, Know Your Meme, Dexerto and Tubefilter
//   - the culture pools already built (Steam, AniList, chart artists), for names in headlines
// TikTok, Instagram and X have no open feed; their trends arrive through those outlets.
//
// Every answer comes from the source itself: a meme's own Wikipedia definition, the platform
// its article names, the headline that came with a search spike. Nothing is written by AI.

import { readFile } from "node:fs/promises";
import type { Format, Quiz } from "../src/types.ts";
import { LOCAL, SPORTY, calm, okay } from "../src/filters.ts";
import { addDays, cap, get, NOT_LATIN, query, shortTitle, shuffle, text, viewsParams, wikiDetails, wikiLink, type Rand, type Wiki } from "./lib.mts";
import { clean, domain, httpsOnly, tag } from "./feed.mts";

type Kind = "meme" | "person" | "screen" | "game" | "music" | "tech" | "other";
type Item = { name: string; title: string; desc: string; extract: string; img?: string; link: string; kind: Kind; views: number; year?: number };
type Headline = { t: string; u: string; s: string; about?: string };

const KINDS: [Kind, RegExp][] = [
  ["meme", /\b(meme|memes|slang|neologism|catchphrase|viral|internet phenomenon|brainrot|trend)\b/i],
  ["person", /\b(actor|actress|singer|rapper|musician|songwriter|youtuber|streamer|influencer|comedian|model|filmmaker|director|personality|presenter|television host|dancer|entrepreneur|businessman|businesswoman|investor|chef|drag queen|internet celebrity|content creator)\b/i],
  ["screen", /\b(film|movie|television series|tv series|miniseries|sitcom|anime|animated series|reality (show|series|competition)|talk show)\b/i],
  ["game", /\b(video game|game)\b/i],
  ["music", /\b(song|single|album|band|girl group|boy group)\b/i],
  ["tech", /\b(software|chatbot|app|website|company|artificial intelligence|smartphone|language model|social network)\b/i],
];
// Actual memes and slang (the meme lists also hold songs, games and people that went viral).
const MEMEY = /\b(meme|memes|slang|neologism|catchphrase|phrase|term|trend|challenge|brainrot|internet phenomenon|dance craze|copypasta|gesture)\b/i;
// Stories worth a "why is it trending?": films, music, games, creators, the internet itself.
const CULTURE =
  /\b(film|films|movie|series|show|sitcom|album|song|singer|rapper|actor|actress|stars?|starring|cast|game|gaming|trailer|teaser|season|episode|meme|viral|TikTok|YouTube|YouTuber|Instagram|Twitch|streamer|Netflix|HBO|Disney|Marvel|Avengers|Pixar|Spotify|award|awards|Oscars?|Grammys?|Emmys?|premiere|tour|concert|celebrity|fans|review|box office|anime|manga|K-pop|band|Nintendo|PlayStation|Xbox|Fortnite|Minecraft|Roblox|AI|ChatGPT|OpenAI|iPhone|Apple|Google)\b/i;
// The day's searches come in every language; the questions are in English.
const ENGLISH = /\b(the|of|to|in|and|is|for|on|with|after|as|at|by|from|his|her|their|says|new|how|why|what|who|will|has|have|was|are)\b/i;
const titleCase = (s: string) => s.replace(/(^|[\s(“"'-])(\p{Ll})/gu, (_, a, c) => a + c.toUpperCase());

// Sports results are most of the day's searches; TV seasons and League of Legends are not sport.
const sporty = (s: string) => SPORTY.test(s.replace(/\bseasons?\b|League of Legends/gi, ""));

const kindOf = (desc: string): Kind => KINDS.find(([, re]) => re.test(desc))?.[0] || "other";

// "(March 14, 1933 – December 5, 2026)": a life with an end. A dead person trending is news, not fun.
const LIFESPAN = /\([^()]*\b\d{3,4}\s*[–-]\s*[^()]*\b\d{3,4}\s*\)/;

const fine = (s: string) => okay(s) && calm(s) && !LOCAL.test(s) && !NOT_LATIN.test(s);

/** "6-7 is an Internet meme, slang term, and gesture that..." → "An Internet meme, slang term, and gesture that...". */
function definition(w: { title: string; extract: string }, name: string): string | null {
  const first = w.extract.split(/(?<=[.!?])\s+(?=[A-Z])/)[0] || "";
  // Skip past the name itself first: “"2026 is the new 2016" is a phrase…” has an "is" inside the name.
  const at = first.toLowerCase().indexOf(name.toLowerCase());
  const after = at >= 0 && at <= 3 ? first.slice(at + name.length).replace(/^["”'’]?\s*(\([^)]*\)\s*)?/, "") : "";
  const body =
    after.match(/^(?:,[^,]{0,80},\s*)?(?:is|was|are|were|refers to|denotes)\s+(.+)$/)?.[1] ||
    first.match(/^(.{1,80}?)\s+(?:is|was|are|were|refers to|denotes)\s+(.+)$/)?.[2];
  if (!body) return null;
  let d = body.replace(/\.$/, "");
  // Every meme article opens the same way ("an internet meme popularized on social media in 2025");
  // drop that, so the four options differ in what the meme actually is.
  d = d
    .replace(/\s*(?:that (?:was|became|went) |which (?:was|became) )?(?:popularized|popular|viral)(?:\s+(?:on social media|online|on the internet|by Generation Z|among Gen Z|on TikTok))?\s+(?:during|in|from) (?:the )?(?:(?:early|mid|late)[ -])?(?:20\d\d|2020)s?\b/gi, "")
    .replace(/\s*(?:that|which) (?:emerged|originated|appeared|began) (?:in|during) (?:the )?(?:(?:early|mid|late)[ -])?20\d\ds?\b/gi, "")
    .replace(/^an? (?:internet|online|viral) /i, "A ")
    .replace(/\s{2,}/g, " ");
  // Keep it short: stop at a dash or a clause break after 50 characters.
  const cut = d.slice(50).search(/\s[—–-]\s|[;,(]/);
  if (cut >= 0) d = d.slice(0, 50 + cut);
  if (d.length > 150) d = `${d.slice(0, 147).replace(/\s+\S*$/, "")}…`;
  // "A meme and stereotype" says nothing; that meme sits this format out.
  if (d.trim().length < 35) return null;
  return mask(cap(d.trim()), name);
}

/** "Panic Carefully: Panic Carefully is…" says the name twice. */
const about = (name: string, text: string) => (text.startsWith(name) ? text : `${name}: ${text}`);

/** Hides a name and its longer words, so an option never names its own answer. */
function mask(s: string, name: string): string {
  let out = s.replace(new RegExp(escape(name), "gi"), "___");
  for (const w of name.split(/[^\p{L}\p{N}'-]+/u).filter((x) => x.length >= 4)) out = out.replace(new RegExp(`\\b${escape(w)}\\b`, "gi"), "___");
  return out.replace(/(___[\s'’s]*)+___/g, "___");
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------- sources ----------

async function memes(date: string): Promise<Item[]> {
  const y = Number(date.slice(0, 4));
  const out: Item[] = [];
  for (const year of [y - 1, y]) {
    const pages = await query({ generator: "categorymembers", gcmtitle: `Category:Internet memes introduced in ${year}`, gcmtype: "page", gcmlimit: "20", ...viewsParams }, 20).catch(() => []);
    for (const p of pages) {
      const w: Wiki = { title: String(p.title), description: String(p.description || ""), extract: String(p.extract || ""), link: wikiLink(String(p.title)), views: Object.values(p.pageviews || {}).reduce((a: number, b) => a + (Number(b) || 0), 0), img: p.thumbnail?.source };
      const name = shortTitle(w.title);
      // The category also holds the general articles ("Internet meme", lists); those aren't a meme.
      if (/^(Internet (meme|slang|phenomen|culture)|Lists? of|Brainrot$)/i.test(w.title)) continue;
      if (w.extract.length < 60 || !fine(`${w.title} ${w.description} ${w.extract}`) || LIFESPAN.test(w.extract)) continue;
      out.push({ name, title: w.title, desc: w.description, extract: w.extract, img: w.img, link: w.link, kind: "meme", views: w.views, year });
    }
  }
  return out.sort((a, b) => b.views - a.views).slice(0, 70);
}

async function mostRead(date: string): Promise<Item[]> {
  const total = new Map<string, number>();
  for (let k = 1; k <= 7; k++) {
    const d = addDays(date, -k).replace(/-/g, "/");
    const j = await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/${d}`).catch(() => null);
    for (const a of (j?.items?.[0]?.articles || []).slice(0, 300)) {
      const t = String(a.article);
      if (!t.includes(":") && t !== "Main_Page") total.set(t, (total.get(t) || 0) + Number(a.views || 0));
    }
  }
  const titles = [...total]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 180)
    .map(([t]) => t.replace(/_/g, " "))
    .filter((t) => fine(t) && !/^(List of|Lists of|Deaths in|\d{4} in )/.test(t));
  const out: Item[] = [];
  for (const w of await wikiDetails(titles)) {
    const all = `${w.title} ${w.description} ${w.extract}`;
    if (!w.description || !fine(all) || LIFESPAN.test(w.extract.slice(0, 200)) || /^\d{4}\b/.test(w.title)) continue;
    const kind = kindOf(w.description);
    // Sports seasons and matches say little; sports people are fine.
    if (kind !== "person" && sporty(w.description)) continue;
    out.push({ name: shortTitle(w.title), title: w.title, desc: w.description, extract: w.extract, img: w.img, link: w.link, kind, views: total.get(w.title.replace(/ /g, "_")) || 0 });
  }
  return out;
}

const RSS: [string, string][] = [
  ["Know Your Meme", "https://knowyourmeme.com/newsfeed.rss"],
  ["Know Your Meme", "https://knowyourmeme.com/news.rss"],
  ["Dexerto", "https://www.dexerto.com/feed/"],
  ["Tubefilter", "https://www.tubefilter.com/feed/"],
];

async function headlines(r: Rand): Promise<{ news: Headline[]; buzz: Headline[]; names: string[] }> {
  const buzz: Headline[] = []; // a trend with the story behind it
  const news: Headline[] = []; // plain headlines, for fill-in-the-blank
  const names: string[] = []; // things people searched for
  for (const geo of shuffle(r, ["US", "GB", "CA", "AU", "IE", "NZ"])) {
    const xml = await text(`https://trends.google.com/trending/rss?geo=${geo}`);
    for (const b of xml?.match(/<item>[\s\S]*?<\/item>/g) || []) {
      const term = clean(tag(b, "title"));
      // The story has to be about the search: Google bundles related news, so "chris hemsworth" can come with a Chris Evans story.
      const key = term.split(/\s+/).sort((a, b) => b.length - a.length)[0]?.toLowerCase() || "";
      const story = (b.match(/<ht:news_item>[\s\S]*?<\/ht:news_item>/g) || [])
        .map((n) => ({ t: clean(tag(n, "ht:news_item_title")), u: clean(tag(n, "ht:news_item_url")), s: clean(tag(n, "ht:news_item_source")) }))
        .find((n) => n.t && /^https:\/\//.test(n.u) && key.length >= 3 && n.t.toLowerCase().includes(key));
      if (!term || !story || /\bvs?\.?\b/i.test(`${term} ${story.t}`) || sporty(`${term} ${story.t}`) || !fine(`${term} ${story.t}`)) continue;
      if (!ENGLISH.test(story.t) || !CULTURE.test(story.t)) continue;
      // One plain word ("film") is a topic, not a trend, unless the story spells it as a name.
      if (!/\s|\d/.test(term) && !story.t.includes(titleCase(term)) && !story.t.includes(term.toUpperCase())) continue;
      names.push(titleCase(term));
      if (!buzz.some((x) => x.about?.toLowerCase() === term.toLowerCase())) buzz.push({ ...story, about: titleCase(term) });
    }
  }
  const sky = await get("https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=25").catch(() => null);
  for (const t of (sky?.trends || []) as any[]) {
    const about = clean(String(t.displayName || ""));
    const said = clean(String(t.description || ""));
    if (!about || !said || !["entertainment", "science-tech", "other"].includes(t.category) || !fine(`${about} ${said}`)) continue;
    buzz.push({ t: said, u: `https://bsky.app${t.link}`, s: "Bluesky", about });
  }
  for (const [s, url] of RSS) {
    const xml = await text(url);
    for (const b of (xml?.match(/<item[\s>][\s\S]*?<\/item>/g) || []).slice(0, 40)) {
      const t = clean(tag(b, "title"));
      const u = httpsOnly(clean(tag(b, "link")));
      if (t && u && t.length < 160 && fine(t) && !sporty(t) && ENGLISH.test(t)) news.push({ t, u, s });
    }
  }
  return { news, buzz, names };
}

/** Names already in the culture pools: games on Steam, anime, chart artists. */
async function poolNames(): Promise<{ name: string; kind: Kind }[]> {
  const out: { name: string; kind: Kind }[] = [];
  for (const [id, kind] of [["games", "game"], ["anime", "screen"], ["artists", "music"]] as const) {
    try {
      const p = JSON.parse(await readFile(new URL(`../public/pools/${id}.json`, import.meta.url), "utf8"));
      // Steam shouts some names ("ELDEN RING"); headlines don't.
      const tidy = (s: string) => (s === s.toUpperCase() && /\p{Lu}{4}/u.test(s) ? s.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) : s);
      for (const it of p.items || []) if (it.title && it.title.length >= 4 && it.title.length <= 40) out.push({ name: tidy(String(it.title)), kind });
    } catch {}
  }
  return out;
}

// ---------- questions ----------

const PLATFORMS: [string, RegExp][] = [
  ["TikTok", /\bTikTok\b/],
  ["Instagram", /\bInstagram\b/],
  ["X (Twitter)", /\bTwitter\b|\bon X\b|\bX \(formerly/],
  ["YouTube", /\bYouTube\b/],
  ["Reddit", /\bReddit\b/],
  ["Twitch", /\bTwitch\b/],
  ["Roblox", /\bRoblox\b/],
  ["4chan", /\b4chan\b/],
  ["Tumblr", /\bTumblr\b/],
  ["Discord", /\bDiscord\b/],
];

const quiz = (f: Format, prompt: string, opts: string[], right: string, why: string, link: string, more: Partial<Quiz> = {}): Quiz => ({
  f,
  g: "trending",
  prompt,
  opts: opts.map((t) => ({ t })),
  answer: opts.indexOf(right),
  why,
  link,
  ...more,
});

/** Three others for the wrong answers, same kind first. */
function others<T extends { name: string; kind: Kind }>(r: Rand, pool: T[], me: T, ok: (x: T) => boolean = () => true): T[] {
  const rest = pool.filter((x) => x.name !== me.name && !x.name.includes(me.name) && !me.name.includes(x.name) && ok(x));
  return [...shuffle(r, rest.filter((x) => x.kind === me.kind)), ...shuffle(r, rest.filter((x) => x.kind !== me.kind))].slice(0, 3);
}

function memeQuestions(r: Rand, list: Item[]): Quiz[] {
  const out: Quiz[] = [];
  const memey = list.filter((m) => MEMEY.test(m.desc) || MEMEY.test(m.extract.split(/(?<=[.!?])\s+(?=[A-Z])/)[0] || ""));
  const defs = memey.map((m) => ({ ...m, def: definition(m, m.name) })).filter((m) => m.def && !m.def.startsWith("___") && (m.def.match(/___/g) || []).length <= 1 &&!/^An? (song|single|album|film|video game|item)\b/i.test(m.def));
  // What does it mean?
  for (const m of defs) {
    const wrong = shuffle(r, defs.filter((x) => x.name !== m.name && !x.def!.toLowerCase().includes(m.name.toLowerCase()))).slice(0, 3);
    if (wrong.length < 3) continue;
    const opts = shuffle(r, [m.def!, ...wrong.map((x) => x.def!)]);
    const slang = /\b(slang|term|neologism|phrase|word)\b/i.test(m.desc);
    out.push(quiz("means", slang ? `What does “${m.name}” mean?` : `What is “${m.name}”?`, opts, m.def!, about(m.name, m.extract.split(/(?<=[.!?])\s+(?=[A-Z])/).slice(0, 2).join(" ")), m.link, { img: m.img }));
  }
  // Where did it take off? Only platforms the article names; the wrong ones are never mentioned in it.
  for (const m of list) {
    const lead = m.extract.split(/(?<=[.!?])\s+(?=[A-Z])/).slice(0, 3).join(" ");
    const named = PLATFORMS.filter(([, re]) => re.test(lead));
    if (!named.length) continue;
    const right = named[0][0];
    const wrong = shuffle(r, PLATFORMS.filter(([, re]) => !re.test(m.extract)).map(([p]) => p)).slice(0, 3);
    if (wrong.length < 3) continue;
    out.push(quiz("where", `Where did “${m.name}” take off?`, shuffle(r, [right, ...wrong]), right, lead, m.link, { img: m.img }));
  }
  // Name the meme from its picture: only when the picture is the meme itself (its file is named
  // for it), not a side photo like a beer bottle or a singer the article mentions.
  const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const ofItself = (m: Item) => {
    const file = flat(decodeURIComponent(m.img!.split("/").pop()!.split("?")[0]));
    return file.includes(flat(m.name)) || m.name.split(/\s+/).some((w) => w.length >= 5 && file.includes(flat(w)));
  };
  for (const m of memey.filter((x) => x.img && ofItself(x))) {
    const wrong = others(r, memey, m);
    if (wrong.length < 3) continue;
    out.push(quiz("memepic", "Name this meme", shuffle(r, [m.name, ...wrong.map((x) => x.name)]), m.name, about(m.name, m.extract.split(/(?<=[.!?])\s+(?=[A-Z])/)[0]), m.link, { pic: m.img, img: m.img }));
  }
  return out;
}

function readQuestions(r: Rand, list: Item[], buzz: Headline[]): Quiz[] {
  const out: Quiz[] = [];
  const people = list.filter((x) => x.kind === "person");
  const story = (name: string) => buzz.find((b) => b.about && (b.about.toLowerCase() === name.toLowerCase() || b.t.includes(name)));
  // Who's this? Everyone looked them up this week.
  for (const p of people.filter((x) => x.img)) {
    const job = p.desc.match(KINDS[1][1])?.[0]?.toLowerCase();
    const wrong = others(r, people, p, (x) => !!job && x.desc.toLowerCase().includes(job));
    const fill = wrong.length < 3 ? [...wrong, ...others(r, people, p, (x) => !wrong.includes(x))].slice(0, 3) : wrong;
    if (fill.length < 3) continue;
    const s = story(p.name);
    out.push(quiz("who", "Who's this?", shuffle(r, [p.name, ...fill.map((x) => x.name)]), p.name, `${p.name}: ${p.desc}. ${s ? `In the news: ${s.t}` : "One of the most looked-up people on Wikipedia this week."}`, s?.u || p.link, { pic: p.img, img: p.img }));
  }
  // What is it? Films, shows, games and songs everyone looked up.
  const things = list.filter((x) => x.kind !== "person" && x.kind !== "other");
  // "American television series" and "American television series (2025–present)" are one answer twice.
  const gist = (s: string) => s.toLowerCase().replace(/\([^)]*\)|\b\d{4}\b|[–-]|present/g, "").replace(/\s+/g, " ").trim();
  for (const t of things) {
    const wrong: Item[] = [];
    for (const x of shuffle(r, things)) {
      if (wrong.length < 3 && x.name !== t.name && ![t, ...wrong].some((y) => gist(y.desc) === gist(x.desc))) wrong.push(x);
    }
    if (wrong.length < 3 || t.desc.toLowerCase().includes(t.name.toLowerCase())) continue;
    out.push(quiz("whatis", `What is “${t.name}”?`, shuffle(r, [cap(t.desc), ...wrong.map((x) => cap(x.desc))]), cap(t.desc), about(t.name, t.extract.split(/(?<=[.!?])\s+(?=[A-Z])/).slice(0, 2).join(" ")), t.link, { img: t.img }));
  }
  return out;
}

const short = (s: string, n = 130) => (s.length > n ? `${s.slice(0, n - 3).replace(/\s+\S*$/, "")}…` : s);

/** Why is it trending? Each option is a real story, with its own subject hidden. */
function whyQuestions(r: Rand, buzz: Headline[]): Quiz[] {
  const out: Quiz[] = [];
  const told = buzz.map((b) => ({ ...b, hid: short(mask(b.t, b.about!)) })).filter((b) => b.hid.length > 25 && (b.hid.match(/___/g) || []).length <= 2);
  // "Dune 3" and "Dune: Part Three" are one story: a wrong answer shares no word with the right one.
  const keys = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 4);
  for (const b of told) {
    const same = (x: Headline) =>
      keys(x.about!).some((w) => keys(b.about!).includes(w) || b.t.toLowerCase().includes(w)) || keys(b.about!).some((w) => x.t.toLowerCase().includes(w));
    const wrong = shuffle(r, told.filter((x) => x.about !== b.about && !same(x))).slice(0, 3);
    if (wrong.length < 3) continue;
    out.push(quiz("why", `Why is “${b.about}” trending?`, shuffle(r, [b.hid, ...wrong.map((x) => x.hid)]), b.hid, b.t, b.u));
  }
  return out;
}

/** Fill in the headline: a name from this week's trends, blanked out of a real headline. */
function blankQuestions(r: Rand, news: Headline[], known: { name: string; kind: Kind }[]): Quiz[] {
  const out: Quiz[] = [];
  // One plain word ("Obsession", "Rust") also turns up as an ordinary word; only names that can't.
  const distinct = (s: string) => s.includes(" ") || /[\p{Lu}\p{N}]/u.test(s.slice(1));
  const names = known.filter((k, i) => k.kind !== "other" && k.name.length >= 4 && k.name.length <= 36 && distinct(k.name) && known.findIndex((x) => x.name.toLowerCase() === k.name.toLowerCase()) === i);
  for (const n of news) {
    const find = (k: { name: string }) => n.t.match(new RegExp(`(?<=^|[^\\p{L}\\p{N}])${escape(k.name)}(?=$|[^\\p{L}\\p{N}])`, "iu"));
    const hit = names.filter((k) => find(k)).sort((a, b) => b.name.length - a.name.length)[0];
    if (!hit) continue;
    const wrong = others(r, names, hit, (x) => !n.t.toLowerCase().includes(x.name.toLowerCase()) && x.kind === hit.kind);
    if (wrong.length < 3) continue;
    const said = find(hit)![0]; // the headline's own spelling
    const blanked = n.t.replace(said, "_____");
    out.push(quiz("blank", "Fill in the headline", shuffle(r, [said, ...wrong.map((x) => x.name)]), said, n.t, n.u, { clue: blanked }));
  }
  return out;
}

export async function buildTrending(date: string, r: Rand): Promise<Quiz[]> {
  const t0 = Date.now();
  const m = await memes(date).catch(() => []);
  const read = await mostRead(date).catch(() => []);
  const { news, buzz, names } = await headlines(r).catch(() => ({ news: [], buzz: [], names: [] }));
  const known = [
    ...m.map((x) => ({ name: x.name, kind: x.kind })),
    ...read.map((x) => ({ name: x.name, kind: x.kind })),
    ...(await poolNames()),
  ];
  const qs = [...memeQuestions(r, m), ...readQuestions(r, read, buzz), ...whyQuestions(r, buzz), ...blankQuestions(r, news, known)];
  const by = (f: string) => qs.filter((q) => q.f === f).length;
  console.info(
    `  trending: ${m.length} memes, ${read.length} most read, ${buzz.length} trends with a story, ${news.length} headlines; ` +
      `means ${by("means")}, where ${by("where")}, memepic ${by("memepic")}, who ${by("who")}, whatis ${by("whatis")}, why ${by("why")}, blank ${by("blank")} (${Math.round((Date.now() - t0) / 1000)}s)`,
  );
  return qs.filter((q) => q.answer >= 0);
}
