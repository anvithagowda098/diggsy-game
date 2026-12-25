// The shapes the build script writes and the page plays.
// Every answer key is computed from data (Wikidata, Wikipedia, word lists, arithmetic).
// AI only rewords: a myth into a claim, a fake title in "Real or cap".
// `label` is the short context on a round's sticker; `icon` is its picture.

export type Card = { title: string; sub: string; value: number; link: string; img?: string };

type Base = { label?: string; icon?: string; prompt: string };

export type Round =
  | (Base & { kind: "hol"; a: Card; b: Card; unit: string })
  | (Base & { kind: "what"; title: string; options: string[]; answer: number; extract: string; link: string; img?: string; blur?: boolean })
  | (Base & { kind: "realfake"; title: string; blurb: string; real: boolean; reveal: string; link?: string; img?: string })
  | (Base & { kind: "guess"; title: string; answer: number; unit: string; link: string; img?: string; year?: boolean; why?: string })
  | { kind: "quiz"; q: Quiz; label?: string; icon?: string };

export type Hole = { title: string; extract: string; link: string; img?: string };

export type Dig = {
  n: number; // Dig #n, counted from the first one ever built
  date: string; // the IST date it drops (YYYY-MM-DD)
  drop?: string; // when it goes live (ISO). Digs are built a day or two early; older ones without this are already out
  dataDate: string; // the day most numbers are from (UTC)
  rounds: Round[];
  hole: Hole; // the rabbit hole after the last round
  builtAt: string;
};

export const ROUND_NAMES: Record<Round["kind"], string> = {
  hol: "Higher or lower",
  what: "What is it?",
  realfake: "Real or cap",
  guess: "Closest guess",
  quiz: "Quiz",
};

// ---------- questions (the Daily Dig, the endless lanes and pop quizzes in Scroll) ----------

export type Genre = "trending" | "world" | "space" | "physics" | "life" | "brain" | "maths" | "tech" | "games" | "words" | "history" | "maps";
export const GENRES: Genre[] = ["trending", "world", "space", "physics", "life", "brain", "maths", "tech", "games", "words", "history", "maps"];

/**
 * bigger / first: two things, one wins on a number (shown on reveal as `v`).
 * link: what joins the clues. origin: which language gave English a word.
 * phobia: what a phobia is the fear of. spot: which of two statements is true.
 * myth: myth or fact.
 */
export type Format =
  | "bigger" | "first" | "link" | "origin" | "phobia" | "spot" | "myth"
  // this week on the internet
  | "means" | "where" | "memepic" | "who" | "whatis" | "why" | "blank"
  // written by the content engine (scripts/engine) from two sources each
  | "scene" | "reason" | "backstory" | "crowd" | "finish"
  // the lanes
  | "flag" | "capital" | "landmark" | "currency" | "maker" | "when";
export type Opt = { t: string; sub?: string; img?: string; v?: string };
export type Quiz = {
  f: Format;
  g: Genre;
  prompt: string;
  clue?: string; // the thing being asked about (a word, a statement)
  clues?: string[]; // several things (What links these?)
  opts: Opt[];
  answer: number;
  why: string; // one line, shown on reveal
  link: string; // dig deeper
  img?: string; // shown with the answer
  pic?: string; // shown with the question (a flag, a face, a meme)
  tag?: string; // the sticker, when it says more than the genre ("Niche corner")
  about?: string; // the thing itself, so the same subject never comes back reworded
};
export type QuizSet = { id: Genre; builtAt: string; qs: Quiz[] };

/** A year (or closest number) to guess. Only the Daily Dig uses these. */
export type Estimate = { g: Genre; prompt: string; title: string; answer: number; unit: string; year?: boolean; why: string; link: string; img?: string };

// ---------- the Scroll feed ----------

export type Link = { t: string; u: string };
/** One card: a kicker (where it's from), a title, an explanation and where to read more. */
export type Post = { k: string; title: string; text: string; links: Link[]; img?: string; sub?: string; icon?: string };
export type FeedId =
  // the culture half (scripts/culture.mts)
  | "trends" | "pulse" | "tiktok" | "newmemes" | "booktok" | "youtube" | "aesthetics" | "slang" | "rituals" | "lore" | "nicheart" | "webfinds"
  // the random half (scripts/feed.mts)
  | "hn" | "reads" | "watch" | "facts" | "myths" | "today" | "words" | "art"
  | "space" | "physics" | "life" | "brain" | "maths" | "tech" | "games" | "music" | "stories" | "history" | "maps" | "weird";
/** What the internet is into now: half of Scroll. The rest is the random half. */
export const CULTURE_IDS: FeedId[] = ["trends", "pulse", "tiktok", "newmemes", "booktok", "youtube", "aesthetics", "slang", "rituals", "lore", "nicheart", "webfinds"];
export const FEED_IDS: FeedId[] = [...CULTURE_IDS, "hn", "reads", "watch", "facts", "myths", "today", "words", "art", "space", "physics", "life", "brain", "maths", "tech", "games", "music", "stories", "history", "maps", "weird"];
export type Feed = { id: FeedId; builtAt: string; posts: Post[] };

// ---------- pools (endless lanes and the Scroll feed) ----------

export type PoolId = "games" | "pokemon" | "music" | "artists" | "anime" | "characters" | "wiki" | "topics" | "memes" | "oddities" | "repos" | "books";
export const POOL_IDS: PoolId[] = ["games", "pokemon", "music", "artists", "anime", "characters", "wiki", "topics", "memes", "oddities", "repos", "books"];

/**
 * One thing in a pool. `value` is the number a question compares (players, fans,
 * reads, cm, stars, year; chart rank for songs). Oddities use `real` instead.
 * `group` is a sub-list: the country of a chart, the category of a topic.
 */
export type Item = { title: string; sub: string; value: number; link: string; img?: string; text?: string; real?: boolean; group?: string };

export type Pool = { id: PoolId; builtAt: string; items: Item[] };

export type LaneId = Genre;

// ---------- the typed practice rounds (/train/) ----------

/**
 * One answer you can type. n: its name, v: how many people a day look it up on Wikipedia,
 * w: how well known it is (v blended with how many languages cover it),
 * a: other names, d: one line about it, i: a picture (thumb.wikimedia.org/wikipedia/...),
 * t: the article's title when it isn't just the name, x: fine to say, but not one we teach.
 */
export type GymItem = { n: string; v: number; w: number; a?: string[]; d?: string; i?: string; t?: string; x?: 1 };
/** Items run from best to least known. Countries come with their own prompts: which items fit each. */
export type GymAsk = { k: string; p: string; m: number[] };
export type GymFile = { id: string; items: GymItem[]; asks?: GymAsk[] };
/** public/gym/index.json: the prompts there are. obv: good for "what would everyone say", easy: a fair one to open with. */
export type GymList = { id: string; prompt: string; icon: string; color: string; strip?: string[]; obv?: boolean; easy?: boolean };
