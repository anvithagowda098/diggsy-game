// Where the content engine looks. A list of places, never of topics: what they talk about
// today decides what Diggsy asks about.
//
// Only open feeds and keyless public APIs, read at a polite pace. TikTok, Instagram, X and
// Reddit have no free open feed (Reddit's robots.txt refuses every crawler, TikTok's research
// API is for non-profit researchers, X charges per read), so what happens there arrives
// through the places that write about it. Nothing here pretends to be a browser.

/** online: internet culture. world: the wider world. both: a place that covers either. */
export type Side = "online" | "world" | "both";
export type Source = {
  name: string;
  url: string;
  side: Side;
  /** Only titles that match, for places that also cover plenty Diggsy doesn't want. */
  keep?: RegExp;
  /** A small, devoted corner: something only it covers can still be worth asking about. */
  niche?: boolean;
  /** Days back to read. Essays about old things don't go stale; trend reports do. */
  age?: number;
};

const NET = /\b(tiktok\w*|viral|memes?|trends?|trending|\w+core|aesthetic\w*|influencers?|creators?|internet|online|gen z|gen alpha|obsess\w*|instagram|youtube\w*|reddit\w*|fandoms?|fans?|discord|tumblr|pinterest|slang|subculture\w*|communit\w*)\b/i;

export const SOURCES: Source[] = [
  // ---------- internet culture ----------
  { name: "Know Your Meme", url: "https://knowyourmeme.com/memes.rss", side: "online" },
  { name: "Know Your Meme News", url: "https://knowyourmeme.com/newsfeed.rss", side: "online" },
  { name: "Garbage Day", url: "https://www.garbageday.email/feed", side: "online" },
  { name: "Embedded", url: "https://embedded.substack.com/feed", side: "online" },
  { name: "After School", url: "https://afterschool.substack.com/feed", side: "online" },
  { name: "Links I Would Gchat You", url: "https://linksiwouldgchatyou.substack.com/feed", side: "online" },
  { name: "User Mag", url: "https://www.usermag.co/feed", side: "online" },
  { name: "Etymology Nerd", url: "https://etymology.substack.com/feed", side: "online", niche: true, age: 120 },
  { name: "Slate ICYMI", url: "https://feeds.megaphone.fm/ICYMI", side: "online", age: 45 },
  { name: "Search Engine", url: "https://feeds.megaphone.fm/search-engine", side: "both", age: 120 },
  { name: "Daily Dot", url: "https://www.dailydot.com/feed/", side: "online", keep: NET },
  { name: "Mashable", url: "https://mashable.com/feeds/rss/digital-culture", side: "online", keep: NET },
  { name: "Dexerto", url: "https://www.dexerto.com/entertainment/feed/", side: "online", keep: NET },
  { name: "Tubefilter", url: "https://www.tubefilter.com/feed/", side: "online" },
  { name: "Dazed", url: "https://www.dazeddigital.com/rss", side: "online" },
  { name: "i-D", url: "https://i-d.co/feed/", side: "online" },
  { name: "Nylon", url: "https://www.nylon.com/rss", side: "online" },
  { name: "Bustle", url: "https://www.bustle.com/rss", side: "online", keep: NET },
  { name: "Teen Vogue", url: "https://www.teenvogue.com/feed/rss", side: "online", keep: NET },
  { name: "Highsnobiety", url: "https://www.highsnobiety.com/feeds/rss", side: "online" },
  { name: "Vox Culture", url: "https://www.vox.com/rss/culture/index.xml", side: "online" },
  { name: "Slate Technology", url: "https://slate.com/feeds/technology.rss", side: "online", keep: NET },
  { name: "The Mary Sue", url: "https://www.themarysue.com/feed/", side: "online", keep: NET },
  { name: "Tumblr Fandom", url: "https://fandom.tumblr.com/rss", side: "online", niche: true },
  { name: "Book Riot BookTok", url: "https://bookriot.com/tag/booktok/feed/", side: "online", age: 500 },
  { name: "Book Riot", url: "https://bookriot.com/feed/", side: "online" },
  { name: "Reactor", url: "https://reactormag.com/feed/", side: "online" },
  { name: "Aftermath", url: "https://aftermath.site/rss/", side: "online" },
  { name: "Polygon", url: "https://www.polygon.com/rss/index.xml", side: "online", keep: NET },
  { name: "Kotaku", url: "https://kotaku.com/rss", side: "online", keep: NET },
  { name: "PC Gamer", url: "https://www.pcgamer.com/rss/", side: "online", keep: NET },
  { name: "404 Media", url: "https://www.404media.co/rss/", side: "online" },
  { name: "Rest of World", url: "https://restofworld.org/feed/latest/", side: "online" },
  { name: "Wired Culture", url: "https://www.wired.com/feed/category/culture/latest/rss", side: "online" },
  { name: "Eater", url: "https://www.eater.com/rss/index.xml", side: "both" },
  { name: "InsideHook", url: "https://www.insidehook.com/feed", side: "both", keep: /\b(why|how|culture|collect\w*|obsess\w*|niche|communit\w*|trend\w*|subculture\w*)\b/i },
  { name: "Tedium", url: "https://feed.tedium.co/", side: "online", niche: true, age: 120 },
  { name: "Waxy", url: "https://waxy.org/feed/", side: "online", niche: true },
  { name: "Kottke", url: "https://feeds.kottke.org/main", side: "both" },
  { name: "MetaFilter", url: "https://feeds.feedburner.com/Metafilter", side: "both", niche: true },
  { name: "The Pudding", url: "https://pudding.cool/feed/index.xml", side: "online", niche: true, age: 400 },
  { name: "Internet Archive", url: "https://blog.archive.org/feed/", side: "online", niche: true, age: 60 },

  // ---------- the wider world ----------
  { name: "Atlas Obscura", url: "https://www.atlasobscura.com/feeds/latest", side: "world", age: 400 },
  { name: "Atlas Obscura Places", url: "https://www.atlasobscura.com/feeds/places", side: "world", age: 400 },
  { name: "Public Domain Review", url: "https://publicdomainreview.org/rss.xml", side: "world", niche: true, age: 4000 },
  { name: "JSTOR Daily", url: "https://daily.jstor.org/feed/", side: "world", age: 400 },
  { name: "Sapiens", url: "https://www.sapiens.org/feed/", side: "world", niche: true, age: 400 },
  { name: "Smithsonian", url: "https://www.smithsonianmag.com/rss/latest_articles/", side: "world", age: 200 },
  { name: "Messy Nessy", url: "https://www.messynessychic.com/feed/", side: "world", niche: true, age: 400 },
  { name: "Open Culture", url: "https://www.openculture.com/feed", side: "world", age: 200 },
  { name: "Mental Floss", url: "https://www.mentalfloss.com/feed", side: "world", age: 200 },
  { name: "99% Invisible", url: "https://feeds.simplecast.com/BqbsxVfO", side: "world", age: 900 },
  { name: "Gastropod", url: "https://www.gastropod.com/feed/", side: "world", niche: true, age: 1500 },
  { name: "Taste", url: "https://tastecooking.com/feed/", side: "world", age: 200 },
  { name: "Bandcamp Daily", url: "https://daily.bandcamp.com/feed", side: "world", niche: true, age: 120 },
  { name: "Colossal", url: "https://www.thisiscolossal.com/feed/", side: "world", age: 120 },
  { name: "My Modern Met", url: "https://mymodernmet.com/feed/", side: "world", age: 60 },
  { name: "Hackaday", url: "https://hackaday.com/blog/feed/", side: "world", niche: true, age: 60 },
  { name: "Damn Interesting", url: "https://www.damninteresting.com/feed/", side: "world", niche: true, age: 4000 },
  { name: "Futility Closet", url: "https://www.futilitycloset.com/feed/", side: "world", niche: true, age: 400 },
  { name: "Language Log", url: "https://languagelog.ldc.upenn.edu/nll/?feed=rss2", side: "world", niche: true, age: 60 },
  { name: "Lit Hub", url: "https://lithub.com/feed/", side: "world", age: 60 },
  { name: "Nautilus", url: "https://nautil.us/feed/", side: "world", age: 120 },
  { name: "Aeon", url: "https://aeon.co/feed.rss", side: "world", age: 200 },
  { name: "Psyche", url: "https://psyche.co/feed.rss", side: "world", age: 200 },
  { name: "Noema", url: "https://www.noemamag.com/feed/", side: "world", age: 200 },
  { name: "The Conversation Arts", url: "https://theconversation.com/us/arts/articles.atom", side: "world", age: 120 },
  { name: "Sixth Tone", url: "https://www.sixthtone.com/rss", side: "both", keep: /\b(young|youth|trend\w*|online|craze|gen z|craft|tradition\w*|food|culture|hobby|hobbies|fans?)\b/i, age: 60 },
  { name: "Dezeen", url: "https://www.dezeen.com/feed/", side: "world", age: 45 },
  { name: "Low-tech Magazine", url: "https://solar.lowtechmagazine.com/posts/index.xml", side: "world", niche: true, age: 4000 },
  { name: "New Scientist", url: "https://www.newscientist.com/feed/home/", side: "world", age: 60 },
  { name: "Science News", url: "https://www.sciencenews.org/feed", side: "world", age: 60 },
  { name: "Neatorama", url: "https://www.neatorama.com/feed/", side: "world", age: 60 },
  { name: "Laughing Squid", url: "https://laughingsquid.com/feed/", side: "world", age: 60 },
  { name: "The Marginalian", url: "https://www.themarginalian.org/feed/", side: "world", niche: true, age: 120 },
  { name: "Aesthetics for Birds", url: "https://aestheticsforbirds.com/feed/", side: "world", niche: true, age: 1000 },
  { name: "Material World", url: "https://edconway.substack.com/feed", side: "world", niche: true, age: 400 },
];

/** Lemmy: open communities, much like subreddits. Their top posts of the month say what people are into. */
export const LEMMY: [community: string, side: Side][] = [["til@lemmy.world", "world"], ["wikipedia@lemmy.world", "world"], ["mildlyinteresting@lemmy.world", "world"], ["historyphotos@piefed.social", "world"]];

/** Searches for YouTube (needs the optional key). Shapes of video, not subjects, in several countries. */
export const YT_SHAPES = ["the internet is obsessed with", "explaining the trend", "a strange community you've never heard of", "rabbit hole explained", "the history of a weird tradition", "niche hobby documentary"];
export const YT_REGIONS = ["US", "GB", "AU", "PH", "NG", "CA", "SG", "ZA"];
