// The culture half of Scroll: what the internet is into right now, and the niche corners of it.
// Scroll draws half its cards from these feeds and half from the random ones in feed.mts.
//
// TikTok, Instagram, X and Reddit have no free open feed, so their trends come through the
// places that write them up: Gen Z trend newsletters, Know Your Meme, creator news, and
// Wikipedia's own lists of TikTok trends, memes, slang and aesthetics (ranked by how much
// people read them this month). Books come from Open Library and book sites, videos from
// YouTube's public channel feeds, niche art and odd web finds from the sites that collect them.
// Every card is a headline or first lines plus links to the original.

import type { FeedId, Post } from "../src/types.ts";
import { LOCAL, SPORTY, calm, okay } from "../src/filters.ts";
import { NOT_LATIN, attempt, cap, chunks, firstSentences, get, noEmoji, query, shortTitle, shuffle, text, wikiDetails, wikiLink, type Rand } from "./lib.mts";
import { bluesky, clean, domain, explain, googleTrends, httpsOnly, parseFeed, preview, tag, writeFeed, youtube } from "./feed.mts";

/** Name, feed, and optionally the only titles worth taking from a feed that covers other things too. */
type Source = [name: string, url: string, keep?: RegExp];

const TREND_WORDS = /\b(tiktok\w*|viral|memes?|trends?|trending|\w+core|aesthetic\w*|era|influencers?|creators?|internet|online|gen z|gen alpha|having a moment|everyone|obsessed|instagram|youtube\w*|reddit\w*|fandoms?)\b/i;

/** Where trends get explained: newsletters and sites that follow what people do online. */
const PULSE: Source[] = [
  ["Garbage Day", "https://www.garbageday.email/feed"], ["Embedded", "https://embedded.substack.com/feed"], ["Links I Would Gchat You", "https://linksiwouldgchatyou.substack.com/feed"],
  ["User Mag", "https://www.usermag.co/feed"], ["Today in Tabs", "https://todayintabs.com/feed"], ["Etymology Nerd", "https://etymology.substack.com/feed"],
  ["Dazed", "https://www.dazeddigital.com/rss"], ["Nylon", "https://www.nylon.com/rss"], ["Bustle", "https://www.bustle.com/rss", TREND_WORDS], ["Teen Vogue", "https://www.teenvogue.com/feed/rss", TREND_WORDS],
  ["Mashable", "https://mashable.com/feeds/rss/all", TREND_WORDS], ["Wired", "https://www.wired.com/feed/category/culture/latest/rss"], ["Tubefilter", "https://www.tubefilter.com/feed/"],
  ["Kotaku", "https://kotaku.com/rss"], ["Polygon", "https://www.polygon.com/rss/index.xml"], ["Aftermath", "https://aftermath.site/rss/"], ["Pitchfork", "https://pitchfork.com/rss/news/"], ["Eater", "https://www.eater.com/rss/index.xml", TREND_WORDS],
];

const TIKTOK: Source[] = [
  ["Dexerto", "https://www.dexerto.com/tiktok/feed/"], ["Dexerto", "https://www.dexerto.com/entertainment/feed/", TREND_WORDS], ["Mashable", "https://mashable.com/feeds/rss/all", /tiktok/i],
];

const BOOKS: Source[] = [
  ["Book Riot", "https://bookriot.com/feed/"], ["Reactor", "https://reactormag.com/feed/", /\b(books?|novels?|read\w*|author\w*|romantasy|fantasy|adaptation|series)\b/i],
];

const ART_WORDS = /\b(art\w*|paint\w*|illustrat\w*|photograph\w*|sculpt\w*|embroider\w*|draw\w*|sketch\w*|print\w*|glass|ceramic\w*|paper|installation\w*|textile\w*|miniature\w*|collage\w*|comics?|zines?)\b/i;
const NICHE_ART: Source[] = [
  ["Colossal", "https://www.thisiscolossal.com/feed/"], ["My Modern Met", "https://mymodernmet.com/feed/", ART_WORDS], ["Design You Trust", "https://designyoutrust.com/feed/", ART_WORDS],
  ["Creative Boom", "https://www.creativeboom.com/feed/", ART_WORDS], ["designboom", "https://www.designboom.com/feed/", ART_WORDS],
];

const WEB_FINDS: Source[] = [
  ["Laughing Squid", "https://laughingsquid.com/feed/"], ["Neatorama", "https://www.neatorama.com/feed/"], ["Waxy", "https://waxy.org/feed/"], ["Messy Nessy", "https://www.messynessychic.com/feed/"], ["Kottke", "https://feeds.kottke.org/main"], ["Tedium", "https://feed.tedium.co/"],
];

/** YouTube channels about the internet, fandom, film and pop culture. Ids from Wikidata (P2397). */
const CULTURE_CHANNELS: [string, string][] = [
  ["Know Your Meme", "UCbrPqq29C9Q_TQP7OFFRzcw"], ["Jenny Nicholson", "UC7-E5xhZBZdW-8d7V80mzfg"], ["ContraPoints", "UCNvsIonJdJ5E4EXMa65VYpA"], ["Drew Gooden", "UCTSRIY3GLFYIpkR2QwyeklA"],
  ["Danny Gonzalez", "UC2mQG51F8wu7njF84D-49cA"], ["Kurtis Conner", "UC7zsxKqd5MicTf4VhS9Y74g"], ["Internet Historian", "UCR1D15p_vdP3HkrH8wgjQRw"], ["Defunctland", "UCVo63lbKHjC04KqYhwSZ_Pg"],
  ["Nexpo", "UCpFFItkfZz1qz5PpHpqzYBw"], ["Whang!", "UC3jdnIP2u5hCJpVZ-TuDrCg"], ["Sarah Z", "UCK-GxvzttTnNhq3JPYpXhqg"], ["Mina Le", "UCoOss5XiPpnLHGmLrBvNkJg"], ["Khadija Mbowe", "UCbuf70y__Wh3MRxZcbj778Q"],
  ["Jacob Geller", "UCeTfBygNb1TahcNpZyELO8g"], ["Super Eyepatch Wolf", "UCtGoikgbxP4F3rgI9PldI9g"], ["Folding Ideas", "UCyNtlmLB73-7gtlBz00XOQQ"], ["Lindsay Ellis", "UCG1h-Wqjtwz7uUANw6gazRw"],
  ["Casually Explained", "UCr3cBLTYmIK9kY0F_OdFWFQ"], ["Rowan Ellis", "UCniXurp_3xcDh923eiqGX3w"], ["Ryan Trahan", "UCnmGIkw-KdI0W5siakKPKog"], ["Good Mythical Morning", "UC4PooiX37Pld1T8J5SYT-SQ"], ["MKBHD", "UCBJycsmduvYEL83R_U4JriQ"],
];

/** One of Wikipedia's lists: its category, what the card calls it, and what a page has to say (or not) to be worth a card. */
type List = { cat: string; k: string; need?: RegExp; skip?: RegExp };
const RECENT = /\b20(1[7-9]|2\d)s?\b/;
const ON_TIKTOK = /\b(tiktok\w*|went viral|viral (trend|video|challenge|dance)|social media trend|internet trend|meme)\b/i;
const LUCKY = /\b(good luck|bad luck|for luck|good fortune|misfortune|ward(s|ing)? off|superstition\w*|jinx\w*|omens?|wish(es)?|ritual\w*|fortune-?telling|divination)\b/i;
const CUSTOM = /\b(tradition\w*|customs?|customary|ritual\w*|eaten|midnight|good luck|superstition\w*|fortune)\b/i;
const NOT_A_CUSTOM = /\b(character|cartoon|film|book|novel\w*|poem|television|radio|concert|cricket|hockey|ice|match|city|town|municipality|ethnic|people|indigenous|play by|philosoph\w*|currency|coin|charity|organi[sz]ation|weather|deity|god|goddess|spirit|company|brand)\b/i;
const WORK = /\b(film|franchise|video game|web series|television|tv series|website|programming|comput\w*|company|developer|singer|rapper|youtuber|band)\b/i;

const LISTS: Partial<Record<FeedId, { icon: string; views: number; top: number; from: List[] }>> = {
  tiktok: { icon: "bolt", views: 700, top: 55, from: [
    { cat: "TikTok trends", k: "TikTok trend", need: ON_TIKTOK, skip: /\b(steal\w*|vandali\w*|theft)\b/i }, { cat: "Viral dance challenges", k: "Viral dance", need: ON_TIKTOK }, { cat: "2020s viral videos", k: "Went viral", need: ON_TIKTOK },
  ] },
  aesthetics: { icon: "shades", views: 500, top: 80, from: [
    { cat: "Internet aesthetics", k: "Aesthetic" }, { cat: "Core aesthetics", k: "Aesthetic" }, { cat: "Internet subcultures", k: "Subculture" },
    { cat: "Fashion aesthetics", k: "Fashion", need: /\b(tiktok\w*|internet|online|social media|viral|gen(eration)? z|202\ds?|harajuku|subculture)\b/i }, { cat: "Microgenres", k: "Microgenre", need: /\b(internet|online|soundcloud|tiktok\w*|20[12]\ds?)\b/i },
  ] },
  slang: { icon: "chat", views: 500, top: 60, from: [
    { cat: "Generation Z slang", k: "Gen Z slang", skip: WORK }, { cat: "Generation Alpha slang", k: "Gen Alpha slang", skip: WORK }, { cat: "2020s slang", k: "Slang", skip: WORK }, { cat: "Internet slang", k: "Internet slang", need: /\b(20(1[7-9]|2\d)s?|tiktok\w*|gen(eration)? (z|alpha)|social media|twitch|twitter|tumblr|streamers?|instagram)\b/i, skip: WORK },
  ] },
  lore: { icon: "eye", views: 700, top: 70, from: [
    { cat: "Internet mysteries", k: "Internet mystery" }, { cat: "Lostwave", k: "Lost media" }, { cat: "2020s in Internet culture", k: "Internet lore", need: RECENT }, { cat: "2020s fads and trends", k: "The 2020s, explained", need: RECENT }, { cat: "Internet challenges", k: "Internet challenge", need: RECENT },
  ] },
  rituals: { icon: "sparkle", views: 250, top: 45, from: [{ cat: "Luck", k: "For good luck", need: LUCKY, skip: NOT_A_CUSTOM }, { cat: "Superstitions", k: "Superstition", need: LUCKY, skip: NOT_A_CUSTOM }, { cat: "2020s in food", k: "Food trend" }] },
  nicheart: { icon: "eye", views: 200, top: 34, from: [
    { cat: "Visionary environments", k: "Dream building", need: /\b(built|created|made|constructed|decorated)\b/i, skip: /\b(burial|catacomb\w*|cemetery|church|chapel|shrine)\b/i }, { cat: "Outsider art", k: "Outsider art", need: /\bart/i }, { cat: "Internet art", k: "Internet art", need: /\b(artworks?|net art|web art|internet art|art project|digital art\w*)\b/i, skip: /\b(game developer|company|video game)\b/i },
  ] },
};

/** What people do at this time of year: categories, and pages worth having whatever the list says. */
const SEASONS: { months: number[]; from: List[]; pages: string[]; k: string }[] = [
  { months: [12, 1], from: [{ cat: "New Year celebrations", k: "New Year ritual", need: CUSTOM, skip: NOT_A_CUSTOM }, { cat: "Christmas traditions", k: "Holiday tradition", need: CUSTOM, skip: NOT_A_CUSTOM }], pages: ["Twelve Grapes", "Lemon pig", "First-foot", "New Year's resolution", "Vasilopita", "Times Square Ball", "Hoppin' John", "Molybdomancy"], k: "New Year ritual" },
  { months: [2], from: [{ cat: "Valentine's Day", k: "Valentine's", need: CUSTOM, skip: NOT_A_CUSTOM }], pages: ["White Day", "Singles Awareness Day", "Galentine's Day"], k: "Valentine's" },
  { months: [3, 4], from: [{ cat: "April Fools' Day", k: "April Fools", need: CUSTOM, skip: NOT_A_CUSTOM }, { cat: "Spring traditions", k: "Spring tradition", need: CUSTOM, skip: NOT_A_CUSTOM }], pages: ["Cherry blossom front", "Hanami"], k: "Spring tradition" },
  { months: [6, 7], from: [{ cat: "Summer traditions", k: "Summer tradition", need: CUSTOM, skip: NOT_A_CUSTOM }, { cat: "Midsummer", k: "Midsummer", need: CUSTOM, skip: NOT_A_CUSTOM }], pages: ["Tanabata"], k: "Summer tradition" },
  { months: [10, 11], from: [{ cat: "Halloween", k: "Halloween", need: CUSTOM, skip: NOT_A_CUSTOM }, { cat: "Halloween food", k: "Halloween food" }], pages: ["Jack-o'-lantern", "Apple bobbing", "Soul cake"], k: "Halloween" },
];
// The article about the idea itself, not one of its examples.
export const GENERIC = /^(Internet (meme|aesthetic|slang|art|challenge|culture|subculture)|Slang|Fashion|Chic|Luck|Curse|Omen|Wish|Jinx|Superstition|Microgenre|Viral (video|phenomenon|marketing)|Meme|Emoji|Emoticon|Outsider art|Aesthetics|Fad|New Year('s (Day|Eve))?|Horoscope|Urban Dictionary|LOL|Tweet|Tate|Roman Urdu|Rhizome|Webcomic|Fan art|Web3|Generative AI|Artificial intelligence|Non-fungible token|Battle royale game|VTuber|Fortnite|Wicked|Snow globe|Alt TikTok|Hipster|Casual|-core)$/i;

const ONLINE = /\b(tiktok\w*|viral\w*|memes?|internet|social media|instagram|youtube\w*|twitter|reddit\w*|tumblr|twitch|trend\w*|slang|catchphrase|gen(eration)? (z|alpha)|influencer\w*|hashtag)\b/i;

// Not for a light feed: hate, harm, adult jokes, people's private tragedies.
export const BAD =
  /\b(retard\w*|goy\w*|incel\w*|epstein|pro-ana|anorex\w*|bulimi\w*|eating disorder|self-harm|blackout challenge|asphyx\w*|chok(e|ing)|dicks?|penis\w*|boob\w*|breasts?|genital\w*|vagina\w*|perineum|fetish\w*|kinks?|bimbo\w*|goon(er|ing)\w*|gore|deepfake\w*|racis\w*|racial\w*|antisemit\w*|supremac\w*|misogyn\w*|far-right|alt-right|alt-tech|slurs?|pa?edo\w*|groom(er|ing)|jailed|sentenced|dies|hospital\w*|injur\w*|stalk\w*|assault\w*|harass\w*|vaccin\w*|measles|cdc|bully\w*|bullied|overdose\w*|drugs?|cocaine|vap(e|ing)|spiritually israeli|body count|only ?fans|sugar baby|lawsuit|loli|nitrous|inhal\w*|grave robbing|sad satan|one chip challenge|kia challenge|derogatory|pejorative|(\d|1[0-7])-year-old|controversy|drama surrounding)\b/i;
// Shopping, horoscopes, puzzle answers and show-times: filler, not culture.
export const FILLER =
  /\b(deals?|\d+% off|under \$\d+|on amazon|gifts?|gift guide|shop(ping)?|on sale|coupons?|promo code|horoscopes?|zodiac|tarot|astrolog\w*|signs?\b.*\bmoon|full .*moon|moon phase|crossword|hints?|wordle|connections|strands|hurdle|quordle|how to (watch|stream|buy)|where to (watch|stream|buy)|release date|applications? (are|is) open|giveaway|deals of the day|perfumes?|colognes?|fragrance\w*|mattress|vpn|laptop deal|podcast episode|weekly dose|open thread|sponsored|best live shows|grants?|amazon literary|most popular (posts|stories|essays|articles)|(nail|outfit|hair|makeup) ideas|branding|rebrands?|freelance\w*|adobe|openai|anthropic|nvidia|gpt-[\d.]+|data cent(er|re)s?|earnings|ipo|ftc|settlement|empowering writers|broke up|break ?up|breakup|divorc\w*|dating|most subscribed|branded videos|new owner|game pass)\b|^(where to find|how to (get|unlock|beat|find|make))\b|(\.\.\.|…)$/i;
// Local news about a private person who had a bad day.
export const SOMEONE = /^(?:(?:a|an|this|the)\s+)?(?:\d+-year-old\s+)?(?:wom[ae]n|m[ae]n|girl|boy|mom|mum|dad|mother|father|teen(?:ager)?|couple|bride|groom|passenger|driver|customer|student|teacher|employee|worker|school|police|tiktoker|influencer|redditor)\b/i;

const IN_ENGLISH = /\b(the|and|her|his|she|he|is|a|of|to|with|for)\b/i;
export const good = (s: string) => calm(s) && !BAD.test(s) && !NOT_LATIN.test(s);
const days = (iso?: string) => (iso ? (Date.now() - Date.parse(iso)) / 86400e3 : 0);

/** Every source at once (each is a different site), newest first, only recent posts with something to say. */
async function fromFeeds(list: Source[], o: { per: number; icon: string; k?: (name: string, title: string) => string; maxAge?: number }): Promise<Post[]> {
  const got = await Promise.all(
    list.map(async ([name, url, keep]) => {
      const xml = await text(url);
      if (!xml) {
        console.info(`    ${name}: unavailable`);
        return [];
      }
      return parseFeed(xml)
        .filter((e) => {
          const all = `${e.title} ${e.summary}`;
          return e.title && /^https?:\/\//.test(e.link) && e.summary.length >= 45 && !/^\s*(plus|\+)\b/i.test(e.summary) && days(e.date) <= (o.maxAge ?? 30) && (!keep || keep.test(e.title)) && good(all) && !FILLER.test(e.title) && !SOMEONE.test(e.title) && !SPORTY.test(e.title);
        })
        .slice(0, o.per)
        .map((e): Post => ({ k: o.k?.(name, e.title) ?? name, title: e.title, text: explain(e.summary.startsWith(e.title) ? e.summary.slice(e.title.length).trim() : e.summary, 280), img: e.img, icon: o.icon, links: [{ t: name, u: e.link.replace(/\?[^?]*\{\{.*$/, "") }] }))
        .filter((p) => p.text.length >= 40);
    }),
  );
  return got.flat();
}

/** "THE COOKIE CORRECTION" → "The cookie correction", keeping names that are always capitals. */
const KEEP_CAPS = /^(AI|A\.I\.|US|U\.S\.|UK|TV|DJ|FYP|GTA|BTS|K-POP|NYC|LA|IRL|DM|DMS|CEO|AO3|ADHD|MFA|UGC|GRWM|RSVP|IPO|HBO|NBA|WNBA)$/;
const NAMES = /\b(tiktok|youtube|instagram|snapchat|pinterest|spotify|disney|fortnite|roblox|netflix|hogwarts|christmas|gen z|gen zers|gen alpha|gen x|gen zer|new york|silicon valley|walmart|target|mrbeast|google|apple|openai|chatgpt|reddit|substack|starbucks|labubu|america|american|americans|harry styles|taylor swift|halloween|january|february|december)\b/gi;
const NAME_CASE: Record<string, string> = { tiktok: "TikTok", youtube: "YouTube", mrbeast: "MrBeast", openai: "OpenAI", chatgpt: "ChatGPT", "gen zers": "Gen Zers", "gen zer": "Gen Zer" };
function calmCaps(s: string, story = ""): string {
  if (s !== s.toUpperCase()) return s;
  // Names are capitalised in the story below the headline: borrow them from there.
  const names = new Map([...story.matchAll(/(?<=[\p{Ll},;] )[‘“"]?(\p{Lu}[\p{L}\d’'&-]*)/gu)].map((m) => [m[1].toLowerCase(), m[1]]));
  const low = s.replace(/[\p{L}\d.’'&]+/gu, (w) => (KEEP_CAPS.test(w) ? w : names.get(w.toLowerCase()) || w.toLowerCase()));
  return low.replace(NAMES, (m) => NAME_CASE[m.toLowerCase()] || m.toLowerCase().replace(/(^|\s)\w/g, (c) => c.toUpperCase())).replace(/(^[‘'"“]?|[:.?!]\s+[‘'"“]?)(\p{Ll})/gu, (_, a, c) => a + c.toUpperCase());
}

/** After School's daily Gen Z briefing: each blurb is a headline, who reported it, and a line on what's going on. */
async function afterSchool(): Promise<Post[]> {
  const xml = await text("https://afterschool.substack.com/feed");
  const out: Post[] = [];
  for (const item of (xml?.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 20)) {
    const letter = clean(tag(item, "link"));
    const body = tag(item, "content:encoded");
    for (const m of body.matchAll(/<p><strong><a [^>]*href="(https:\/\/[^"]+)"[^>]*>([\s\S]{8,160}?)<\/a><\/strong>\s*<em>,\s*([^<]{2,40})(?:<br\s*\/?>)?<\/em>([\s\S]*?)<\/p>/g)) {
      const title = calmCaps(clean(m[2]), clean(m[4]));
      // Two sentences at most: enough to know what it is, then the original.
      const why = firstSentences(clean(m[4]).replace(/\([^)]*\)/g, "").replace(/\s+([.,])/g, "$1"), 300);
      if (why.length < 60 || !good(`${title} ${why}`) || FILLER.test(title)) continue;
      out.push({ k: "Gen Z right now", title, text: why, icon: "bolt", links: [{ t: domain(m[1]), u: m[1] }, { t: "After School", u: letter }] });
    }
  }
  // The picture each original article shares when it's linked, a few sites at a time.
  for (const group of chunks(out, 8)) await Promise.all(group.map(async (p) => void (p.img = (await preview(p.links[0].u))?.img)));
  return out;
}

/** Artists featured by Booooooom, an art blog whose feed is a picture and a name. */
async function booooooom(): Promise<Post[]> {
  return parseFeed((await text("https://www.booooooom.com/feed/")) || "").flatMap((e) => {
    const m = e.title.match(/^[“"](.+)[”"] by (.+)$/) || e.title.match(/^()(.*Spotlight: .+)$/);
    if (!m || !e.img || !okay(e.title) || BAD.test(e.title)) return [];
    const who = m[2].replace(/^(Artist|Illustrator|Photographer) Spotlight: /, (_, w) => `${w} `).replace(/^(Artist|Illustrator|Photographer) /, (w) => w.toLowerCase());
    return [{ k: "Niche art", title: m[1] || cap(who.replace(/^\w+ /, "")), text: m[1] ? `A series by ${who}, picked out by the art blog Booooooom.` : `Work by ${who}, picked out by the art blog Booooooom.`, img: e.img, icon: "eye", links: [{ t: "Booooooom", u: e.link }] }];
  });
}

/** Brand-new memes, straight from Know Your Meme's feeds. */
async function knowYourMeme(): Promise<Post[]> {
  const out: Post[] = [];
  for (const url of ["https://knowyourmeme.com/newsfeed.rss", "https://knowyourmeme.com/memes.rss"]) {
    for (const e of parseFeed((await text(url)) || "")) {
      if (e.summary.length < 60 || !good(`${e.title} ${e.summary}`) || days(e.date) > 60) continue;
      out.push({ k: "New meme", title: e.title.replace(/^(What|Who) (.*?) Is All About$/, "$2"), text: explain(e.summary, 280), img: e.img, icon: "shades", links: [{ t: "Know Your Meme", u: e.link }] });
    }
  }
  return out;
}

const LIST_PARAMS = { prop: "pageviews|pageimages|description|extracts", pvipdays: "30", piprop: "thumbnail", pithumbsize: "500", exintro: "1", explaintext: "1", exsentences: "5", exlimit: "20" };
const reads = (p: any) => Object.values(p.pageviews || {}).reduce((a: number, b) => a + (Number(b) || 0), 0);

/** A page's opening line, then the line that ties it to the internet if the first one doesn't. */
function pageText(extract: string, need?: RegExp): string {
  // A luck or custom card has to say the superstition, not just what a black cat is.
  const point = need === LUCKY || need === CUSTOM ? need : ONLINE;
  const s = clean(extract).replace(/\s*\(\s*[;,]?\s*\)/g, "").split(/(?<=[.!?]["”]?)\s+(?=[\p{Lu}“"])/u);
  if (!s[0]) return "";
  const net = s.slice(1).find((x) => point.test(x));
  return firstSentences(point.test(s[0]) || !net ? s.slice(0, 3).join(" ") : `${s[0]} ${net}`, 320);
}

/** Pages from Wikipedia's lists, the ones people actually read this month first. */
async function fromLists(from: List[], o: { icon: string; views: number; top: number }): Promise<Post[]> {
  const seen = new Map<string, { views: number; post: Post }>();
  for (const { cat, k, need, skip } of from) {
    const pages = await query({ generator: "categorymembers", gcmtitle: `Category:${cat}`, gcmtype: "page", gcmlimit: "20", ...LIST_PARAMS }, 24).catch(() => []);
    const before = seen.size;
    for (const p of pages) {
      const title = shortTitle(String(p.title));
      const extract = String(p.extract || "");
      const about = `${p.title}. ${p.description || ""}. ${extract.slice(0, 700)}`;
      if (seen.has(title) || extract.length < 70 || GENERIC.test(title) || /^(List|Lists|Outline|Index|Glossary) of/i.test(p.title) || reads(p) < o.views) continue;
      if (!okay(about) || BAD.test(about) || LOCAL.test(about) || NOT_LATIN.test(title)) continue;
      // Trends, not biographies; and songs only when the page says how they blew up.
      if (/\(born\b|^(?:American|British|Canadian|English|Australian).*(singer|rapper|personality|influencer|youtuber)/i.test(`${p.description || ""} ${extract.slice(0, 160)}`)) continue;
      if (/\((?!fl\.)[^()]{0,60}\b\d{4}\s*[–-]\s*[^()]{0,30}\b\d{4}\)/.test(`${p.description || ""} ${extract.slice(0, 160)}`)) continue;
      if (/\b(song|single|album|EP|episode)\b/i.test(String(p.description || "")) && !/\b(tiktok\w*|viral|memes?)\b/i.test(extract)) continue;
      if ((need && !need.test(`${p.description || ""} ${extract}`)) || skip?.test(`${p.title} ${p.description || ""} ${extract.slice(0, 160)}`)) continue;
      seen.set(title, { views: reads(p), post: { k, title, sub: p.description ? cap(String(p.description)) : undefined, text: pageText(extract, need), img: httpsOnly(p.thumbnail?.source), icon: o.icon, links: [{ t: "Wikipedia", u: wikiLink(String(p.title)) }] } });
    }
    console.info(`    ${cat}: ${seen.size - before} of ${pages.length}`);
  }
  return [...seen.values()].sort((a, b) => b.views - a.views).slice(0, o.top).map((x) => x.post);
}

/** The memes of this year and last, by how much people looked them up. */
const memeLists = (date: string): List[] => {
  const y = Number(date.slice(0, 4));
  return [y, y - 1].map((n) => ({ cat: `Internet memes introduced in ${n}`, k: `Meme of ${n}`, need: ONLINE }));
};

/** What people do at this time of year (twelve grapes at midnight, lemon pigs, first-footing). */
async function seasonal(date: string): Promise<Post[]> {
  const month = Number(date.slice(5, 7));
  const season = SEASONS.find((s) => s.months.includes(month));
  if (!season) return [];
  const pinned = (await wikiDetails(season.pages))
    .filter((w) => okay(`${w.title} ${w.extract.slice(0, 300)}`))
    .map((w): Post => ({ k: season.k, title: shortTitle(w.title), sub: w.description ? cap(w.description) : undefined, text: firstSentences(clean(w.extract), 320), img: w.img, icon: "sparkle", links: [{ t: "Wikipedia", u: w.link }] }));
  return [...pinned, ...(await fromLists(season.from, { icon: "sparkle", views: 300, top: 40 }))];
}

/** The authors BookTok talks about most, romantasy to thrillers. Their best-read novels come from Open Library. */
const BOOKTOK_AUTHORS = [
  "Rebecca Yarros", "Sarah J. Maas", "Emily Henry", "Ali Hazelwood", "Freida McFadden", "Colleen Hoover", "Holly Black", "Lynn Painter", "Taylor Jenkins Reid", "Madeline Miller", "R. F. Kuang", "V. E. Schwab", "Suzanne Collins",
  "Victoria Aveyard", "Tahereh Mafi", "Stephanie Garber", "Lauren Roberts", "Alice Oseman", "Adam Silvera", "Matt Dinniman", "Travis Baldree", "Gabrielle Zevin", "TJ Klune", "Leigh Bardugo", "Casey McQuiston", "Jennifer L. Armentrout", "Hannah Grace", "Abby Jimenez",
];

/** Novels by BookTok's favourite authors, and the ones people picked up most this week, with what they're about. */
async function novels(): Promise<Post[]> {
  const fields = "key,title,author_name,first_publish_year,cover_i";
  const books: { w: any; k: string }[] = [];
  for (const a of BOOKTOK_AUTHORS) {
    const j = await get(`https://openlibrary.org/search.json?author=${encodeURIComponent(a)}&language=eng&sort=trending&limit=2&fields=${fields}`).catch(() => null);
    for (const w of j?.docs || []) if (w.author_name?.[0] === a) books.push({ w, k: "BookTok favourite" });
  }
  const week = await get("https://openlibrary.org/trending/weekly.json?limit=100").catch(() => null);
  for (const w of (week?.works || []) as any[]) if (w.first_publish_year >= 2010 && w.author_name?.length && !books.some((b) => b.w.key === w.key)) books.push({ w, k: "Everyone's reading" });
  const out: Post[] = [];
  for (const { w, k } of books.filter((b) => b.w.title && !/ \/ /.test(b.w.title) && !NOT_LATIN.test(b.w.title) && !/box set|collection|\d books|series set/i.test(b.w.title)).slice(0, 95)) {
    if (out.length >= 60) break;
    const d = await get(`https://openlibrary.org${w.key}.json`).catch(() => null);
    const about = clean(String(d?.description?.value || d?.description || "").split(/\n-{3,}|\(\[source|\[source|\*\*Also|\n\s*Contains/i)[0].replace(/[*_]{1,2}/g, ""));
    const subjects = (d?.subjects || []).join(" ");
    if (about.length < 80 || NOT_LATIN.test(about) || !IN_ENGLISH.test(about) || (k !== "BookTok favourite" && !/fiction|romance|fantasy|novel/i.test(subjects)) || /nonfiction|self-help/i.test(subjects) || !okay(`${w.title} ${about}`) || BAD.test(about) || /dark romance|erotic|explicit|trigger warning/i.test(`${about} ${subjects}`)) continue;
    out.push({ k, title: String(w.title).replace(/:(?=\S)/g, ": "), sub: `${w.author_name[0]}, ${w.first_publish_year}`, text: firstSentences(about, 300), img: w.cover_i ? `https://covers.openlibrary.org/b/id/${w.cover_i}-L.jpg` : undefined, icon: "book", links: [{ t: "Open Library", u: `https://openlibrary.org${w.key}` }] });
  }
  return out;
}

const BOOK_PAGES = ["BookTok", "Romantasy", "Cozy fantasy", "Archive of Our Own", "Hopepunk"];

/** Builds and saves every culture feed. A source that's down only costs its own cards. */
export async function buildCulture(date: string, r: Rand, write = true): Promise<Map<FeedId, Post[]>> {
  const t0 = Date.now();
  const list = async (name: string, fn: () => Promise<Post[]>) => (await attempt(name, fn)) || [];
  console.info("  culture: feeds");
  // Different sites, so these can all be read at the same time; Wikipedia's lists follow one by one.
  const [briefing, pulse, tiktokNews, kym, bookNews, videos, artNews, finds, sky, searches, shelf] = await Promise.all([
    list("After School", afterSchool),
    list("Pulse", () => fromFeeds(PULSE, { per: 5, icon: "shades" })),
    list("TikTok news", () => fromFeeds(TIKTOK, { per: 14, icon: "bolt", k: (_, title) => (/tiktok/i.test(title) ? "On TikTok" : "Going viral"), maxAge: 14 })),
    list("Know Your Meme", knowYourMeme),
    list("Book news", () => fromFeeds(BOOKS, { per: 8, icon: "book", k: (_, title) => (/booktok|tiktok/i.test(title) ? "BookTok" : "Book talk"), maxAge: 400 })),
    list("YouTube culture", () => youtube(r, CULTURE_CHANNELS, CULTURE_CHANNELS.length, 4, 330, true)),
    list("Niche art", async () => [...(await fromFeeds(NICHE_ART, { per: 9, icon: "eye", k: () => "Niche art", maxAge: 45 })), ...(await booooooom())]),
    list("Web finds", () => fromFeeds(WEB_FINDS, { per: 9, icon: "compass", k: () => "Found online", maxAge: 30 })),
    list("Bluesky", bluesky),
    list("Google Trends", () => googleTrends(r)),
    list("Open Library", novels),
  ]);
  const lists = new Map<FeedId, Post[]>();
  for (const [id, o] of Object.entries(LISTS) as [FeedId, NonNullable<(typeof LISTS)[FeedId]>][]) {
    console.info(`  culture: ${id}`);
    lists.set(id, await list(id, () => fromLists(o.from, o)));
  }
  console.info("  culture: memes, season, books");
  const memes = await list("Memes", () => fromLists(memeLists(date), { icon: "shades", views: 1200, top: 70 }));
  const season = await list("Season", () => seasonal(date));
  const bookPages = (await wikiDetails(BOOK_PAGES).catch(() => [])).filter((w) => okay(w.extract)).map((w): Post => ({ k: "BookTok", title: shortTitle(w.title), sub: w.description ? cap(w.description) : undefined, text: firstSentences(clean(w.extract), 300), img: w.img, icon: "book", links: [{ t: "Wikipedia", u: w.link }] }));

  const all: [FeedId, Post[]][] = [
    ["trends", [...briefing, ...sky, ...searches]],
    ["pulse", pulse],
    ["tiktok", [...tiktokNews, ...(lists.get("tiktok") || [])]],
    ["newmemes", [...kym, ...memes]],
    ["booktok", [...bookPages, ...bookNews, ...shelf]],
    ["youtube", videos],
    ["aesthetics", lists.get("aesthetics") || []],
    ["slang", lists.get("slang") || []],
    ["rituals", [...season, ...(lists.get("rituals") || [])]],
    ["lore", lists.get("lore") || []],
    ["nicheart", [...artNews, ...(lists.get("nicheart") || [])]],
    ["webfinds", finds],
  ];
  // The same trend can sit on several lists: it's one card, in the first group that has it.
  const seen = new Set<string>();
  const out = new Map<FeedId, Post[]>();
  for (const [id, posts] of all) {
    const own = posts.filter((p) => p.text && !seen.has(p.title.toLowerCase()) && seen.add(p.title.toLowerCase())).map((p) => ({ ...p, title: noEmoji(p.title), text: /[\p{L}\d%)]$/u.test(p.text) ? `${p.text}.` : p.text }));
    out.set(id, shuffle(r, own));
    if (write) await writeFeed(id, out.get(id)!);
  }
  console.info(`  culture built in ${Math.round((Date.now() - t0) / 1000)}s: ${[...out].map(([id, p]) => `${id} ${p.length}`).join(", ")}`);
  return out;
}
