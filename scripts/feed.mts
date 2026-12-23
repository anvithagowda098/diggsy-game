// The Scroll feed: an internet encyclopedia that refreshes every day.
// Writes public/feed/<id>.json. Every post has a kicker, a title, a short
// explanation and at least one link to read more. Sources are official, free
// and keyless: RSS and Atom feeds, Wikipedia, Wikimedia, Hacker News, Bluesky,
// Mastodon, Google Trends, YouTube channel feeds and the Cleveland Museum of Art.
// Reddit, X and Instagram have no open feed, so their trends arrive through the
// newsletters that cover them (Garbage Day, Embedded, Today in Tabs).

import { mkdir, writeFile } from "node:fs/promises";
import type { Feed, FeedId, Genre, Link, Post } from "../src/types.ts";
import { calm, NOT_LATIN, addDays, cap, chunks, decode, firstSentences, get, noEmoji, okay, pick, query, shortTitle, shuffle, text, wikiDetails, wikiLink, type Rand } from "./lib.mts";
import { LOCAL, SPORTY } from "../src/filters.ts";

const FEED = new URL("../public/feed/", import.meta.url);

// ---------- what each part of the feed draws from ----------

/** Wikipedia categories by genre: [category, what to call it]. A few are drawn each day. */
export const CATS: Record<string, [string, string][]> = {
  space: [
    ["Black holes", "Black holes"], ["Hypothetical astronomical objects", "Hypothetical space objects"], ["Unsolved problems in astronomy", "Unsolved in astronomy"],
    ["Rogue planets", "Rogue planets"], ["Pulsars", "Pulsars"], ["Supernovae", "Supernovae"], ["Nebulae", "Nebulae"], ["Comets", "Comets"], ["Dwarf planets", "Dwarf planets"],
    ["Moons of Saturn", "Moons of Saturn"], ["Hypothetical planets", "Hypothetical planets"], ["Meteorites", "Meteorites"], ["Impact craters", "Impact craters"],
  ],
  physics: [
    ["Unsolved problems in physics", "Unsolved in physics"], ["Physical paradoxes", "Physics paradoxes"], ["Thought experiments in physics", "Thought experiments"],
    ["Optical phenomena", "Optical phenomena"], ["Perpetual motion", "Perpetual motion"], ["Hypothetical particles", "Hypothetical particles"], ["Exotic matter", "Exotic matter"],
    ["Atmospheric optical phenomena", "Sky optics"], ["Units of measurement", "Units"],
  ],
  life: [
    ["Extremophiles", "Extremophiles"], ["Carnivorous plants", "Carnivorous plants"], ["Animal intelligence", "Animal intelligence"], ["Animal communication", "Animal communication"],
    ["Mimicry", "Mimicry"], ["Bioluminescence", "Bioluminescence"], ["Fungi", "Fungi"], ["Hybrid animals", "Hybrid animals"], ["Plant intelligence", "Plant intelligence"],
    ["Microorganisms", "Microbes"], ["Tardigrades", "Tardigrades"], ["Feral animals", "Feral animals"], ["Venomous animals", "Venomous animals"], ["Parasites of humans", "Human parasites"],
  ],
  brain: [
    ["Cognitive biases", "Cognitive biases"], ["Optical illusions", "Optical illusions"], ["Auditory illusions", "Auditory illusions"], ["Memory biases", "Memory biases"],
    ["Fallacies", "Fallacies"], ["Psychological effects", "Psychological effects"], ["Psychology experiments", "Psychology experiments"], ["Phobias", "Phobias"],
    ["Dreams", "Dreams"], ["Sleep", "Sleep"], ["Unsolved problems in neuroscience", "Unsolved in neuroscience"], ["Impossible objects", "Impossible objects"],
  ],
  maths: [
    ["Paradoxes", "Paradoxes"], ["Mathematical paradoxes", "Maths paradoxes"], ["Unsolved problems in mathematics", "Unsolved in maths"], ["Mathematical constants", "Constants"],
    ["Integer sequences", "Integer sequences"], ["Classical ciphers", "Ciphers"], ["Recreational mathematics", "Recreational maths"], ["Large numbers", "Large numbers"],
    ["Fractals", "Fractals"], ["Mathematical games", "Maths games"], ["Game theory", "Game theory"], ["Cellular automata", "Cellular automata"], ["Steganography", "Steganography"],
  ],
  tech: [
    ["Computer worms", "Computer worms"], ["Esoteric programming languages", "Esoteric languages"], ["Software bugs", "Famous bugs"], ["Hacker groups", "Hacker groups"],
    ["Early computers", "Early computers"], ["Demoscene", "Demoscene"], ["Internet culture", "Internet culture"], ["Unsolved problems in computer science", "Unsolved in CS"],
    ["Internet properties established in 1998", "Born online in 1998"], ["Internet properties established in 2004", "Born online in 2004"], ["Cryptography", "Cryptography"],
  ],
  games: [
    ["Abstract strategy games", "Strategy games"], ["Board games", "Board games"], ["Chess variants", "Chess variants"], ["Mechanical puzzles", "Mechanical puzzles"],
    ["Lost video games", "Lost games"], ["Video game hoaxes", "Game hoaxes"], ["Speedrunning", "Speedrunning"], ["Rhythm games", "Rhythm games"],
    ["Roguelike video games", "Roguelikes"], ["Visual novels", "Visual novels"], ["Collectible card games", "Card games"], ["Handheld game consoles", "Handhelds"],
  ],
  music: [
    ["Experimental musical instruments", "Strange instruments"], ["Electronic musical instruments", "Electronic instruments"], ["Vocaloids", "Vocaloids"],
    ["Unfinished albums", "Unfinished albums"], ["Sound effects", "Sound effects"], ["Musical scales", "Scales"], ["Music theory", "Music theory"], ["Musical tuning", "Tuning"],
  ],
  stories: [
    ["Weird fiction", "Weird fiction"], ["Analog horror", "Analog horror"], ["Fictional languages", "Fictional languages"], ["Fictional robots", "Fictional robots"],
    ["Fictional artificial intelligences", "Fictional AIs"], ["Fictional cats", "Fictional cats"], ["Unfinished novels", "Unfinished novels"], ["Isekai anime and manga", "Isekai"],
    ["Mecha anime and manga", "Mecha"], ["Mythological hybrids", "Mythical hybrids"], ["Fictional swords", "Legendary swords"], ["Magical girl anime and manga", "Magical girls"],
  ],
  words: [
    ["Internet slang", "Internet slang"], ["Constructed languages", "Made-up languages"], ["Neologisms", "New words"], ["Eponyms", "Eponyms"], ["Palindromes", "Palindromes"],
    ["Undeciphered writing systems", "Undeciphered scripts"], ["Whistled languages", "Whistled languages"], ["Typefaces", "Typefaces"],
  ],
  history: [
    ["Ghost ships", "Ghost ships"], ["Hoaxes", "Hoaxes"], ["Ancient inventions", "Ancient inventions"], ["Obsolete occupations", "Obsolete jobs"], ["Lost works", "Lost works"],
    ["Lost inventions", "Lost inventions"], ["Calendars", "Calendars"], ["Obsolete units of measurement", "Obsolete units"], ["Chinese inventions", "Chinese inventions"],
    ["Ancient Egyptian technology", "Ancient Egyptian tech"], ["Pirates", "Pirates"], ["Megaprojects", "Megaprojects"], ["Pigments", "Pigments"], ["Origami", "Origami"],
  ],
  maps: [
    ["Enclaves and exclaves", "Enclaves and exclaves"], ["Micronations", "Micronations"], ["Phantom islands", "Phantom islands"], ["Border tripoints", "Tripoints"],
    ["Artificial islands", "Artificial islands"], ["Extreme points of Earth", "Extreme points"], ["Underground cities", "Underground cities"], ["Time zones", "Time zones"],
    ["Map projections", "Map projections"], ["Volcanoes", "Volcanoes"], ["Caves", "Caves"], ["Sinkholes", "Sinkholes"], ["Weather lore", "Weather lore"], ["Clouds", "Clouds"],
  ],
  weird: [
    ["Cryptids", "Cryptids"], ["Urban legends", "Urban legends"], ["Lake monsters", "Lake monsters"], ["Superstitions", "Superstitions"], ["Internet hoaxes", "Internet hoaxes"],
    ["Hoaxes in science", "Science hoaxes"], ["Internet memes", "Memes"], ["Viral videos", "Viral videos"], ["Fermented foods", "Fermented foods"], ["Theme restaurants", "Theme restaurants"],
    ["Energy drinks", "Energy drinks"], ["Instant noodle brands", "Instant noodles"],
  ],
};

/** Deep reads: science, ideas, history, design. */
const READS: [string, string][] = [
  ["Quanta", "https://api.quantamagazine.org/feed/"], ["Nautilus", "https://nautil.us/feed/"], ["Atlas Obscura", "https://www.atlasobscura.com/feeds/latest"],
  ["Public Domain Review", "https://publicdomainreview.org/rss.xml"], ["Damn Interesting", "https://www.damninteresting.com/feed/"], ["Open Culture", "https://www.openculture.com/feed"],
  ["Hackaday", "https://hackaday.com/blog/feed/"], ["The Pudding", "https://pudding.cool/rss.xml"], ["Big Think", "https://bigthink.com/feed/"],
  ["Aeon", "https://aeon.co/feed.rss"], ["Psyche", "https://psyche.co/feed"],
  ["Futility Closet", "https://futilitycloset.com/feed/"], ["ScienceAlert", "https://www.sciencealert.com/feed"], ["Live Science", "https://www.livescience.com/feeds/all"],
  ["New Scientist", "https://www.newscientist.com/feed/home/"], ["Science News", "https://www.sciencenews.org/feed"], ["Phys.org", "https://phys.org/rss-feed/breaking/"],
  ["Ars Technica", "https://arstechnica.com/science/feed/"], ["Smithsonian", "https://www.smithsonianmag.com/rss/latest_articles/"], ["Mental Floss", "https://www.mentalfloss.com/rss.xml"],
  ["99% Invisible", "https://99percentinvisible.org/feed/"], ["Noema", "https://www.noemamag.com/feed/"], ["Lit Hub", "https://lithub.com/feed/"],
  ["Our World in Data", "https://ourworldindata.org/atom.xml"], ["Construction Physics", "https://www.construction-physics.com/feed"], ["Works in Progress", "https://www.worksinprogress.news/feed"],
  ["Experimental History", "https://www.experimental-history.com/feed"], ["Astral Codex Ten", "https://www.astralcodexten.com/feed"], ["Gwern", "https://www.gwern.net/rss"],
  ["Language Log", "https://languagelog.ldc.upenn.edu/nll/?feed=rss2"], ["Low-tech Magazine", "https://www.lowtechmagazine.com/feeds/all.atom.xml"],
  ["Marginal Revolution", "https://marginalrevolution.com/feed"], ["Simon Willison", "https://simonwillison.net/atom/everything/"], ["xkcd", "https://xkcd.com/atom.xml"],
  ["NASA", "https://www.nasa.gov/feeds/iotd-feed/"], ["Dezeen", "https://www.dezeen.com/feed/"], ["The Conversation", "https://theconversation.com/global/articles.atom"],
  ["MIT Technology Review", "https://www.technologyreview.com/feed/"], ["404 Media", "https://www.404media.co/rss/"], ["Rest of World", "https://restofworld.org/feed/latest"], ["Not Boring", "https://www.notboring.co/feed"], ["The Verge", "https://www.theverge.com/rss/index.xml"],
  ["Wired Science", "https://www.wired.com/feed/category/science/latest/rss"],
];

/** YouTube channels that explain things well. Their public RSS feeds need no key. */
const CHANNELS: [string, string][] = [
  ["Veritasium", "UCHnyfMqiRRG1u-2MsSQLbXA"], ["Kurzgesagt", "UCsXVk37bltHxD1rDPwtNM8Q"], ["Vsauce", "UC6nSFpj9HTCZ5t-N3Rm3-HA"], ["3Blue1Brown", "UCYO_jab_esuFRV4b17AJtAw"],
  ["Numberphile", "UCoxcjq-8xIDTYp3uz647V5A"], ["CGP Grey", "UC2C_jShtL725hvbm1arSV9w"], ["Tom Scott", "UCBa659QWEk1AI4Tg--mrJ2A"], ["Technology Connections", "UCy0tKL1T7wFoYcxCe0xjN6Q"],
  ["Steve Mould", "UCEIwxahdLz7bap-VDs9h35A"], ["Wendover Productions", "UC9RM-iSvTu1uPJb8X5yp3EQ"], ["Half as Interesting", "UCuCkxoKLYO_EQ2GeFtbM_bw"], ["Mark Rober", "UCY1kMZp36IQSyNx_9h4mpCg"],
  ["Real Engineering", "UCR1IuLEqb6UEA_zQ81kwXfg"], ["Stand-up Maths", "UCSju5G2aFaWMqn-_0YBtq5A"], ["The Coding Train", "UCvjgXvBlbQiydffZU7m1_aw"], ["PBS Space Time", "UC7_gcs09iThXybpVgjHZ_7g"],
  ["SciShow", "UCZYTClx2T1of7BRZ86-8fow"], ["TierZoo", "UCHsRtomD4twRf5WVHHk-cMw"], ["Geography Now", "UCmmPgObSUPw1HL2lq6H4ffA"], ["The Action Lab", "UC1VLQPn9cYSqx8plbk9RxxQ"],
  ["Practical Engineering", "UCMOqf8ab-42UUQIdVoKwjlQ"], ["Overly Sarcastic Productions", "UCodbH5mUeF-m_BsNueRDjcw"], ["James Hoffmann", "UCMb0O2CdPBNi-QqPk5T3gsQ"],
  ["NileRed", "UCFhXFikryT4aFcLkLw2LBLA"], ["LEMMiNO", "UCRcgy6GzDeccI7dkbbBna3Q"], ["Scott Manley", "UCxzC4EngIsMrPmbm6Nxvb-A"], ["Answer in Progress", "UCqVEHtQoXHmUCfJ-9smpTSg"],
  ["Adam Neely", "UCnkp4xDOwqqJD7sSM3xdUiQ"], ["12tone", "UCTUtqcDkzw7bisadh6AOx5w"], ["Fireship", "UCsBjURrPoezykLs9EqgamOA"], ["Cool Worlds", "UCGHZpIpAWJQ-Jy_CeCdXhMA"],
  ["Primer", "UCKzJFdi57J53Vr_BkTfN3uQ"], ["NativLang", "UCMk_WSPy3EE16aK5HLzCJzw"], ["Vsauce2", "UCqmugCqELzhIMNYnsjScXXw"], ["SciShow Space", "UCrMePiHCWG4Vwqv3t7W9EFg"],
  ["ColdFusion", "UC4QZ_LsYcvcq7qOsOhpAX4A"],
];

export const TREND_GEOS: Record<string, string> = {
  US: "the US", GB: "the UK", CA: "Canada", AU: "Australia", IE: "Ireland", NZ: "New Zealand", SG: "Singapore", ZA: "South Africa", NG: "Nigeria", PH: "the Philippines", KE: "Kenya", MY: "Malaysia",
};

// Wikipedia's "List of English words of X origin" pages that use a word/definition layout.
export const WORD_LISTS: Record<string, string> = {
  Dutch: "Dutch", Malay: "Malay", Old_Norse: "Old Norse", Turkic: "Turkic languages", Persian: "Persian", Spanish: "Spanish", Irish: "Irish", Scottish_Gaelic: "Scottish Gaelic",
  Hungarian: "Hungarian", Australian_Aboriginal: "Aboriginal Australian languages", Hebrew: "Hebrew", Welsh: "Welsh", Japanese: "Japanese",
};

// ---------- small helpers ----------

export const clean = (s: string) => noEmoji(decode(s.replace(/&#91;.*?&#93;|\[\d+\]|\[citation needed\]/g, "")));
export const domain = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
export const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"));
  // CDATA wrappers anywhere in the value, whitespace or not ("text ]]>" slipped through before).
  return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : "";
};
const attr = (xml: string, name: string, a: string) => xml.match(new RegExp(`<${name}\\s[^>]*${a}="([^"]+)"`, "i"))?.[1] || "";
export const httpsOnly = (u?: string) => (u && /^https:\/\//.test(u) ? u : undefined);

export type Entry = { title: string; link: string; summary: string; img?: string; date?: string };

/** RSS 2.0 or Atom, without a parser: titles, links, summaries and a picture if there is one. */
export function parseFeed(xml: string): Entry[] {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks.map((b) => {
    const link = tag(b, "link") || attr(b, "link", "href") || "";
    const body = tag(b, "description") || tag(b, "summary") || tag(b, "content:encoded") || tag(b, "content") || tag(b, "media:description");
    const html = decode(body) === body ? body : body.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    const img =
      attr(b, "media:content", "url") ||
      attr(b, "media:thumbnail", "url") ||
      (/<enclosure[^>]+type="image/i.test(b) ? attr(b, "enclosure", "url") : "") ||
      html.match(/<img[^>]+src="([^"]+)"/i)?.[1] ||
      "";
    // xkcd and friends put the explanation in the image's title text.
    const alt = html.match(/<img[^>]+title="([^"]+)"/i)?.[1] || "";
    const when = Date.parse(tag(b, "pubDate") || tag(b, "published") || tag(b, "updated") || tag(b, "dc:date"));
    return { title: clean(tag(b, "title")), link: decode(link), summary: clean(html) || clean(alt), img: httpsOnly(decode(img)), date: when ? new Date(when).toISOString() : undefined };
  });
}

/** The first two or three sentences, cut at a sentence end, without "The post X appeared first on Y". */
export const explain = (s: string, max = 300) =>
  firstSentences(
    s
      .replace(/\s*(subscribe to the .{3,40} newsletter)?\s*The post .*(appeared first|was originally published) on.*$/i, "")
      .replace(/\s*Do stories and artists like this matter to you\?.*$/i, "")
      .replace(/\s+#$/, "")
      .replace(/\b(Continue reading|Read more|Read the full story)\b.*$/i, "")
      .replace(/\s*\[(…|\.\.\.)\]\s*$/, "…")
      .trim(),
    max,
  );

// ---------- sources ----------

async function rss(r: Rand, list: [string, string][], howMany: number, perFeed: number, icon: string): Promise<Post[]> {
  const out: Post[] = [];
  for (const [name, url] of shuffle(r, list).slice(0, howMany)) {
    const xml = await text(url);
    if (!xml) {
      console.info(`    ${name}: unavailable`);
      continue;
    }
    const got = parseFeed(xml)
      .filter((e) => e.title && /^https?:\/\//.test(e.link) && e.summary.length >= 60 && calm(`${e.title} ${e.summary}`) && !NOT_LATIN.test(e.title))
      .slice(0, perFeed)
      .map((e): Post => ({ k: name, title: e.title, text: explain(e.summary), img: e.img, icon, links: [{ t: name, u: e.link }] }));
    console.info(`    ${name}: ${got.length}`);
    out.push(...got);
  }
  return out;
}

/** Recent videos from some of a list of channels, each with the hook from its own description. */
/** Terms and conditions, book lists, credits and plugs: lines that say nothing about the video. */
const NOT_A_HOOK = /\$\d+ off|first purchase|using (this|my) link|(educational|entertainment) purposes|cash ?back|terms (and|&|apply)|how to enter|\bpress,? \d{4}|\broutledge\b|www\.|\b(19|20)\d\d\.$|description credit|thumbnail by|producers?:|workshops and talks|^excerpt from|includes a |^[^.!?]{0,40}, [A-Z][\w.]+( [A-Z]\.)?\. [A-Z]/i;

export async function youtube(r: Rand, channels = CHANNELS, howMany = 22, per = 4, maxAge = Infinity, openingOnly = false): Promise<Post[]> {
  const out: Post[] = [];
  for (const [name, id] of shuffle(r, channels).slice(0, howMany)) {
    const xml = await text(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`);
    if (!xml) continue;
    const entries = (xml.match(/<entry>[\s\S]*?<\/entry>/g) || []).filter((b) => (Date.now() - Date.parse(tag(b, "published"))) / 86400e3 <= maxAge).slice(0, openingOnly ? 15 : per);
    let kept = 0;
    for (const b of entries) {
      if (kept >= per) break;
      const title = clean(tag(b, "title")).replace(new RegExp(`\\s*[|–-]\\s*${name.replace(/[^\w ]/g, "")}\\s*$`, "i"), "");
      const vid = tag(b, "yt:videoId");
      // Descriptions open with the hook and end in links, chapters and credits: keep the hook,
      // and stop at the first list ("Timestamps:", "0:00 - Intro", "On arithmetic codes:", "Music by").
      // Video essays bury credits and book lists below the hook, so only their opening two lines count.
      const lines: string[] = [];
      const written = tag(b, "media:description").split(/\n+/).map((x) => decode(x).trim()).filter(Boolean);
      for (const l of openingOnly ? written.slice(0, 2) : written) {
        if (openingOnly && NOT_A_HOOK.test(l)) continue;
        if (/^(timestamps|chapters|links|sources|references|resources|credits|further reading|related|music|thanks|special thanks|other connections|support|written by|animation|edited by)\b|^\d{1,2}:\d{2}|^[-–•*]\s|:$/i.test(l)) {
          if (lines.length) break;
          continue;
        }
        if (/➤|co-writer|\b(fintech|banking services|not a bank|member fdic|university press|bibliography|works cited|additional (research|writing|editing)|scriptwriting|promo code|% off)\b|\b(editor|producer|writer|music|edited|filmed)\s*(:|by\b)|giveaway|cancel anytime|free trial|renews?\b|clickbait title|bonus video|business (email|inquir\w*)|contact:|\w@[\w-]+\.\w|no purchase necessary|18\+|directed, written|https?:\/\/|sponsor|patreon|merch|use code|discount|subscribe|follow us|#\w|^\W*$|ad-free|nebula|brilliant|squarespace|curiositystream/i.test(l)) continue;
        lines.push(l);
      }
      const desc = lines.join(" ").replace(/\s*\bwant more [\w ]{2,30}\?.*$/i, "");
      const why = explain(noEmoji(desc), 260);
      if (!vid || !title || why.length < 50 || (why.match(/ - /g) || []).length >= 3 || !calm(`${title} ${why}`) || /#shorts/i.test(b)) continue;
      kept++;
      out.push({ k: name, title, text: why, img: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`, icon: "play", links: [{ t: "YouTube", u: `https://www.youtube.com/watch?v=${vid}` }] });
    }
  }
  return out;
}

// A day's searches are mostly fixtures, weather and local news: only stories about films, music,
// games, creators and the internet, told in English, belong in the feed.
const CULTURAL =
  /\b(films?|movies?|show|sitcom|albums?|songs?|singer|rapper|actors?|actress|cast|games?|gaming|trailer|teaser|episode|memes?|viral|tiktok\w*|youtube\w*|instagram|twitch|streamer|netflix|hbo|disney|marvel|avengers|pixar|spotify|oscars?|grammys?|emmys?|premiere|tour|concert|celebrit\w*|fans|box office|anime|manga|k-pop|band|nintendo|playstation|xbox|fortnite|minecraft|roblox|chatgpt|zelda|gta)\b/i;
const IN_ENGLISH = /\b(the|of|to|and|is|for|with|after|from|his|her|their|says|new|how|why|what|who|will|has|have|was|are)\b/i;
const NOT_CULTURE = /\b(weather|forecast|lott[eo]\w*|euromillions|powerball|tax|fixtures?|live score|live updates|obituary|traffic|storm|heatwave|earthquake|kick-?off|darts?|f1|formula)\b/i;

export async function googleTrends(r: Rand): Promise<Post[]> {
  const out: Post[] = [];
  for (const geo of shuffle(r, Object.keys(TREND_GEOS)).slice(0, 5)) {
    const xml = await text(`https://trends.google.com/trending/rss?geo=${geo}`);
    if (!xml) continue;
    for (const b of xml.match(/<item>[\s\S]*?<\/item>/g) || []) {
      const title = clean(tag(b, "title"));
      const traffic = tag(b, "ht:approx_traffic");
      const news = (b.match(/<ht:news_item>[\s\S]*?<\/ht:news_item>/g) || []).map((n) => ({
        t: clean(tag(n, "ht:news_item_title")),
        u: decode(tag(n, "ht:news_item_url")),
        s: clean(tag(n, "ht:news_item_source")),
      }));
      const good = news.filter((n) => n.t && /^https:\/\//.test(n.u) && !NOT_LATIN.test(n.t));
      // Match fixtures ("x vs y") are most of every day's list; they say little.
      const story = good.map((n) => n.t).join(" ");
      if (!title || !good.length || /\bvs?\.?\b|\bv\b| [–-] /i.test(title) || !calm(`${title} ${story}`)) continue;
      if (!CULTURAL.test(story) || !IN_ENGLISH.test(good[0].t) || NOT_CULTURE.test(`${title} ${story}`) || SPORTY.test(`${title} ${story}`) || LOCAL.test(`${title} ${story}`)) continue;
      out.push({
        k: `Searched in ${TREND_GEOS[geo]}`,
        title: cap(title),
        sub: traffic ? `${traffic} searches` : undefined,
        text: good
          .slice(0, 2)
          .map((n) => `${n.t.replace(/[.\s]+$/, "")}.`)
          .join(" "),
        img: httpsOnly(decode(tag(b, "ht:picture"))),
        icon: "bolt",
        links: good.slice(0, 2).map((n) => ({ t: n.s || domain(n.u), u: n.u })),
      });
    }
  }
  return out;
}

export async function bluesky(): Promise<Post[]> {
  const j = await get("https://public.api.bsky.app/xrpc/app.bsky.unspecced.getTrends?limit=25").catch(() => null);
  return ((j?.trends || []) as any[])
    .filter((t) => ["entertainment", "other"].includes(t.category) && t.description && calm(`${t.displayName} ${t.description}`) && !NOT_CULTURE.test(`${t.displayName} ${t.description}`))
    .map((t) => ({ k: "Trending on Bluesky", title: clean(t.displayName), text: clean(t.description), icon: "chat", links: [{ t: "Bluesky", u: `https://bsky.app${t.link}` }] }));
}

/** A link preview: the page's own description and picture, read once. */
export async function preview(url: string): Promise<{ desc: string; img?: string } | null> {
  const html = await text(url, { headers: { Accept: "text/html" } });
  if (!html) return null;
  const head = html.slice(0, 300_000);
  const meta = (k: string) =>
    head.match(new RegExp(`<meta[^>]+(?:property|name)="${k}"[^>]+content="([^"]*)"`, "i"))?.[1] || head.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${k}"`, "i"))?.[1] || "";
  return { desc: clean(meta("og:description") || meta("description") || meta("twitter:description")), img: httpsOnly(decode(meta("og:image"))) };
}

async function hackerNews(): Promise<Post[]> {
  const ids: number[] = ((await get("https://hacker-news.firebaseio.com/v0/topstories.json").catch(() => [])) || []).slice(0, 40);
  const out: Post[] = [];
  for (const id of ids) {
    if (out.length >= 14) break;
    const s = await get(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).catch(() => null);
    if (!s?.url || s.score < 80 || !calm(s.title) || /^(Show|Ask|Tell|Launch) HN/i.test(s.title)) continue;
    const p = await preview(s.url);
    if (!p || p.desc.length < 50 || !calm(p.desc)) continue;
    out.push({
      k: "Hacker News",
      title: clean(s.title),
      sub: `${s.score} points`,
      text: explain(p.desc),
      img: p.img,
      icon: "branch",
      links: [
        { t: domain(s.url), u: s.url },
        { t: "Comments", u: `https://news.ycombinator.com/item?id=${id}` },
      ],
    });
  }
  return out;
}

const parse = (page: string) => get(`https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&prop=text&redirects=1&page=${encodeURIComponent(page)}`).then((j) => String(j?.parse?.text || ""));

export type Fact = { hook: string; title: string; link: string; extract: string; img?: string; description: string };

/** "Did you know" hooks: the current ones and two random months from the archive. Each is checked by Wikipedia editors and links its article. */
async function didYouKnow(r: Rand): Promise<Fact[]> {
  const archive: string[] = [];
  for (const y of ["2024", "2025", "2026"]) {
    const j = await get(`https://en.wikipedia.org/w/api.php?action=query&list=allpages&apnamespace=4&apprefix=${encodeURIComponent(`Recent additions/${y}`)}&aplimit=20&format=json`).catch(() => null);
    for (const p of j?.query?.allpages || []) archive.push(p.title);
  }
  const pages = ["Template:Did you know", ...shuffle(r, archive).slice(0, 2)];
  const hooks: { hook: string; title: string }[] = [];
  for (const page of pages) {
    const html = await parse(page);
    for (const m of html.matchAll(/<li[^>]*>\s*(\.\.\. that[\s\S]*?)<\/li>/g)) {
      const bold = m[1].match(/<b>[\s\S]*?href="\/wiki\/([^"#]+)"/);
      if (!bold) continue;
      const hook = clean(m[1])
        .replace(/^\.\.\. that\s+/, "")
        .replace(/\s*\((pictured|depicted|shown|illustrated|example pictured|pictured, [^)]*)\)/g, "")
        .replace(/\?\s*$/, ".");
      if (hook.length < 40 || hook.length > 220 || !okay(hook) || LOCAL.test(hook) || SPORTY.test(hook)) continue;
      hooks.push({ hook: cap(hook), title: decodeURIComponent(bold[1]).replace(/_/g, " ") });
    }
  }
  const details = new Map((await wikiDetails([...new Set(hooks.map((h) => h.title))])).map((w) => [w.title, w]));
  return hooks.flatMap((h) => {
    const w = details.get(h.title);
    if (!w || !okay(w.extract.slice(0, 400)) || SPORTY.test(w.description)) return [];
    return [{ hook: h.hook, title: shortTitle(w.title), link: w.link, extract: firstSentences(w.extract, 280), img: w.img, description: w.description }];
  });
}

export type Myth = { claim: string; rest: string; link: string; linkTitle: string; page: string };

/** Wikipedia's misconception lists: each bullet corrects a popular belief, with sources. */
async function misconceptions(): Promise<Myth[]> {
  const out: Myth[] = [];
  for (const page of [
    "List of common misconceptions about science, technology, and mathematics",
    "List of common misconceptions about arts and culture",
    "List of common misconceptions about history",
  ]) {
    const html = await parse(page);
    for (const m of html.matchAll(/<li>([\s\S]*?)<\/li>/g)) {
      const raw = m[1];
      if (/<li>|Retrieved|ISBN|doi:|Archived from/.test(raw)) continue;
      const t = clean(raw);
      if (t.length < 100 || t.length > 900 || !okay(t)) continue;
      const parts = t.match(/[^.!?]+(?:\.(?=\d)[^.!?]*)*[.!?]+(\s|$)/g) || [t];
      const claim = parts[0].trim();
      if (claim.length < 40 || claim.length > 230) continue;
      const a = raw.match(/href="\/wiki\/([^"#:]+)"/);
      const linkTitle = a ? decodeURIComponent(a[1]).replace(/_/g, " ") : page;
      out.push({ claim, rest: parts.slice(1).join("").trim(), link: wikiLink(linkTitle), linkTitle, page: wikiLink(page) });
    }
  }
  return out;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

async function onThisDay(date: string): Promise<Post[]> {
  const out: Post[] = [];
  for (const d of [date, addDays(date, 1)]) {
    const [, mm, dd] = d.split("-");
    for (const kind of ["selected", "events"]) {
      const j = await get(`https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/${kind}/${mm}/${dd}`).catch(() => null);
      for (const e of (j?.[kind] || []) as any[]) {
        const page = (e.pages || [])[0];
        const t = clean(String(e.text || ""));
        if (!page || !t || t.length < 40 || !calm(`${t} ${page.extract || ""}`) || LOCAL.test(t)) continue;
        out.push({
          k: `${MONTHS[Number(mm) - 1]} ${Number(dd)}, ${e.year}`,
          title: cap(t),
          text: firstSentences(clean(String(page.extract || "")), 260),
          img: httpsOnly(page.thumbnail?.source),
          icon: "clock",
          links: (e.pages as any[]).slice(0, 2).map((p) => ({ t: shortTitle(String(p.titles?.normalized || p.title)), u: String(p.content_urls?.desktop?.page || wikiLink(p.title)) })),
        });
      }
    }
  }
  const seen = new Set<string>();
  return out.filter((p) => !seen.has(p.title) && seen.add(p.title));
}

export type Word = { word: string; lang: string; why: string; list: string };

/** English words by where they came from. Words on more than one list are left out, so the answer is never in doubt. */
async function wordOrigins(): Promise<Word[]> {
  const all: Word[] = [];
  for (const [key, lang] of Object.entries(WORD_LISTS)) {
    const page = `List of English words of ${key.replace(/_/g, " ")} origin`;
    const html = await parse(page);
    for (const m of html.matchAll(/<dt>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)) {
      const word = clean(m[1]).replace(/\s*\(.*?\)\s*/g, "").trim();
      const why = clean(m[2]).replace(NOT_LATIN, "").replace(/\s+/g, " ").replace(/^[\s,;:.–-]+/, "");
      if (!/^[A-Za-z][A-Za-z' -]{1,24}$/.test(word) || why.length < 15 || !okay(`${word} ${why}`)) continue;
      all.push({ word: word.toLowerCase(), lang, why: firstSentences(cap(why), 240), list: wikiLink(page) });
    }
  }
  const count = new Map<string, number>();
  for (const w of all) count.set(w.word, (count.get(w.word) || 0) + 1);
  return all.filter((w) => count.get(w.word) === 1);
}

async function cleveland(r: Rand): Promise<Post[]> {
  const out: Post[] = [];
  for (let k = 0; k < 5; k++) {
    const skip = Math.floor(r() * 30000);
    const j = await get(`https://openaccess-api.clevelandart.org/api/artworks/?has_image=1&cc0=1&limit=25&skip=${skip}`).catch(() => null);
    for (const a of (j?.data || []) as any[]) {
      const why = clean(String(a.did_you_know || a.fun_fact || a.wall_description || a.description || ""));
      const title = clean(String(a.title || ""));
      const img = httpsOnly(a.images?.web?.url);
      if (!title || !img || why.length < 60 || !okay(`${title} ${why}`)) continue;
      const who = clean(String(a.creators?.[0]?.description || "")).replace(/\s*\(.*$/, "");
      out.push({
        k: "Museum find",
        title,
        sub: [who, a.creation_date].filter(Boolean).join(", ") || undefined,
        text: firstSentences(why, 280),
        img,
        icon: "sparkle",
        links: [{ t: "Cleveland Museum of Art", u: String(a.url || `https://www.clevelandart.org/art/${a.accession_number}`) }],
      });
    }
  }
  return out;
}

export type CatPages = { genre: string; label: string; category: string; titles: string[]; relevant: string[] };

const stem = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3).map((w) => w.slice(0, Math.max(4, w.length - 3)));
const PER_GENRE: Record<string, number> = { life: 7, physics: 5, space: 4, maths: 4, brain: 4, words: 4 };

/** A few random categories from each genre, with each page's opening lines and picture. */
async function categoryPosts(r: Rand, perGenre: number): Promise<{ posts: Map<string, Post[]>; cats: CatPages[] }> {
  const posts = new Map<string, Post[]>();
  const cats: CatPages[] = [];
  for (const [genre, list] of Object.entries(CATS)) {
    for (const [cat, label] of shuffle(r, list).slice(0, PER_GENRE[genre] || perGenre)) {
      const start: Record<string, string> = r() < 0.5 ? {} : { gcmstartsortkeyprefix: pick(r, [..."ABCDEFGHIKLMNPRST"]) };
      const pages = await query(
        { generator: "categorymembers", gcmtitle: `Category:${cat}`, gcmtype: "page", gcmlimit: "40", ...start, prop: "extracts|pageimages|description", exintro: "1", explaintext: "1", exsentences: "3", exlimit: "20", piprop: "thumbnail", pithumbsize: "500" },
        4,
      ).catch(() => []);
      const got = pages.filter((p) => p.extract && p.extract.length > 80 && !/^(List|Lists|Outline|Index|Glossary) of/i.test(p.title) && okay(`${p.title} ${p.description || ""} ${String(p.extract).slice(0, 300)}`));
      if (got.length < 3) continue;
      // For "What links these?": pages whose opening lines mention what the category is about.
      const words = [...new Set([...stem(label), ...stem(cat)])];
      const relevant = got.filter((p) => words.some((w) => String(p.extract).toLowerCase().includes(w))).map((p) => shortTitle(String(p.title)));
      cats.push({ genre, label, category: cat, titles: got.map((p) => shortTitle(String(p.title))), relevant });
      const arr = posts.get(genre) || [];
      for (const p of got)
        arr.push({
          k: label,
          title: shortTitle(String(p.title)),
          sub: p.description ? cap(String(p.description)) : undefined,
          text: firstSentences(clean(String(p.extract)), 300),
          img: httpsOnly(p.thumbnail?.source),
          links: [{ t: "Wikipedia", u: wikiLink(String(p.title)) }],
        });
      posts.set(genre, arr);
      console.info(`    ${genre} / ${label}: ${got.length}`);
    }
  }
  return { posts, cats };
}

// ---------- writing ----------

export async function writeFeed(id: FeedId, posts: Post[], min = 6) {
  const seen = new Set<string>();
  const clean = posts
    .map((p) => ({ ...p, title: noEmoji(p.title), text: noEmoji(p.text), sub: p.sub ? noEmoji(p.sub) : undefined, links: p.links.filter((l: Link) => /^https?:\/\//.test(l.u)) }))
    .filter((p) => p.title && p.text && p.links.length && !seen.has(p.title.toLowerCase()) && seen.add(p.title.toLowerCase()));
  if (clean.length < min) {
    console.warn(`  feed ${id}: only ${clean.length} posts, keeping the old file`);
    return;
  }
  const feed: Feed = { id, builtAt: new Date().toISOString(), posts: clean };
  await writeFile(new URL(`${id}.json`, FEED), JSON.stringify(feed));
  console.info(`  feed ${id}: ${clean.length}`);
}

export type FeedData = { facts: Fact[]; myths: Myth[]; words: Word[]; cats: CatPages[]; members: Record<string, string[]>; genreOf: Record<string, string> };

/** Every page title in every category (names only), so a wrong answer is never secretly right. */
async function allMembers(): Promise<{ members: Record<string, string[]>; genreOf: Record<string, string> }> {
  const members: Record<string, string[]> = {};
  const genreOf: Record<string, string> = {};
  for (const [genre, list] of Object.entries(CATS)) {
    for (const [cat, label] of list) {
      const j = await get(`https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&list=categorymembers&cmtype=page&cmlimit=500&cmtitle=${encodeURIComponent(`Category:${cat}`)}`).catch(() => null);
      const titles = ((j?.query?.categorymembers || []) as any[]).map((m) => shortTitle(String(m.title)));
      if (!titles.length) continue;
      members[label] = titles;
      genreOf[label] = genre;
    }
  }
  return { members, genreOf };
}

const attemptList = async <T,>(name: string, fn: () => Promise<T[]>): Promise<T[]> => {
  try {
    return await fn();
  } catch (e) {
    console.warn(`  ${name} unavailable: ${(e as Error).message}`);
    return [];
  }
};

/** Fetches everything for the feed, writes it, and hands the question builder what it can reuse. */
export async function buildFeed(date: string, r: Rand, write = true): Promise<FeedData> {
  await mkdir(FEED, { recursive: true });
  const t0 = Date.now();
  const log = console.info;
  console.info = (...a: unknown[]) => (typeof a[0] === "string" && a[0].startsWith("  feed: ") ? log(`${a[0]} (+${Math.round((Date.now() - t0) / 1000)}s)`) : log(...a));
  console.info("  feed: reads");
  const reads = await attemptList("Reads", () => rss(r, READS, 26, 3, "book"));
  console.info("  feed: Hacker News");
  const hn = await attemptList("Hacker News", hackerNews);
  console.info("  feed: YouTube");
  const watch = await attemptList("YouTube", () => youtube(r));
  console.info("  feed: Did you know");
  const facts = await attemptList("Did you know", () => didYouKnow(r));
  console.info("  feed: misconceptions");
  const myths = await attemptList("Misconceptions", misconceptions);
  console.info("  feed: on this day");
  const today = await attemptList("On this day", () => onThisDay(date));
  console.info("  feed: word origins");
  const words = await attemptList("Word origins", wordOrigins);
  console.info("  feed: museum");
  const art = await attemptList("Cleveland", () => cleveland(r));
  console.info("  feed: categories");
  const { posts: byGenre, cats } = (await categoryPosts(r, 3).catch(() => null)) || { posts: new Map<string, Post[]>(), cats: [] };
  console.info("  feed: category members");
  const { members, genreOf } = await allMembers();

  if (write) {
    await writeFeed("reads", reads);
    await writeFeed("hn", hn, 4);
    await writeFeed("watch", watch);
    await writeFeed(
      "facts",
      facts.map((f) => ({ k: "Did you know", title: f.hook, text: f.extract, img: f.img, icon: "sparkle", links: [{ t: f.title, u: f.link }] })),
    );
    await writeFeed(
      "myths",
      shuffle(r, myths)
        .slice(0, 160)
        .map((m) => ({ k: "Actually, no", title: m.claim, text: firstSentences(m.rest, 300) || "One of the most repeated mix-ups on the internet.", icon: "cap", links: [{ t: shortTitle(m.linkTitle), u: m.link }, { t: "More myths", u: m.page }] })),
    );
    await writeFeed("today", today);
    const wordPosts = shuffle(r, words)
      .slice(0, 80)
      .map((w) => ({ k: "Word origins", title: w.word, sub: `From ${w.lang}`, text: w.why, icon: "book", links: [{ t: "Wiktionary", u: `https://en.wiktionary.org/wiki/${encodeURIComponent(w.word)}#Etymology` }, { t: "Word list", u: w.list }] }));
    await writeFeed("words", [...wordPosts, ...(byGenre.get("words") || [])]);
    await writeFeed("art", art);
    for (const g of ["space", "physics", "life", "brain", "maths", "tech", "games", "music", "stories", "history", "maps", "weird"] as const) await writeFeed(g, byGenre.get(g) || []);
  }
  console.info = log;
  log(`  feed built in ${Math.round((Date.now() - t0) / 1000)}s`);
  return { facts, myths, words, cats, members, genreOf };
}

export const GENRE_OF_CAT = (g: string): Genre | null => (["space", "physics", "life", "brain", "maths", "tech", "games", "words", "history", "maps"].includes(g) ? (g as Genre) : null);
export { chunks };
