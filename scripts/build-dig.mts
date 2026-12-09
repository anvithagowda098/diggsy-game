// Fetches the day's internet from free, keyless sources and writes:
//   public/pools/<id>.json   pools for the endless lanes and the Scroll feed
//   data/digs/<n>.json       the Daily Dig (five rounds, same for everyone)
// Runs once a day in GitHub Actions (about 8 pm IST).
//
//   npm run dig                        today's pools and Dig (IST date)
//   npm run dig -- --date 2026-12-09   a given day
//   npm run dig -- --force             rebuild a Dig that already exists
//   npm run dig -- --dry               print the Dig, write nothing
//   npm run dig -- --pools-only        refresh the pools, leave the Dig alone
//   npm run dig -- --fresh-memes       refetch the meme pool even if it is under a week old
//
// Nothing here follows a fixed pattern. Each day draws, at random: three countries'
// music charts and their artists' fan counts, random pages of AniList, 40 random
// Pokémon, three GitHub topics, a few Wikipedia categories (cryptids, energy
// drinks, ghost ships...), three Open Library shelves, and the
// Dig's five rounds out of fourteen kinds. The seed is the date, so everyone
// gets the same Dig. Answers come from data; AI only ever writes a fake title.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import type { Card, Dig, Hole, Item, Pool, PoolId, Round } from "../src/types.ts";
import { LOCAL, POP, SKIP, okay } from "../src/filters.ts";

const DIR = new URL("../data/digs/", import.meta.url);
const POOLS = new URL("../public/pools/", import.meta.url);
// Wikimedia asks every client for a descriptive User-Agent with a contact.
const CONTACT =
  process.env.DIGGSY_CONTACT ||
  (process.env.GITHUB_REPOSITORY ? `${process.env.GITHUB_SERVER_URL || "https://github.com"}/${process.env.GITHUB_REPOSITORY}` : "https://github.com/anvithagowda098/diggsy-game");
const UA = `DiggsyGame/0.4 (daily curiosity game; ${CONTACT})`;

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
const shortTitle = (t: string) => t.replace(/\s*\([^)]*\)\s*$/, "");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
// Players get clean text: no emoji, no :shortcodes:, and no scripts most of them can't read.
const noEmoji = (s: string) => s.replace(/:[a-z0-9_+-]+:/g, "").replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();
const NOT_LATIN = /[Ѐ-ӿ֐-ۿऀ-෿฀-໿぀-ヿ㐀-鿿가-힯]/;
const wikiLink = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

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
const between = (r: Rand, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// Rate limits dislike bursts: space calls out, honour Retry-After.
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
        signal: AbortSignal.timeout(25_000),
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
// Some things are asked for twice; fetch each URL once.
const memo = new Map<string, Promise<any>>();
const get = (url: string) => {
  if (!memo.has(url)) memo.set(url, request(url));
  return memo.get(url)!;
};

/** Wikipedia's Action API, following `continue` until done and merging each page's parts. */
async function query(params: Record<string, string>, maxCalls = 40): Promise<any[]> {
  const pages = new Map<string, any>();
  let cont: Record<string, string> = {};
  for (let calls = 0; calls < maxCalls; calls++) {
    const qs = new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", ...params, ...cont });
    const j = await get(`https://en.wikipedia.org/w/api.php?${qs}`);
    for (const p of j?.query?.pages || []) {
      const o = pages.get(p.title) || {};
      pages.set(p.title, { ...o, ...p, pageviews: { ...(o.pageviews || {}), ...(p.pageviews || {}) } });
    }
    if (!j?.continue) break;
    cont = j.continue;
  }
  return [...pages.values()];
}

type Wiki = { title: string; description: string; extract: string; link: string; views: number; img?: string; group?: string };

const fromPage = (p: any): Wiki => ({
  title: String(p.title),
  description: String(p.description || ""),
  extract: String(p.extract || ""),
  link: wikiLink(String(p.title)),
  views: Object.values(p.pageviews || {}).reduce((a: number, b) => a + (Number(b) || 0), 0),
  img: p.thumbnail?.source,
});

/** Intro, short description and picture for up to 20 titles per call. */
async function wikiDetails(titles: string[]): Promise<Wiki[]> {
  const out: Wiki[] = [];
  for (const group of chunks(titles, 20)) {
    const pages = await query(
      { prop: "extracts|pageimages|description", exintro: "1", explaintext: "1", exsentences: "3", exlimit: "20", piprop: "thumbnail", pithumbsize: "500", titles: group.join("|") },
      4,
    ).catch(() => []);
    for (const p of pages) if (!p.missing && p.extract) out.push(fromPage(p));
  }
  return out;
}

/** Which of these titles have no Wikipedia article or redirect. Up to 50 per call. */
async function missingTitles(titles: string[]): Promise<Set<string>> {
  const out = new Set<string>();
  for (const group of chunks(titles, 50)) {
    const qs = new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", titles: group.join("|") });
    const j = await get(`https://en.wikipedia.org/w/api.php?${qs}`).catch(() => null);
    if (!j) continue;
    const norm = new Map<string, string>((j.query?.normalized || []).map((n: any) => [n.from, n.to]));
    const gone = new Set<string>((j.query?.pages || []).filter((p: any) => p.missing).map((p: any) => p.title));
    for (const t of group) if (gone.has(norm.get(t) || t)) out.add(t);
  }
  return out;
}

// ---------- Wikipedia: most read ----------

/** One day's most-read list, cleaned up. The feed for a date lists the day before it. */
async function mostReadFeed(feedDate: string): Promise<{ day: string; items: Wiki[] } | null> {
  const [y, m, d] = feedDate.split("-");
  const feed = await get(`https://en.wikipedia.org/api/rest_v1/feed/featured/${y}/${m}/${d}`).catch(() => null);
  const arts: any[] = feed?.mostread?.articles;
  if (!arts?.length) return null;
  const year = Number(y);
  const items: Wiki[] = [];
  for (const a of arts) {
    const title = String(a.normalizedtitle || a.titles?.normalized || "");
    const desc = String(a.description || "");
    const text = `${title} ${desc} ${String(a.extract || "").slice(0, 300)}`;
    if (!title || !desc || !a.extract || a.type === "disambiguation") continue;
    if (/^(List of|Deaths in|Main Page)/i.test(title) || !okay(text) || LOCAL.test(text)) continue;
    // People who just died trend for sad reasons; leave them out.
    const died = desc.match(/\(\d{3,4}\s*[–-]\s*(\d{4})\)/);
    if (died && Number(died[1]) >= year - 1) continue;
    items.push({ title, description: desc, extract: String(a.extract), link: a.content_urls?.mobile?.page || wikiLink(title), views: Number(a.views) || 0, img: a.thumbnail?.source });
  }
  return { day: String(feed.mostread.date || "").slice(0, 10) || addDays(feedDate, -1), items };
}

/** Yesterday's list for the Dig, preferring pop culture when there's enough of it. */
async function mostRead(date: string) {
  for (const back of [0, -1]) {
    const r = await mostReadFeed(addDays(date, back));
    if (!r?.items.length) continue;
    const pop = r.items.filter((t) => POP.test(t.description));
    return { day: r.day, items: pop.length >= 8 ? pop : r.items };
  }
  return null;
}

/** The last week of most-read lists; each article keeps its biggest day. */
async function mostReadWeek(date: string): Promise<Wiki[]> {
  const best = new Map<string, Wiki>();
  for (let k = 0; k < 7; k++) {
    const r = await mostReadFeed(addDays(date, -k));
    for (const t of r?.items || []) if (!best.has(t.title) || best.get(t.title)!.views < t.views) best.set(t.title, t);
  }
  return [...best.values()];
}

// ---------- Wikipedia: oddities, memes and random categories ----------

/** Wikipedia's hand-kept "Unusual articles" list: about 3,900 real oddities. */
async function unusualTitles(): Promise<string[]> {
  const d = await get("https://en.wikipedia.org/w/api.php?action=parse&page=Wikipedia:Unusual_articles&prop=text&format=json&formatversion=2");
  const html: string = d?.parse?.text || "";
  const titles = new Set<string>();
  for (const [, cell] of html.matchAll(/<tr>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) {
    const m = cell.match(/<a href="\/wiki\/([^"#]+)"[^>]*title="([^"]+)"/);
    if (!m || m[1].includes(":")) continue;
    const t = decode(m[2]);
    if (okay(t) && !/^List of/i.test(t)) titles.add(t);
  }
  if (titles.size < 100) throw new Error("Unusual-articles list looks wrong");
  return [...titles];
}

const STOP = new Set("the of and in on at to for a an by with from as or its his her their was were is are be this that".split(" "));

/** No AI: swap one word between two real titles, keep the ones Wikipedia has never heard of. */
async function mashups(r: Rand, titles: string[], want: number) {
  const content = (t: string) => t.split(" ").filter((w) => w.length >= 4 && !STOP.has(w.toLowerCase()) && /^[A-Za-z][a-z'-]*$/i.test(w));
  const real = new Set(titles);
  const cands = new Map<string, { title: string; from: string; with: string }>();
  for (let i = 0; i < want * 12 && cands.size < want * 2; i++) {
    const a = pick(r, titles);
    const b = pick(r, titles);
    const wa = content(a);
    const wb = content(b);
    if (a === b || a.split(" ").length < 2 || a.split(" ").length > 6 || !wa.length || !wb.length) continue;
    const from = pick(r, wa);
    let to = pick(r, wb);
    if (from[0] === from[0].toUpperCase()) to = to[0].toUpperCase() + to.slice(1);
    const title = a.split(" ").map((w) => (w === from ? to : w)).join(" ");
    if (title === a || real.has(title) || !okay(title) || cands.has(title)) continue;
    cands.set(title, { title, from: a, with: b });
  }
  const gone = await missingTitles([...cands.keys()]);
  return [...cands.values()].filter((c) => gone.has(c.title)).slice(0, want);
}

const viewsParams = { prop: "pageviews|pageimages|description|extracts", pvipdays: "30", piprop: "thumbnail", pithumbsize: "500", exintro: "1", explaintext: "1", exsentences: "2", exlimit: "20" };

/** Wikipedia's "Internet memes introduced in <year>" categories, with 30 days of pageviews. */
async function memePages(fromYear: number, toYear: number): Promise<Wiki[]> {
  const all = new Map<string, Wiki>();
  for (let y = toYear; y >= fromYear; y--) {
    const pages = await query({ generator: "categorymembers", gcmtitle: `Category:Internet memes introduced in ${y}`, gcmtype: "page", gcmlimit: "50", ...viewsParams }, 40).catch(() => []);
    for (const p of pages.map(fromPage)) {
      const text = `${p.title} ${p.description} ${p.extract.slice(0, 300)}`;
      if (p.views < 300 || !okay(text) || LOCAL.test(text) || /^List of/i.test(p.title)) continue;
      all.set(p.title, p);
    }
    console.info(`    memes ${y}: ${all.size} so far`);
  }
  return [...all.values()];
}

// Rabbit holes: a few of these are drawn every day. [category, what to call it]
const CATEGORIES: [string, string][] = [
  ["Cryptids", "Cryptids"], ["Lake monsters", "Lake monsters"], ["Sea monsters", "Sea monsters"], ["Dragons", "Dragons"], ["Mythological hybrids", "Mythical hybrids"],
  ["Urban legends", "Urban legends"], ["Ghost ships", "Ghost ships"], ["Internet hoaxes", "Internet hoaxes"], ["Hoaxes in science", "Science hoaxes"],
  ["Analog horror", "Analog horror"], ["Weird fiction", "Weird fiction"], ["Viral videos", "Viral videos"], ["Internet challenges", "Internet challenges"],
  ["Internet slang", "Internet slang"], ["Video game memes", "Gaming memes"], ["2010s fads and trends", "2010s fads"], ["2020s fads and trends", "2020s fads"],
  ["Optical illusions", "Optical illusions"], ["Cognitive biases", "Brain bugs"], ["Paradoxes", "Paradoxes"], ["Thought experiments", "Thought experiments"],
  ["Unsolved problems in physics", "Unsolved physics"], ["Phobias", "Phobias"], ["Superstitions", "Superstitions"], ["Constructed languages", "Made-up languages"],
  ["Fictional cats", "Fictional cats"], ["Fictional dogs", "Fictional dogs"], ["Fictional robots", "Robots"], ["Fictional artificial intelligences", "Fictional AIs"],
  ["Fictional swords", "Legendary swords"], ["Fictional ships", "Fictional ships"], ["Individual cats", "Famous cats"], ["Individual dogs", "Famous dogs"],
  ["Sanrio characters", "Sanrio"], ["Energy drinks", "Energy drinks"], ["Cola brands", "Colas"], ["Bubble tea brands", "Bubble tea"], ["Instant noodle brands", "Instant noodles"],
  ["Chocolate bars", "Chocolate bars"], ["Breakfast cereals", "Cereals"], ["Brand name confectionery", "Candy"], ["Sandwiches", "Sandwiches"],
  ["Fast-food chains of the United States", "Fast food"], ["Theme restaurants", "Theme restaurants"], ["Sneaker culture", "Sneakers"], ["Cat breeds", "Cat breeds"],
  ["Home video game consoles", "Consoles"], ["Handheld game consoles", "Handhelds"], ["Rhythm games", "Rhythm games"], ["Roguelike video games", "Roguelikes"],
  ["Soulslike video games", "Soulslikes"], ["Battle royale games", "Battle royales"], ["Fighting games", "Fighting games"], ["Retro-style video games", "Retro-style games"],
  ["Visual novels", "Visual novels"], ["Collectible card games", "Card games"], ["Isekai anime and manga", "Isekai"], ["Mecha anime and manga", "Mecha"],
  ["Magical girl anime and manga", "Magical girls"], ["Slice of life anime and manga", "Slice of life"], ["K-pop music groups", "K-pop groups"],
];

/** A handful of random categories, each from a random starting letter, with 30 days of views. */
async function topicPages(r: Rand, howMany: number): Promise<Wiki[]> {
  const out: Wiki[] = [];
  for (const [cat, label] of shuffle(r, CATEGORIES).slice(0, howMany)) {
    const start: Record<string, string> = r() < 0.5 ? {} : { gcmstartsortkeyprefix: pick(r, [..."ABCDEFGHIKLMNPRST"]) };
    const pages = await query({ generator: "categorymembers", gcmtitle: `Category:${cat}`, gcmtype: "page", gcmlimit: "40", ...start, ...viewsParams }, 6).catch(() => []);
    const got = pages
      .map(fromPage)
      .filter((p) => p.views >= 150 && p.extract.length > 60 && !/^List of/i.test(p.title) && okay(`${p.title} ${p.description} ${p.extract.slice(0, 300)}`) && !LOCAL.test(p.extract.slice(0, 300)))
      .map((p) => ({ ...p, group: label }));
    if (got.length >= 5) out.push(...got);
    console.info(`    ${label}: ${got.length}`);
  }
  return out;
}

// ---------- music ----------

// Three of these charts every day. India is left out on purpose: the game stays global.
const COUNTRIES: Record<string, string> = {
  us: "the US", gb: "the UK", ca: "Canada", au: "Australia", ie: "Ireland", nz: "New Zealand", jp: "Japan", kr: "Korea", ph: "the Philippines",
  id: "Indonesia", th: "Thailand", tw: "Taiwan", sg: "Singapore", br: "Brazil", mx: "Mexico", ar: "Argentina", co: "Colombia", fr: "France",
  de: "Germany", es: "Spain", it: "Italy", nl: "the Netherlands", se: "Sweden", pl: "Poland", ng: "Nigeria", za: "South Africa",
};

type Song = { name: string; artist: string; url: string; rank: number; img: string; country: string };

async function topSongs(r: Rand): Promise<Song[]> {
  const out: Song[] = [];
  for (const code of shuffle(r, Object.keys(COUNTRIES)).slice(0, 3)) {
    const d = await get(`https://rss.marketingtools.apple.com/api/v2/${code}/music/most-played/100/songs.json`).catch(() => null);
    const rows: any[] = d?.feed?.results || [];
    rows.forEach((x, i) =>
      out.push({
        name: String(x.name || ""),
        artist: String(x.artistName || ""),
        url: String(x.url || ""),
        rank: i + 1,
        img: String(x.artworkUrl100 || "").replace(/\/\d+x\d+bb\./, "/400x400bb."),
        country: COUNTRIES[code],
      }),
    );
    console.info(`    songs ${code}: ${rows.length}`);
  }
  return out.filter((s) => s.name && s.artist && !SKIP.test(`${s.name} ${s.artist}`));
}

type Artist = { name: string; fans: number; img: string; url: string; where: string };

/**
 * Everyone charting in today's three countries, with their Deezer fan count. (Deezer's own
 * artist charts depend on where the build runs, which turned up nursery-rhyme channels.)
 */
async function deezerArtists(r: Rand, songs: Song[]): Promise<Artist[]> {
  const who = new Map<string, string>();
  for (const s of songs) {
    const name = s.artist.split(/\s*(?:,|&| x | feat\.?| ft\.?| with )\s*/i)[0].trim();
    if (name && !who.has(name.toLowerCase())) who.set(name.toLowerCase(), s.country);
  }
  const out: Artist[] = [];
  for (const [name, country] of shuffle(r, [...who.entries()]).slice(0, 70)) {
    const d = await get(`https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=1`).catch(() => null);
    const a = d?.data?.[0];
    const img = String(a?.picture_xl || a?.picture_big || "");
    if (!a?.nb_fan || String(a.name).toLowerCase() !== name || !okay(a.name) || !img || /\/artist\/\//.test(img)) continue;
    out.push({ name: String(a.name), fans: Number(a.nb_fan), img, url: String(a.link || ""), where: `Charting in ${country}` });
  }
  return out;
}

// ---------- games ----------

type Game = { name: string; appid: number; peak: number; img: string; genres: string[]; text: string };

async function steamTop(limit: number): Promise<Game[]> {
  const d = await get("https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/");
  const ranks: { appid: number; peak_in_game: number }[] = d?.response?.ranks || [];
  const games: Game[] = [];
  for (const r of ranks.slice(0, limit)) {
    const info = await get(`https://store.steampowered.com/api/appdetails?appids=${r.appid}&filters=basic,genres`).catch(() => null);
    const data = info?.[r.appid]?.data;
    if (!data || data.type !== "game" || Number(data.required_age) >= 18 || SKIP.test(String(data.name))) continue;
    // Steam files tools like Wallpaper Engine as "games"; their genres give them away.
    const genres: string[] = (data.genres || []).map((g: { description: string }) => g.description);
    if (genres.some((g) => /utilit|software|design|animation|video production|audio production|photo editing|web publishing|education|sexual|nudity|gore/i.test(g))) continue;
    games.push({
      name: String(data.name),
      appid: r.appid,
      peak: r.peak_in_game,
      img: String(data.header_image || ""),
      genres: genres.filter((g) => !/free to play|early access|massively/i.test(g)).slice(0, 2),
      text: decode(String(data.short_description || "")),
    });
  }
  return games;
}

type Poke = { name: string; cm: number; types: string; img: string; url: string; text: string };

/** 40 random Pokémon out of all 1,025: height, type, artwork and a Pokédex line. */
async function pokemon(r: Rand, n: number): Promise<Poke[]> {
  const out: Poke[] = [];
  for (const id of shuffle(r, Array.from({ length: 1025 }, (_, i) => i + 1)).slice(0, n)) {
    const [p, s] = await Promise.all([get(`https://pokeapi.co/api/v2/pokemon/${id}`).catch(() => null), get(`https://pokeapi.co/api/v2/pokemon-species/${id}`).catch(() => null)]);
    if (!p || !s) continue;
    const name = String(s.names?.find((x: any) => x.language?.name === "en")?.name || p.name);
    const flavour = [...(s.flavor_text_entries || [])].reverse().find((x: any) => x.language?.name === "en")?.flavor_text || "";
    const text = String(flavour).replace(/[\f\n­]+/g, " ").replace(/\s+/g, " ").trim();
    const img = String(p.sprites?.other?.["official-artwork"]?.front_default || "");
    if (!img || !p.height || !okay(`${name} ${text}`)) continue;
    const types = (p.types || []).map((t: any) => cap(String(t.type?.name || ""))).join(", ");
    out.push({ name, cm: p.height * 10, types, img, url: `https://www.pokemon.com/us/pokedex/${s.name}`, text });
  }
  return out;
}

// ---------- anime ----------

type Anime = { title: string; genres: string[]; fans: number; url: string; img: string; text: string };
type Character = { name: string; fans: number; from: string; url: string; img: string; text: string };

const cleanAniList = (s: string) =>
  decode(
    s
      .replace(/~![\s\S]*?!~/g, " ") // spoilers
      .replace(/__[^_\n]{1,40}?(?::__|__:)[^\n]*/g, " ") // "__Height:__ 160 cm" lines
      .replace(/^[^.\n]{1,30}:[^\n]{0,60}$/gm, " ") // plain "Age: 17" lines
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[_*]{1,2}/g, "")
      .replace(/\(Source:[^)]*\)/gi, ""),
  );

/** AniList: this week's trending, two random pages of the 300 most popular, and a random page of fan-favourite characters. */
async function anilist(r: Rand): Promise<{ trending: Anime[]; all: Anime[]; characters: Character[] }> {
  const fields = `title { english romaji } genres popularity siteUrl coverImage { large } description(asHtml: false)`;
  const page = (alias: string, n: number, sort: string) => `${alias}: Page(page: ${n}, perPage: 50) { media(type: ANIME, sort: ${sort}, isAdult: false) { ${fields} } }`;
  const [pa, pb] = shuffle(r, [1, 2, 3, 4, 5, 6]);
  const pc = between(r, 1, 8);
  const chars = `c: Page(page: ${pc}, perPage: 50) { characters(sort: FAVOURITES_DESC) { name { full } favourites siteUrl image { large } description(asHtml: false) media(perPage: 1, sort: POPULARITY_DESC) { nodes { isAdult title { english romaji } } } } }`;
  const q = `{ ${page("t", 1, "TRENDING_DESC")} ${page("p1", pa, "POPULARITY_DESC")} ${page("p2", pb, "POPULARITY_DESC")} ${chars} }`;
  const d = await request("https://graphql.anilist.co", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ query: q }) });
  const clean = (list: any[]): Anime[] =>
    (list || [])
      .map((m) => ({
        title: String(m.title?.english || m.title?.romaji || ""),
        genres: (m.genres || []).map(String),
        fans: Number(m.popularity) || 0,
        url: String(m.siteUrl || ""),
        img: String(m.coverImage?.large || ""),
        text: firstSentences(cleanAniList(String(m.description || "")), 240),
      }))
      .filter((a) => a.title && a.fans > 0 && !a.genres.some((g: string) => /ecchi|hentai/i.test(g)) && okay(a.title));
  const trending = clean(d?.data?.t?.media);
  const seen = new Set<string>();
  const all = [...trending, ...clean(d?.data?.p1?.media), ...clean(d?.data?.p2?.media)].filter((a) => !seen.has(a.title) && seen.add(a.title));
  const characters: Character[] = (d?.data?.c?.characters || [])
    .map((c: any) => {
      const m = c.media?.nodes?.[0];
      return {
        name: String(c.name?.full || ""),
        fans: Number(c.favourites) || 0,
        from: String(m?.title?.english || m?.title?.romaji || ""),
        url: String(c.siteUrl || ""),
        img: String(c.image?.large || ""),
        text: firstSentences(cleanAniList(String(c.description || "")), 220),
        adult: Boolean(m?.isAdult),
      };
    })
    .filter((c: any) => c.name && c.fans && !c.adult && c.img && !/default\.jpg/.test(c.img) && okay(`${c.name} ${c.text}`));
  return { trending, all, characters };
}

// ---------- GitHub and books ----------

const GH_TOPICS = ["minecraft", "pokemon", "anime", "discord-bot", "emulator", "terminal", "wallpaper", "pixel-art", "roguelike", "speedrun", "neovim", "self-hosted", "privacy", "shaders", "creative-coding", "generative-art", "twitch", "youtube", "spotify", "godot", "chess", "retro", "synthesizer", "manga", "music", "game", "3d", "animation", "fonts", "chatbot"];

type Repo = { name: string; full: string; stars: number; desc: string; img: string; url: string; topic: string };

/** Three random GitHub topics, a random page of each. Keyless search allows 10 calls a minute. */
async function githubRepos(r: Rand): Promise<Repo[]> {
  const out: Repo[] = [];
  for (const topic of shuffle(r, GH_TOPICS).slice(0, 3)) {
    const q = encodeURIComponent(`topic:${topic} stars:>300`);
    const d = await request(`https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=40&page=${between(r, 1, 2)}`, { headers: { Accept: "application/vnd.github+json" } }).catch(() => null);
    for (const x of d?.items || []) {
      const desc = noEmoji(String(x.description || ""));
      if (!desc || NOT_LATIN.test(desc) || !okay(`${x.full_name} ${desc}`)) continue;
      out.push({ name: String(x.name), full: String(x.full_name), stars: Number(x.stargazers_count), desc: desc.length > 110 ? desc.slice(0, 107).replace(/\s+\S*$/, "") + "…" : desc, img: `${x.owner?.avatar_url}&s=400`, url: String(x.html_url), topic });
    }
    console.info(`    github ${topic}: ${d?.items?.length ?? 0}`);
  }
  return out;
}

type Book = { title: string; author: string; readers: number; img: string; url: string; shelf: string };

// Three of these shelves a day. Open Library's reader counts are its own logs, so they're solid;
// its publish years are not, which is why books are about readers.
const SHELVES: Record<string, string> = {
  fantasy: "Fantasy", horror: "Horror", science_fiction: "Sci-fi", romance: "Romance", mystery: "Mystery", thriller: "Thrillers",
  graphic_novels: "Graphic novels", young_adult_fiction: "YA", dystopias: "Dystopias", vampires: "Vampires", dragons: "Dragons",
  magic: "Magic", time_travel: "Time travel", ghosts: "Ghost stories", robots: "Robots", witches: "Witches", space_opera: "Space opera",
  cats: "Cats", humor: "Funny books", detective_and_mystery_stories: "Detectives", adventure_stories: "Adventure", mythology: "Mythology",
};

async function books(r: Rand): Promise<Book[]> {
  const out: Book[] = [];
  for (const key of shuffle(r, Object.keys(SHELVES)).slice(0, 3)) {
    const fields = "key,title,author_name,cover_i,readinglog_count";
    const d = await get(`https://openlibrary.org/search.json?q=subject_key:${key}&sort=readinglog&fields=${fields}&limit=30&page=${between(r, 1, 3)}`).catch(() => null);
    for (const w of d?.docs || []) {
      const title = String(w.title || "");
      if (!w.cover_i || !w.author_name?.[0] || !(w.readinglog_count > 20) || !okay(title) || NOT_LATIN.test(title)) continue;
      out.push({ title, author: String(w.author_name[0]), readers: Number(w.readinglog_count), img: `https://covers.openlibrary.org/b/id/${w.cover_i}-L.jpg`, url: `https://openlibrary.org${w.key}`, shelf: SHELVES[key] });
    }
    console.info(`    books ${key}: ${d?.docs?.length ?? 0}`);
  }
  return out;
}

// ---------- the daily fake for "Real or cap" ----------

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
      if (words < 2 || words > 9 || blurb.length < 20 || blurb.length > 220 || !okay(`${title} ${blurb}`)) continue;
      if (!(await missingTitles([title])).has(title)) continue; // turned out to be real
      return { title, blurb };
    } catch (e) {
      console.warn(`  AI fake with ${model} failed: ${(e as Error).message}`);
    }
  }
  return null;
}

// ---------- fetching everything once ----------

async function attempt<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    console.warn(`  ${name} unavailable: ${(e as Error).message}`);
    return null;
  }
}

type Sources = {
  read: { day: string; items: Wiki[] } | null;
  week: Wiki[];
  songs: Song[];
  artists: Artist[];
  games: Game[];
  pokemon: Poke[];
  anime: Anime[];
  trending: Anime[];
  characters: Character[];
  topics: Wiki[];
  repos: Repo[];
  books: Book[];
  oddities: Wiki[];
  fakes: { title: string; from: string; with: string }[];
};

async function fetchSources(date: string): Promise<Sources> {
  const r = rng(`diggsy:pools:${date}`);
  const say = (what: string, n: number) => console.info(`  ${what}: ${n}`);
  const read = await mostRead(date);
  say(`most-read (${read?.day ?? "?"})`, read?.items.length ?? 0);
  const week = (await attempt("Most-read week", () => mostReadWeek(date))) || [];
  say("most-read week", week.length);
  const songs = (await attempt("Apple Music", () => topSongs(r))) || [];
  say("songs", songs.length);
  const artists = (await attempt("Deezer", () => deezerArtists(r, songs))) || [];
  say("artists", artists.length);
  const ani = await attempt("AniList", () => anilist(r));
  say("anime", ani?.all.length ?? 0);
  say("characters", ani?.characters.length ?? 0);
  const games = (await attempt("Steam", () => steamTop(100))) || [];
  say("games", games.length);
  const poke = (await attempt("PokéAPI", () => pokemon(r, 40))) || [];
  say("pokemon", poke.length);
  const topics = (await attempt("Categories", () => topicPages(r, 8))) || [];
  say("topics", topics.length);
  const repos = (await attempt("GitHub", () => githubRepos(r))) || [];
  say("repos", repos.length);
  const shelf = (await attempt("Open Library", () => books(r))) || [];
  say("books", shelf.length);
  const titles = await unusualTitles();
  const oddities = (await wikiDetails(shuffle(r, titles).slice(0, 360))).filter((o) => !/^List of/i.test(o.title) && okay(`${o.title} ${o.extract}`) && o.extract.length > 60);
  say(`oddities (of ${titles.length})`, oddities.length);
  const fakes = await mashups(r, titles, 90);
  say("fakes", fakes.length);
  return { read, week, songs, artists, games, pokemon: poke, anime: ani?.all || [], trending: ani?.trending || [], characters: ani?.characters || [], topics, repos, books: shelf, oddities, fakes };
}

// ---------- pools ----------

async function writePool(id: PoolId, items: Item[], min = 12) {
  if (items.length < min) {
    console.warn(`  pool ${id}: only ${items.length} items, keeping the old file`);
    return;
  }
  const clean = items.map((i) => ({ ...i, title: noEmoji(i.title), sub: noEmoji(i.sub), text: i.text ? noEmoji(i.text) : undefined })).filter((i) => i.title);
  const pool: Pool = { id, builtAt: new Date().toISOString(), items: clean };
  await writeFile(new URL(`${id}.json`, POOLS), JSON.stringify(pool));
  console.info(`  pool ${id}: ${items.length}`);
}

async function readPool(id: PoolId): Promise<Pool | null> {
  try {
    return JSON.parse(await readFile(new URL(`${id}.json`, POOLS), "utf8"));
  } catch {
    return null;
  }
}

const wikiItem = (w: Wiki): Item => ({ title: shortTitle(w.title), sub: cap(w.description), value: w.views, link: w.link, img: w.img, text: firstSentences(w.extract, 260), group: w.group });
const gameItem = (g: Game): Item => ({ title: g.name, sub: g.genres.join(", ") || "Game", value: g.peak, link: `https://store.steampowered.com/app/${g.appid}/`, img: g.img, text: g.text });
const pokeItem = (p: Poke): Item => ({ title: p.name, sub: `${p.types} type`, value: p.cm, link: p.url, img: p.img, text: p.text });
const songItem = (s: Song): Item => ({ title: s.name, sub: s.artist, value: s.rank, link: s.url, img: s.img, group: s.country });
const artistItem = (a: Artist): Item => ({ title: a.name, sub: a.where, value: a.fans, link: a.url, img: a.img });
const animeItem = (a: Anime): Item => ({ title: a.title, sub: `${a.genres.slice(0, 3).join(", ")} anime`, value: a.fans, link: a.url, img: a.img, text: a.text });
const charItem = (c: Character): Item => ({ title: c.name, sub: c.from, value: c.fans, link: c.url, img: c.img, text: c.text || undefined });
const repoItem = (x: Repo): Item => ({ title: x.name, sub: x.desc, value: x.stars, link: x.url, img: x.img, group: x.topic });
const bookItem = (b: Book): Item => ({ title: b.title, sub: b.author, value: b.readers, link: b.url, img: b.img, group: b.shelf });

async function writePools(src: Sources, date: string) {
  await mkdir(POOLS, { recursive: true });
  await writePool("games", src.games.map(gameItem));
  await writePool("pokemon", src.pokemon.map(pokeItem));
  await writePool("music", src.songs.map(songItem));
  await writePool("artists", src.artists.map(artistItem));
  await writePool("anime", src.anime.map(animeItem));
  await writePool("characters", src.characters.map(charItem));
  await writePool("wiki", src.week.map(wikiItem));
  await writePool("topics", src.topics.map(wikiItem));
  await writePool("repos", src.repos.map(repoItem));
  await writePool("books", src.books.map(bookItem));
  await writePool(
    "oddities",
    [...src.oddities.map((o) => ({ ...wikiItem(o), real: true })), ...src.fakes.map((f) => ({ title: f.title, sub: "", value: 0, link: "", real: false }))],
    40,
  );
  // Memes move slowly and cost ~150 calls: refresh them once a week.
  const old = await readPool("memes");
  const age = old ? (Date.parse(`${date}T12:00:00Z`) - Date.parse(old.builtAt)) / 86400e3 : Infinity;
  if (age < 6 && !flag("fresh-memes")) console.info(`  pool memes: kept (${age.toFixed(1)} days old)`);
  else {
    const year = Number(date.slice(0, 4));
    const memes = (await attempt("Memes", () => memePages(year - 12, year))) || [];
    await writePool("memes", memes.sort((a, b) => b.views - a.views).slice(0, 260).map(wikiItem), 30);
  }
}

// ---------- the Daily Dig's rounds ----------

type HolOpts = { label: string; icon: string; prompt: string; unit: string };

/** Two random items whose numbers are close enough to be a real question, far enough that rounding can't decide it. */
function holRound(r: Rand, items: Card[], used: Set<string>, o: HolOpts): Round | null {
  const free = shuffle(r, items.filter((t) => !used.has(t.title) && t.value > 0)).slice(0, 18);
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
      return { kind: "hol", label: o.label, icon: o.icon, prompt: o.prompt, a: x, b: y, unit: o.unit };
    }
  }
  return null;
}

const asCard = (i: Item): Card => ({ title: i.title, sub: i.sub, value: i.value, link: i.link, img: i.img });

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
  for (const t of shuffle(r, wiki.filter((p) => !used.has(p.title)))) {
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
    return { kind: "what", label: "Trending", icon: "crown", prompt: "What is it?", title: name, options: shuffled.map(cap), answer: shuffled.indexOf(answer), extract: firstSentences(t.extract), link: t.link, img: t.img, blur: true };
  }
  return null;
}

const mainArtist = (a: string) => a.split(/\s*(?:,|&| and | x | feat\.?| ft\.?)\s*/i)[0].trim().toLowerCase();
const songTitle = (name: string) => name.replace(/\s*[([].*?[)\]]/g, "").trim();

/** "Who's behind it?": a song from one random country's chart and four artists from that chart. */
function musicRound(r: Rand, all: Song[]): Round | null {
  for (const country of shuffle(r, [...new Set(all.map((s) => s.country))])) {
    const songs = all.filter((s) => s.country === country);
    for (const s of shuffle(r, songs.slice(0, 50))) {
      const title = songTitle(s.name);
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
        label: `Big in ${country}`,
        icon: "vinyl",
        prompt: "Who's behind it?",
        title: `“${title}”`,
        options: shuffled,
        answer: shuffled.indexOf(s.artist),
        extract: `“${s.name}” by ${s.artist}. #${s.rank} in ${country} right now.`,
        link: s.url,
        img: s.img,
        blur: true,
      };
    }
  }
  return null;
}

async function realFakeRound(r: Rand, oddities: Wiki[], fakes: Sources["fakes"]): Promise<Round | null> {
  const real = oddities[0];
  if (!real) return null;
  const base = { kind: "realfake" as const, label: "Real or cap", icon: "cap", prompt: "Real Wikipedia article, or cap?" };
  if (r() < 0.5) {
    const fake = await aiFake(oddities.slice(1, 5));
    if (fake) return { ...base, title: fake.title, blurb: fake.blurb, real: false, reveal: "Cap. Made up." };
    if (fakes.length) return { ...base, title: pick(r, fakes).title, blurb: "", real: false, reveal: "Cap. Made up." };
  }
  return { ...base, title: real.title, blurb: process.env.GROQ_API_KEY ? firstSentences(real.extract, 160) : "", real: true, reveal: `Real. ${firstSentences(real.extract)}`, link: real.link, img: real.img };
}

function guessRound(r: Rand, items: Item[], o: { label: string; icon: string; prompt: string; unit: string }): Round | null {
  const it = pick(r, items.filter((i) => i.value > 0 && i.img));
  if (!it) return null;
  return { kind: "guess", label: o.label, icon: o.icon, prompt: o.prompt, title: it.title, answer: it.value, unit: o.unit, link: it.link, img: it.img };
}

// ---------- the Daily Dig ----------

async function buildDig(date: string, n: number, src: Sources): Promise<Dig> {
  const r = rng(`diggsy:${date}`);
  const used = new Set<string>();
  const wiki = src.read?.items || [];
  const oddities = shuffle(r, src.oddities).slice(0, 12);
  const memes = (await readPool("memes"))?.items || [];
  const byGroup = new Map<string, Wiki[]>();
  for (const t of src.topics) if (t.group) byGroup.set(t.group, [...(byGroup.get(t.group) || []), t]);
  const groups = [...byGroup.entries()].filter(([, l]) => l.length >= 5);

  // Fifteen kinds of round. The date's seed shuffles them and the first five that work make the Dig.
  const recipes: [string, () => Round | null | Promise<Round | null>][] = [
    ["wiki:hol", () => holRound(r, wiki.map((w) => asCard(wikiItem(w))), used, { label: "Trending", icon: "crown", prompt: "Which got more reads yesterday?", unit: "reads" })],
    ["wiki:what", () => (wiki.length >= 6 ? whatRound(r, wiki, used, oddities) : null)],
    ["music", () => musicRound(r, src.songs)],
    ["odd", () => realFakeRound(r, oddities, src.fakes)],
    ["steam:guess", () => guessRound(r, src.games.map(gameItem), { label: "Steam", icon: "gamepad", prompt: "How many were playing at once yesterday?", unit: "players" })],
    ["steam:hol", () => holRound(r, src.games.map((g) => asCard(gameItem(g))), used, { label: "Steam", icon: "gamepad", prompt: "Which had more players yesterday?", unit: "players" })],
    ["anime", () => holRound(r, (src.trending.length >= 8 ? src.trending : src.anime).map((a) => asCard(animeItem(a))), used, { label: "Anime", icon: "onigiri", prompt: "Which has more fans?", unit: "fans" })],
    ["chars", () => holRound(r, src.characters.map((c) => asCard(charItem(c))), used, { label: "Characters", icon: "star", prompt: "Who has more fans?", unit: "fans" })],
    ["artists", () => holRound(r, src.artists.map((a) => asCard(artistItem(a))), used, { label: "Artists", icon: "mic", prompt: "Who has more fans?", unit: "fans" })],
    ["poke:hol", () => holRound(r, src.pokemon.map((p) => asCard(pokeItem(p))), used, { label: "Pokémon", icon: "ruler", prompt: "Which is taller?", unit: "cm" })],
    ["poke:guess", () => guessRound(r, src.pokemon.map(pokeItem), { label: "Pokémon", icon: "ruler", prompt: "How tall is it, in cm?", unit: "cm" })],
    ["repos", () => holRound(r, src.repos.map((x) => asCard(repoItem(x))), used, { label: "GitHub", icon: "branch", prompt: "Which repo has more stars?", unit: "stars" })],
    ["books", () => holRound(r, src.books.map((b) => asCard(bookItem(b))), used, { label: "Books", icon: "book", prompt: "Which book has more readers?", unit: "readers" })],
    ["memes", () => holRound(r, memes.map(asCard), used, { label: "Memes", icon: "shades", prompt: "Which meme got more views this month?", unit: "views" })],
    [
      "topics",
      () => {
        if (!groups.length) return null;
        const [g, list] = pick(r, groups);
        return holRound(r, list.map((t) => asCard(wikiItem(t))), used, { label: g, icon: "compass", prompt: "Which got more views this month?", unit: "views" });
      },
    ],
  ];

  const rounds: Round[] = [];
  const families = new Set<string>();
  let hols = 0;
  for (const [id, make] of shuffle(r, recipes)) {
    if (rounds.length >= 5) break;
    const family = id.split(":")[0];
    if (families.has(family)) continue;
    const round = await make();
    if (!round || (round.kind === "hol" && hols >= 3)) continue;
    if (round.kind === "hol") hols += 1;
    families.add(family);
    rounds.push(round);
  }
  if (rounds.length < 5) throw new Error(`Only ${rounds.length} rounds could be built`);

  // The rabbit hole: a random oddity that isn't in the rounds, with a picture if possible.
  const taken = new Set(rounds.map((x) => ("title" in x ? x.title : "")));
  const rest = oddities.filter((o) => !taken.has(o.title));
  const hole = rest.find((o) => o.img) || rest[0] || oddities[0];
  return {
    n,
    date,
    dataDate: src.read?.day || addDays(date, -1),
    rounds,
    hole: { title: hole.title, extract: hole.extract, link: hole.link, img: hole.img } satisfies Hole,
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
  const wantDig = !flag("pools-only") && (!same || flag("force") || flag("dry"));

  console.info(`Fetching the internet for ${date}`);
  const src = await fetchSources(date);
  if (!flag("dry")) await writePools(src, date);

  if (!wantDig) {
    if (same) console.info(`Dig #${same.n} for ${date} already exists. Use --force to rebuild it.`);
    return;
  }
  const n = same?.n ?? Math.max(0, ...digs.map((d) => d.n)) + 1;
  console.info(`Building Dig #${n} for ${date}`);
  const dig = await buildDig(date, n, src);
  for (const [i, x] of dig.rounds.entries()) console.info(`  ${i + 1}. ${x.label}: ${x.kind === "hol" ? `${x.a.title} (${x.a.value}) vs ${x.b.title} (${x.b.value})` : x.title}`);
  console.info(`  rabbit hole: ${dig.hole.title}`);
  if (flag("dry")) return void console.log(JSON.stringify(dig, null, 2));
  await writeFile(new URL(`${n}.json`, DIR), JSON.stringify(dig, null, 2) + "\n");
  console.info(`Saved data/digs/${n}.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
