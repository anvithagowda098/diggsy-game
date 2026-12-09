// The shape of one day's Dig. The build script writes it, the page plays it.
// Every answer comes from data (Wikipedia reads, chart positions, player counts,
// the real Unusual-articles list). AI only ever writes the fake in "Real or fake",
// and the reveal says so. `label` overrides the round's display name.

export type Card = { title: string; sub: string; value: number; link: string };

export type Round =
  | {
      kind: "hol"; // higher or lower
      label?: string;
      prompt: string;
      a: Card;
      b: Card;
      unit: string; // "reads", "fans"...
      source: string;
    }
  | {
      kind: "what"; // four options, one true
      label?: string;
      prompt: string;
      title: string;
      options: string[];
      answer: number;
      extract: string;
      link: string;
      source: string;
    }
  | {
      kind: "realfake";
      label?: string;
      prompt: string;
      title: string;
      blurb: string;
      real: boolean;
      reveal: string; // shown after the guess
      link?: string; // only for real articles
      source: string;
    }
  | {
      kind: "guess"; // closest guess on a number
      label?: string;
      prompt: string;
      title: string;
      answer: number;
      unit: string; // "players"
      link: string;
      source: string;
    };

export type Hole = { title: string; extract: string; link: string };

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
  realfake: "Real or fake",
  guess: "Closest guess",
};
