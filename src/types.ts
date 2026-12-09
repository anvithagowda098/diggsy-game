// The shapes the build script writes and the page plays.
// Every answer comes from data. AI only ever writes a fake title in "Real or cap".
// `label` is the short context on a round's sticker; `icon` is its picture.

export type Card = { title: string; sub: string; value: number; link: string; img?: string };

type Base = { label?: string; icon?: string; prompt: string };

export type Round =
  | (Base & { kind: "hol"; a: Card; b: Card; unit: string })
  | (Base & { kind: "what"; title: string; options: string[]; answer: number; extract: string; link: string; img?: string; blur?: boolean })
  | (Base & { kind: "realfake"; title: string; blurb: string; real: boolean; reveal: string; link?: string; img?: string })
  | (Base & { kind: "guess"; title: string; answer: number; unit: string; link: string; img?: string });

export type Hole = { title: string; extract: string; link: string; img?: string };

export type Dig = {
  n: number; // Dig #n, counted from the first one ever built
  date: string; // the IST date it drops (YYYY-MM-DD)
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
};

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

export type LaneId = "games" | "music" | "anime" | "wiki" | "memes" | "oddities" | "side";
