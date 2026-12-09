// How each pool reads on screen: its icon, its higher-or-lower question and its card tag.

import type { Item, PoolId } from "./types.ts";
import type { IconName } from "./icons.ts";
import { fmt, rand } from "./ui.ts";

export type HL = { q: string; more: string; less: string; unit: string; year?: boolean };
type Spec = { icon: IconName; hl?: HL; tag: (i: Item) => string };

const counts = (q: string, unit: string): HL => ({ q, more: "More", less: "Fewer", unit });

export const POOL: Record<PoolId, Spec> = {
  games: { icon: "gamepad", hl: counts("More or fewer playing at once?", "playing"), tag: (i) => `${fmt(i.value)} playing at once` },
  pokemon: { icon: "ruler", hl: { q: "Taller or shorter?", more: "Taller", less: "Shorter", unit: "cm" }, tag: (i) => `${fmt(i.value)} cm tall` },
  music: { icon: "vinyl", tag: (i) => `#${i.value} in ${i.group || "the charts"}` },
  artists: { icon: "mic", hl: counts("More or fewer fans?", "fans"), tag: (i) => `${fmt(i.value)} fans` },
  anime: { icon: "onigiri", hl: counts("More or fewer fans?", "fans"), tag: (i) => `${fmt(i.value)} fans` },
  characters: { icon: "star", hl: counts("More or fewer fans?", "fans"), tag: (i) => `${fmt(i.value)} fans` },
  wiki: { icon: "crown", hl: counts("More or fewer reads?", "reads"), tag: (i) => `${fmt(i.value)} reads in a day` },
  topics: { icon: "compass", hl: counts("More or fewer views?", "views"), tag: (i) => i.group || "Rabbit hole" },
  memes: { icon: "shades", hl: counts("More or fewer views?", "views"), tag: (i) => `${fmt(i.value)} views` },
  oddities: { icon: "cap", tag: () => rand(["Real article", "Certified weird", "Not made up", "Somehow real"]) },
  repos: { icon: "branch", hl: counts("More or fewer stars?", "stars"), tag: (i) => `${fmt(i.value)} stars` },
  books: { icon: "book", hl: { q: "More or fewer readers?", more: "More", less: "Fewer", unit: "readers" }, tag: (i) => i.group || "Books" },
};

/** A number the way its pool shows it: years stay plain, counts go 52.7K. */
export const show = (hl: HL | undefined, n: number) => (hl?.year ? String(n) : fmt(n));
