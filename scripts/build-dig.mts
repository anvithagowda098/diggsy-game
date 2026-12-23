// Fetches the day's internet from free, keyless sources and writes:
//   public/pools/<id>.json   pools for the endless lanes and the Scroll feed
//   data/digs/<n>.json       the Daily Dig (five rounds, same for everyone), made before it goes live
//   data/engine/             the content engine's reserve, memory and AI allowance (scripts/engine)
// Runs by itself twice a day in GitHub Actions.
//
//   npm run dig                        fresh pools, new questions, and every Dig due in the next 36 hours
//   npm run dig -- --if-needed         the same, unless the other run today already did it
//   npm run dig -- --date 2026-12-09   a given day
//   npm run dig -- --force             rebuild a Dig that already exists
//   npm run dig -- --dry               print the Dig, write nothing
//   npm run dig -- --pools-only        refresh the feed, questions and pools; leave the Dig alone
//   npm run dig -- --engine-only       find, write and check questions for the reserve, nothing else
//   npm run dig -- --fresh-memes       refetch the meme pool even if it is under a week old
//
//   public/feed/<id>.json    the Scroll feed (scripts/feed.mts)
//   public/qs/<genre>.json   questions for the Dig, the lanes and pop quizzes (scripts/quiz.mts)
//
// Nothing here follows a fixed pattern. Each day draws, at random: music charts
// from three countries, random pages of AniList, 40 random Pokémon, three GitHub
// topics, three Wikipedia categories per genre, newsletters, channels and trend
// lists, and the Dig's five genres. The seed is the date, so everyone gets the
// same Dig. Answer keys come from data; AI only rewords myths, and is checked.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import type { Dig, Item, Pool, PoolId } from "../src/types.ts";
import { buildFeed, type FeedData } from "./feed.mts";
import { buildCulture } from "./culture.mts";
import { addQuestions, buildQuestions } from "./quiz.mts";
import { buildDig, daysToBuild } from "./dig.mts";
import { closeEngine, lowOn, openEngine, questionsFor, restock } from "./engine/index.mts";
import { LOCAL, POP, SKIP, okay } from "../src/filters.ts";
import { UA, addDays, attempt, between, cap, chunks, decode, firstSentences, fromPage, get, istToday, noEmoji, NOT_LATIN, pick, query, request, rng, shortTitle, shuffle, sleep, viewsParams, wikiDetails, wikiLink, type Rand, type Wiki } from "./lib.mts";

const DIR = new URL("../data/digs/", import.meta.url);
const POOLS = new URL("../public/pools/", import.meta.url);
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};




/** Intro, short description and picture for up to 20 titles per call. */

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

// ---------- fetching everything once ----------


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
  repos: Repo[];
  books: Book[];
  oddities: Wiki[];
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
  const repos = (await attempt("GitHub", () => githubRepos(r))) || [];
  say("repos", repos.length);
  const shelf = (await attempt("Open Library", () => books(r))) || [];
  say("books", shelf.length);
  const titles = await unusualTitles();
  const oddities = (await wikiDetails(shuffle(r, titles).slice(0, 360))).filter((o) => !/^List of/i.test(o.title) && okay(`${o.title} ${o.extract}`) && o.extract.length > 60);
  say(`oddities (of ${titles.length})`, oddities.length);
  return { read, week, songs, artists, games, pokemon: poke, anime: ani?.all || [], trending: ani?.trending || [], characters: ani?.characters || [], repos, books: shelf, oddities };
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
  await writePool("repos", src.repos.map(repoItem));
  await writePool("books", src.books.map(bookItem));
  await writePool("oddities", src.oddities.map((o) => ({ ...wikiItem(o), real: true })), 40);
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

async function existing(): Promise<Dig[]> {
  await mkdir(DIR, { recursive: true });
  const files = (await readdir(DIR)).filter((f) => /^\d+\.json$/.test(f));
  return Promise.all(files.map(async (f) => JSON.parse(await readFile(new URL(f, DIR), "utf8")) as Dig));
}

async function main() {
  const now = new Date();
  const date = opt("date") || istToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Bad --date ${date}`);
  const digs = (await existing()).sort((a, b) => a.n - b.n);
  const same = digs.find((d) => d.date === date);
  // Which Digs to build: a given day, or every one that should be waiting by now.
  const days = flag("pools-only") ? [] : opt("date") ? (!same || flag("force") || flag("dry") ? [date] : []) : daysToBuild(now, digs.map((d) => d.date));

  const engine = await openEngine(date, digs.filter((d) => !days.includes(d.date)));
  // The job runs twice a day so that a late or failed run doesn't matter. If the other one has
  // already done today's work, there's nothing to do.
  if (flag("if-needed") && !days.length && !lowOn(engine)) {
    console.info("The next Digs are ready and the reserve is full. Nothing to do.");
    return;
  }

  if (flag("engine-only")) {
    await restock(engine);
    await closeEngine(engine);
    return;
  }

  console.info(`Fetching the internet for ${date}`);
  const src = await fetchSources(date);
  if (!flag("dry")) await writePools(src, date);
  console.info("Building the Scroll feed");
  const data = await buildFeed(date, rng(`diggsy:feed:${date}`), !flag("dry"));
  console.info("Building the culture half");
  const culture = await buildCulture(date, rng(`diggsy:culture:${date}`), !flag("dry"));
  // The engine writes first, so it gets first use of the AI's daily share.
  await attempt("The content engine", () => restock(engine));
  console.info("Building questions");
  const qs = await buildQuestions(date, rng(`diggsy:qs:${date}`), data, !flag("dry"));

  if (!days.length && opt("date") && same) console.info(`Dig #${same.n} for ${date} already exists. Use --force to rebuild it.`);
  for (const day of days) {
    const n = digs.find((d) => d.date === day)?.n ?? Math.max(0, ...digs.map((d) => d.n)) + 1;
    console.info(`Building Dig #${n} for ${day}`);
    const before = digs.filter((d) => d.date < day);
    const dig = buildDig(day, n, data, qs, src.read?.day || addDays(date, -1), questionsFor(engine, before, day), engine.memory, culture);
    for (const [i, x] of dig.rounds.entries()) if (x.kind === "quiz") console.info(`  ${i + 1}. ${x.q.tag || x.q.g} / ${x.q.f}: ${x.q.prompt} ${x.q.clue || ""} [${x.q.opts[x.q.answer].t}]`);
    console.info(`  rabbit hole: ${dig.hole.title}`);
    if (flag("dry")) {
      console.log(JSON.stringify(dig, null, 2));
      continue;
    }
    await writeFile(new URL(`${n}.json`, DIR), JSON.stringify(dig, null, 2) + "\n");
    console.info(`Saved data/digs/${n}.json`);
    const old = digs.findIndex((d) => d.n === n);
    if (old >= 0) digs[old] = dig;
    else digs.push(dig);
  }
  if (!flag("dry")) await addQuestions(await closeEngine(engine));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
