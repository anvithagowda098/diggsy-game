// Builds one day's Dig from free, official, keyless sources and saves it to
// data/digs/<n>.json. Runs once a day in GitHub Actions (about 8 pm IST).
//
//   npm run dig                        today's Dig (IST date)
//   npm run dig -- --date 2026-12-09   a given day
//   npm run dig -- --force             rebuild a day that already exists
//   npm run dig -- --dry               print it, write nothing
//
// The rounds follow global internet culture, not one country:
//   1. Higher or lower: what the world read most on Wikipedia yesterday (pop culture kept,
//      politics, crime, deaths and country-specific film/TV left out)
//   2. Who's behind this song? Apple Music's top songs
//   3. Real or fake: Wikipedia's "Unusual articles", or a fake
//   4. Closest guess: yesterday's peak players for a top Steam game
//   5. Higher or lower: which trending anime has more fans on AniList
// If a source is down, a Wikipedia round takes its place.
// Optional: GROQ_API_KEY (free tier) writes the fake in "Real or fake"; without it two
// real titles swap a word. Answers always come from data, never from the AI.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import type { Card, Dig, Hole, Round } from "../src/types.ts";

const DIR = new URL("../data/digs/", import.meta.url);
// Wikimedia asks every client for a descriptive User-Agent with a contact.
// In GitHub Actions the repo URL is the contact unless DIGGSY_CONTACT says otherwise.
const CONTACT =
  process.env.DIGGSY_CONTACT ||
  (process.env.GITHUB_REPOSITORY ? `${process.env.GITHUB_SERVER_URL || "https://github.com"}/${process.env.GITHUB_REPOSITORY}` : "contact not set");
const UA = `DiggsyGame/0.2 (daily curiosity game; ${CONTACT})`;
const MUSIC_COUNTRY = process.env.DIGGSY_MUSIC_COUNTRY || "us";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

// ---------- small helpers ----------

const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const addDays = (date: string, k: number) => new Date(Date.parse(`${date}T00:00:00Z`) + k * 86400e3).toISOString().slice(0, 10);
const firstSentences = (s: string, max = 220) => {
  const parts = s.match(/[^.!?]+[.!?]+(\s|$)/g) || [s];
  let out = "";
  for (const p of parts) {
    if ((out + p).length > max && out) break;
    out += p;
  }
  return out.trim().slice(0, max + 40);
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
type Rand = ReturnType<typeof rng>;
const pick = <T,>(r: Rand, a: T[]) => a[Math.floor(r() * a.length)];
const shuffle = <T,>(r: Rand, a: T[]) => {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

// Rate limits (Wikimedia especially) dislike bursts: space calls out, honour Retry-After.
let lastCall = 0;
const GAP_MS = 200;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function request(url: string, init: RequestInit = {}, tries = 5): Promise<any> {
  for (let i = 1; ; i++) {
    const wait = lastCall + GAP_MS - Date.now();
    lastCall = Math.max(Date.now(), lastCall + GAP_MS);
    if (wait > 0) await sleep(wait);
    try {
      const res = await fetch(url, {
        ...init,
        headers: { "User-Agent": UA, "Api-User-Agent": UA, ...(init.headers || {}) },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 404) return null;
      if ((res.status === 429 || res.status >= 500) && i < tries) {
        const after = Number(res.headers.get("retry-after")) || 2 * i;
        await sleep(Math.min(after, 30) * 1000 + 250);
        continue;
      }
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return await res.json();
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(1000 * i);
    }
  }
}
const get = (url: string) => request(url);

// Keep a light game light: no adult stuff, tragedies, crime or politics.
const SKIP =
  /\b(xxx\w*|porn\w*|sex\w*|nude\w*|naked|rape\w*|murder\w*|kill\w*|massacre\w*|genocide|terror\w*|suicide\w*|lynch\w*|assassinat\w*|shooting\w*|bomb\w*|stampede|crash\w*|accident\w*|death\w*|dead|died|slur\w*|onlyfans|escort\w*|hentai|erotic\w*|ecchi|incest|nsfw|abuse\w*|attack\w*|riot\w*|holocaust|slave\w*|torture\w*|execution\w*|fraud\w*|convicted|criminal|militant)\b/i;
// Politics, plus this year's news wars ("2026 ... conflict"), but not Star Wars or the Emu War.
// Religion and crude words too: a quick game is the wrong place for either.
const POLITICS =
  /\b(politic\w*|election\w*|senator|congress\w*|parliament\w*|presiden\w*|prime minister|minister|governor|mayor|activist|diplomat|monarch|relig\w*|church\w*|mosque\w*|temple\w*|christ|jesus|allah|muhammad|prophet|islam\w*|muslim\w*|hindu\w*|christianity|jewish|judaism|bible|quran|blasphem\w*|piss\w*|shit\w*|fuck\w*)\b|\b(19|20)\d\d\b[^.]*\b(war|invasion|conflict|airstrikes?|protests?|crisis)\b/i;
// Country-coded film, TV and celebrity news doesn't travel; the internet-wide stuff does.
const LOCAL =
  /\b(India|Indian|Hindi|Tamil|Telugu|Malayalam|Kannada|Marathi|Bengali|Punjabi|Gujarati|Bollywood|Tollywood|Kollywood|Bhojpuri|Pakistan\w*|Bangladesh\w*|Kashmir\w*|Bigg Boss)\b/i;
// What a 20-year-old online actually talks about.
const POP =
  /\b(video game|game|games|film|movie|series|show|anime|manga|webtoon|comic|superhero|rapper|singer|musician|band|album|song|k-pop|girl group|boy group|youtuber|streamer|influencer|tiktok|content creator|footballer|basketball|tennis|wrestl\w*|formula one|racing driver|esports|athlete|actor|actress|model|comedian|company|app|software|chatbot|artificial intelligence|social media|website|smartphone|console|telescope|spacecraft|rocket|meme|internet|cryptocurrency|top-level domain|festival|tournament|championship|league|cup|marvel|dc comics|pok[eé]mon|nintendo|playstation|xbox)\b/i;

// ---------- Wikipedia ----------

type Wiki = { title: string; description: string; extract: string; link: string; views: number };

async function summary(title: string): Promise<Wiki | null> {
  const d = await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`).catch(() => null);
  if (!d || d.type !== "standard" || !d.extract) return null;
  return {
    title: String(d.title),
    description: String(d.description || ""),
    extract: String(d.extract),
    link: d.content_urls?.mobile?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(d.title)}`,
    views: 0,
  };
}

/** True when no Wikipedia article (or redirect) has this title. */
async function missing(title: string) {
  const d = await get(`https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&titles=${encodeURIComponent(title)}`);
  return Boolean(d?.query?.pages?.[0]?.missing);
}

/** What the whole world read most on English Wikipedia the day before `date`, cleaned up. */
async function mostRead(date: string): Promise<{ day: string; items: Wiki[] } | null> {
  for (const back of [0, -1]) {
    const [y, m, d] = addDays(date, back).split("-");
    const feed = await get(`https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`).catch(() => null);
    const arts: any[] = feed?.mostread?.articles;
    if (!arts?.length) continue;
    const year = Number(y);
    const items: Wiki[] = [];
    for (const a of arts) {
      const title = String(a.normalizedtitle || a.titles?.normalized || "");
      const desc = String(a.description || "");
      const text = `${title} ${desc} ${String(a.extract || "").slice(0, 300)}`;
      if (!title || !desc || !a.extract || a.type === "disambiguation") continue;
      if (/^(List of|Deaths in|Main Page)/i.test(title) || SKIP.test(text) || POLITICS.test(text) || LOCAL.test(text)) continue;
      // People who just died trend for sad reasons; leave them out.
      const died = desc.match(/\(\d{3,4}\s*[–-]\s*(\d{4})\)/);
      if (died && Number(died[1]) >= year - 1) continue;
      items.push({ title, description: desc, extract: String(a.extract), link: a.content_urls?.mobile?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`, views: Number(a.views) || 0 });
    }
    // Prefer pop culture when there's enough of it.
    const pop = items.filter((t) => POP.test(t.description));
    return { day: String(feed.mostread.date || "").slice(0, 10) || addDays(date, back - 1), items: pop.length >= 8 ? pop : items };
  }
  return null;
}

/** Wikipedia's hand-kept "Unusual articles" list: about 3,900 real oddities. */
async function unusualTitles(): Promise<string[]> {
  const d = await get("https://en.wikipedia.org/w/api.php?action=parse&page=Wikipedia:Unusual_articles&prop=text&format=json&formatversion=2");
  const html: string = d?.parse?.text || "";
  const titles = new Set<string>();
  // Each entry is the link in the first cell of a table row.
  for (const [, cell] of html.matchAll(/<tr>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) {
    const m = cell.match(/<a href="\/wiki\/([^"#]+)"[^>]*title="([^"]+)"/);
    if (!m || m[1].includes(":")) continue;
    const t = m[2].replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    if (!SKIP.test(t) && !POLITICS.test(t) && !/^List of/i.test(t)) titles.add(t);
  }
  if (titles.size < 100) throw new Error("Unusual-articles list looks wrong");
  return [...titles];
}

// ---------- music, games, anime ----------

type Song = { name: string; artist: string; url: string; rank: number };

async function topSongs(): Promise<Song[]> {
  const d = await get(`https://rss.applemarketingtools.com/api/v2/${MUSIC_COUNTRY}/music/most-played/50/songs.json`);
  const rows: any[] = d?.feed?.results || [];
  return rows
    .map((x, i) => ({ name: String(x.name || ""), artist: String(x.artistName || ""), url: String(x.url || ""), rank: i + 1 }))
    .filter((s) => s.name && s.artist && !SKIP.test(`${s.name} ${s.artist}`));
}

type Game = { name: string; appid: number; peak: number };

async function steamTop(): Promise<Game[]> {
  const d = await get("https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/");
  const ranks: { appid: number; peak_in_game: number }[] = d?.response?.ranks || [];
  const games: Game[] = [];
  for (const r of ranks.slice(0, 15)) {
    const info = await get(`https://store.steampowered.com/api/appdetails?appids=${r.appid}&filters=basic,genres`).catch(() => null);
    const data = info?.[r.appid]?.data;
    if (!data || data.type !== "game" || Number(data.required_age) >= 18 || SKIP.test(String(data.name))) continue;
    // Steam files tools like Wallpaper Engine as "games"; their genres give them away.
    const genres: string[] = (data.genres || []).map((g: { description: string }) => g.description);
    if (genres.some((g) => /utilit|software|design|animation|video production|audio production|photo editing|web publishing|education/i.test(g))) continue;
    games.push({ name: String(data.name), appid: r.appid, peak: r.peak_in_game });
  }
  return games;
}

type Anime = { title: string; genres: string[]; fans: number; url: string };

async function trendingAnime(): Promise<Anime[]> {
  const query = `{ Page(perPage: 30) { media(type: ANIME, sort: TRENDING_DESC, isAdult: false) { title { english romaji } genres popularity siteUrl } } }`;
  const d = await request("https://graphql.anilist.co", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query }),
  });
  const media: any[] = d?.data?.Page?.media || [];
  return media
    .map((m) => ({ title: String(m.title?.english || m.title?.romaji || ""), genres: (m.genres || []).map(String), fans: Number(m.popularity) || 0, url: String(m.siteUrl || "") }))
    .filter((a) => a.title && a.fans > 0 && !a.genres.some((g: string) => /ecchi|hentai/i.test(g)) && !SKIP.test(a.title));
}

// ---------- the fake for "Real or fake" ----------

const FAKE_SYSTEM = `You write one fake entry for a "Real or fake?" game built on Wikipedia's "Unusual articles" list.
Invent the title and a one-sentence summary of an article that does not exist, in the same deadpan encyclopedic style as the examples, so a reader cannot easily tell it apart from them.
Keep it harmless: no real living people, no tragedies, deaths, crimes, sex, politics or religion, nothing that mocks a group of people.
Return JSON only: {"title": "...", "blurb": "..."}. The blurb is one sentence under 160 characters.`;

async function aiFake(examples: Wiki[]): Promise<{ title: string; blurb: string } | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const base = process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1";
  for (const model of [process.env.GROQ_MODEL || "openai/gpt-oss-120b", "llama-3.3-70b-versatile"]) {
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({
          model,
          temperature: 1,
          max_completion_tokens: 1200,
          response_format: { type: "json_object" },
          ...(model.startsWith("openai/") ? { reasoning_effort: "low" } : {}),
          messages: [
            { role: "system", content: FAKE_SYSTEM },
            { role: "user", content: JSON.stringify(examples.map((e) => ({ title: e.title, blurb: firstSentences(e.extract, 160) }))) },
          ],
        }),
      });
      if (!res.ok) throw new Error(`groq ${res.status}`);
      const j = JSON.parse((await res.json()).choices?.[0]?.message?.content || "{}");
      const title = String(j.title || "").trim();
      const blurb = String(j.blurb || "").trim();
      const words = title.split(/\s+/).length;
      if (words < 2 || words > 9 || blurb.length < 20 || blurb.length > 220 || SKIP.test(`${title} ${blurb}`)) continue;
      if (!(await missing(title))) continue; // turned out to be real
      return { title, blurb };
    } catch (e) {
      console.warn(`  AI fake with ${model} failed: ${(e as Error).message}`);
    }
  }
  return null;
}

const STOP = new Set("the of and in on at to for a an by with from as or its his her their was were is are be this that".split(" "));

/** No AI: swap one word between two real titles and check nothing has that name. */
async function mashupFake(r: Rand, titles: string[]) {
  // Plain words only (no digits, commas or brackets), so the swap reads naturally.
  const content = (t: string) => t.split(" ").filter((w) => w.length >= 4 && !STOP.has(w.toLowerCase()) && /^[A-Za-z][a-z'-]*$/i.test(w));
  const real = new Set(titles);
  for (let i = 0; i < 40; i++) {
    const a = pick(r, titles);
    const b = pick(r, titles);
    const wa = content(a);
    const wb = content(b);
    if (a === b || a.split(" ").length < 2 || a.split(" ").length > 6 || !wa.length || !wb.length) continue;
    const from = pick(r, wa);
    let to = pick(r, wb);
    if (from[0] === from[0].toUpperCase()) to = to[0].toUpperCase() + to.slice(1);
    const title = a.split(" ").map((w) => (w === from ? to : w)).join(" ");
    if (title === a || real.has(title) || SKIP.test(title)) continue;
    if (await missing(title)) return { title, from: a, with: b };
  }
  return null;
}

// ---------- round makers ----------

type HolOpts = { prompt: string; unit: string; source: string; label?: string };

/** Two items whose numbers are close enough to be a real question, far enough that rounding can't decide it. */
function holRound(r: Rand, items: Card[], used: Set<string>, o: HolOpts): Round | null {
  const free = items.filter((t) => !used.has(t.title)).slice(0, 16);
  for (const [lo, hi] of [[1.15, 5], [1.05, 20]]) {
    const pairs: [Card, Card][] = [];
    for (let i = 0; i < free.length; i++)
      for (let j = i + 1; j < free.length; j++) {
        const [big, small] = free[i].value >= free[j].value ? [free[i], free[j]] : [free[j], free[i]];
        const ratio = big.value / small.value;
        if (ratio >= lo && ratio <= hi) pairs.push([free[i], free[j]]);
      }
    if (pairs.length) {
      const [x, y] = shuffle(r, pick(r, pairs));
      used.add(x.title).add(y.title);
      return { kind: "hol", label: o.label, prompt: o.prompt, a: x, b: y, unit: o.unit, source: o.source };
    }
  }
  return null;
}

const wikiCard = (t: Wiki): Card => ({ title: t.title, sub: cap(t.description), value: t.views, link: t.link });
const wikiHol = (r: Rand, wiki: Wiki[], used: Set<string>) =>
  holRound(r, wiki.map(wikiCard), used, {
    prompt: "Which did the internet read more about on Wikipedia yesterday?",
    unit: "reads",
    source: "Wikipedia's most-read articles, worldwide",
  });

const shortTitle = (t: string) => t.replace(/\s*\([^)]*\)\s*$/, "");
// What kind of thing a description is, so the four options are four different kinds.
const KINDS =
  /\b(film|movie|series|show|season|song|album|band|novel|book|comic|manga|anime|game|actor|actress|singer|rapper|musician|footballer|player|athlete|wrestler|company|brand|app|website|festival|tournament|league|championship|cup|award|city|town|country|river|mountain|language|food|dish|animal|species|disease|scientist|writer|director|model|youtuber|streamer|influencer|telescope|spacecraft|domain)s?\b/i;
const typeKey = (d: string) => {
  const m = d.match(KINDS)?.[1].toLowerCase();
  if (m) return ["actor", "actress"].includes(m) ? "actor" : ["film", "movie"].includes(m) ? "film" : m;
  return d.toLowerCase().replace(/\d+/g, "#").split(/\s+/).slice(0, 2).join(" ");
};

/** "What is it?": one title the internet looked up, its real description and three others. */
function whatRound(r: Rand, wiki: Wiki[], used: Set<string>, extra: Wiki[]): Round | null {
  const all = [...wiki, ...extra].filter((t) => t.description && !/^list|disambiguation|wikimedia/i.test(t.description));
  for (const t of shuffle(r, wiki.filter((p) => !used.has(p.title)).slice(0, 20))) {
    const name = shortTitle(t.title);
    const answer = t.description;
    const hides = (d: string) => !d.toLowerCase().includes(name.toLowerCase());
    if (!answer || !hides(answer)) continue;
    const keys = new Set([typeKey(answer)]);
    const options = [answer];
    const others = shuffle(r, all.filter((o) => o.title !== t.title && hides(o.description)));
    for (const pass of [true, false])
      for (const o of others) {
        if (options.length >= 4) break;
        if (options.some((x) => x.toLowerCase() === o.description.toLowerCase())) continue;
        if (pass && keys.has(typeKey(o.description))) continue;
        keys.add(typeKey(o.description));
        options.push(o.description);
      }
    if (options.length < 4) continue;
    const shuffled = shuffle(r, options);
    used.add(t.title);
    return {
      kind: "what",
      prompt: "The internet looked this up on Wikipedia yesterday. What is it?",
      title: name,
      options: shuffled.map(cap),
      answer: shuffled.indexOf(answer),
      extract: firstSentences(t.extract),
      link: t.link,
      source: "Wikipedia's most-read articles and descriptions",
    };
  }
  return null;
}

const mainArtist = (a: string) => a.split(/\s*(?:,|&| and | x | feat\.?| ft\.?)\s*/i)[0].trim().toLowerCase();

/** "Who's behind this song?": a chart song and four artists from the same chart. */
function musicRound(r: Rand, songs: Song[]): Round | null {
  for (const s of shuffle(r, songs.slice(0, 30))) {
    // "(feat. X)" or "[From ...]" would give the answer away.
    const title = s.name.replace(/\s*[([].*?[)\]]/g, "").trim();
    if (!title || title.toLowerCase().includes(mainArtist(s.artist))) continue;
    const options = [s.artist];
    const seen = new Set([mainArtist(s.artist)]);
    for (const o of shuffle(r, songs)) {
      if (options.length >= 4) break;
      if (seen.has(mainArtist(o.artist))) continue;
      seen.add(mainArtist(o.artist));
      options.push(o.artist);
    }
    if (options.length < 4) continue;
    const shuffled = shuffle(r, options);
    return {
      kind: "what",
      label: "Who's behind it?",
      prompt: "This song is in Apple Music's top 50 right now. Who's behind it?",
      title: `“${title}”`,
      options: shuffled,
      answer: shuffled.indexOf(s.artist),
      extract: `“${s.name}” by ${s.artist} is #${s.rank} on Apple Music's most-played songs (${MUSIC_COUNTRY.toUpperCase()}).`,
      link: s.url,
      source: `Apple Music most-played songs, ${MUSIC_COUNTRY.toUpperCase()}`,
    };
  }
  return null;
}

/** Closest guess: how many people played one of Steam's top games at once, yesterday's peak. */
function steamRound(r: Rand, games: Game[]): Round | null {
  const g = pick(r, games.slice(0, 10));
  if (!g) return null;
  return {
    kind: "guess",
    label: "Closest guess",
    prompt: "Yesterday's peak on Steam: how many people were playing this at the same time?",
    title: g.name,
    answer: g.peak,
    unit: "players",
    link: `https://store.steampowered.com/app/${g.appid}/`,
    source: "Steam's most-played games (official Steam API)",
  };
}

function animeRound(r: Rand, anime: Anime[], used: Set<string>): Round | null {
  const cards = anime.map((a) => ({ title: a.title, sub: `${a.genres.slice(0, 3).join(", ")} anime`, value: a.fans, link: a.url }));
  return holRound(r, cards, used, {
    label: "Higher or lower",
    prompt: "Both are trending on AniList this week. Which has more fans?",
    unit: "fans",
    source: "AniList trending anime; fans = people with it on their list",
  });
}

// ---------- build ----------

async function attempt<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    console.warn(`  ${name} unavailable: ${(e as Error).message}`);
    return null;
  }
}

async function build(date: string, n: number): Promise<Dig> {
  const r = rng(`diggsy:${date}`);

  const read = await mostRead(date);
  if (!read || read.items.length < 6) throw new Error(`Not enough Wikipedia most-read data for ${date}`);
  const wiki = read.items;
  console.info(`  ${wiki.length} usable most-read articles from ${read.day}`);

  const [songs, games, anime] = [
    await attempt("Apple Music", topSongs),
    await attempt("Steam", steamTop),
    await attempt("AniList", trendingAnime),
  ];
  console.info(`  ${songs?.length ?? 0} songs, ${games?.length ?? 0} games, ${anime?.length ?? 0} anime`);

  const titles = await unusualTitles();
  const oddities: Wiki[] = [];
  for (const t of shuffle(r, titles).slice(0, 14)) {
    const s = await summary(t);
    if (s && !/^List of/i.test(s.title) && !SKIP.test(`${s.title} ${s.extract}`) && !POLITICS.test(`${s.title} ${s.extract.slice(0, 300)}`)) oddities.push(s);
    if (oddities.length >= 6) break;
  }
  if (oddities.length < 2) throw new Error("Could not load Unusual articles");

  const used = new Set<string>();
  const slots: (Round | null)[] = [];

  // 1. Wikipedia higher or lower
  slots.push(wikiHol(r, wiki, used));
  // 2. Music, or "What is it?" if the chart is down
  slots.push((songs && musicRound(r, songs)) || whatRound(r, wiki, used, oddities));

  // 3. Real or fake: a coin decides which one players see.
  const real = oddities[0];
  const showReal = r() < 0.5;
  const fake = showReal ? null : await aiFake(oddities.slice(1, 5));
  const mash = showReal || fake ? null : await mashupFake(r, titles);
  const base = { kind: "realfake" as const, prompt: "Is this a real Wikipedia article?" };
  if (showReal || (!fake && !mash))
    slots.push({
      ...base,
      title: real.title,
      blurb: process.env.GROQ_API_KEY ? firstSentences(real.extract, 160) : "",
      real: true,
      reveal: `Real. ${firstSentences(real.extract)}`,
      link: real.link,
      source: "Wikipedia: Unusual articles",
    });
  else if (fake)
    slots.push({ ...base, title: fake.title, blurb: fake.blurb, real: false, reveal: "Fake. Our AI made this one up; Wikipedia has no such article.", source: "Written by AI, checked against Wikipedia" });
  else if (mash)
    slots.push({
      ...base,
      title: mash.title,
      blurb: "",
      real: false,
      reveal: `Fake. We swapped a word between two real oddities: “${mash.from}” and “${mash.with}”.`,
      source: "Two real Unusual-articles titles, mixed",
    });

  // 4. Steam closest guess, or another Wikipedia round
  slots.push((games && steamRound(r, games)) || whatRound(r, wiki, used, oddities));
  // 5. AniList higher or lower, or another Wikipedia round
  slots.push((anime && animeRound(r, anime, used)) || wikiHol(r, wiki, used));

  const rounds = slots.filter((x): x is Round => Boolean(x));
  while (rounds.length < 5) {
    const extra = wikiHol(r, wiki, used) || whatRound(r, wiki, used, oddities);
    if (!extra) break;
    rounds.push(extra);
  }
  if (rounds.length < 5) throw new Error(`Only ${rounds.length} rounds could be built`);

  const hole = oddities.find((o) => o.title !== real.title) || real;
  return {
    n,
    date,
    dataDate: read.day,
    rounds: rounds.slice(0, 5),
    hole: { title: hole.title, extract: hole.extract, link: hole.link } satisfies Hole,
    builtAt: new Date().toISOString(),
  };
}

async function existing(): Promise<Dig[]> {
  await mkdir(DIR, { recursive: true });
  const files = (await readdir(DIR)).filter((f) => /^\d+\.json$/.test(f));
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(new URL(f, DIR), "utf8")) as Dig));
}

async function main() {
  const date = opt("date") || istToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad --date ${date}`);
  const digs = await existing();
  const same = digs.find((d) => d.date === date);
  if (same && !flag("force") && !flag("dry")) {
    console.info(`Dig #${same.n} for ${date} already exists. Use --force to rebuild it.`);
    return;
  }
  const n = same?.n ?? Math.max(0, ...digs.map((d) => d.n)) + 1;
  console.info(`Building Dig #${n} for ${date}`);
  const dig = await build(date, n);
  for (const [i, x] of dig.rounds.entries())
    console.info(`  ${i + 1}. ${x.label || x.kind}: ${x.kind === "hol" ? `${x.a.title} (${x.a.value}) vs ${x.b.title} (${x.b.value})` : x.title}`);
  console.info(`  rabbit hole: ${dig.hole.title}`);
  if (flag("dry")) return void console.log(JSON.stringify(dig, null, 2));
  await writeFile(new URL(`${n}.json`, DIR), JSON.stringify(dig, null, 2) + "\n");
  console.info(`Saved data/digs/${n}.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
