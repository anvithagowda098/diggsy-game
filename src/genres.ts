// How each genre and question format looks: its name, icon and colour.

import type { Format, Genre } from "./types.ts";
import type { IconName } from "./icons.ts";

export const GENRE: Record<Genre, { name: string; icon: IconName; color: string }> = {
  trending: { name: "This week online", icon: "bolt", color: "pink" },
  world: { name: "Out there", icon: "compass", color: "lime" },
  space: { name: "Space", icon: "planet", color: "blue" },
  physics: { name: "Physics", icon: "atom", color: "lilac" },
  life: { name: "Weird life", icon: "leaf", color: "lime" },
  brain: { name: "Brain bugs", icon: "brain", color: "pink" },
  maths: { name: "Maths", icon: "sigma", color: "yellow" },
  tech: { name: "Online lore", icon: "chip", color: "mint" },
  games: { name: "Games", icon: "gamepad", color: "orange" },
  words: { name: "Word nerd", icon: "book", color: "coral" },
  history: { name: "History", icon: "hourglass", color: "orange" },
  maps: { name: "Maps", icon: "map", color: "mint" },
};

export const FORMAT: Record<Format, string> = {
  bigger: "Which is bigger",
  first: "Which came first",
  link: "What links these",
  origin: "Word origins",
  phobia: "Phobias",
  spot: "Spot the real one",
  myth: "Myth or fact",
  means: "What it means",
  where: "Where it blew up",
  memepic: "Name the meme",
  who: "Who's this",
  whatis: "What is it",
  why: "Why it's trending",
  blank: "Fill the headline",
  scene: "What's going on",
  reason: "But why",
  backstory: "How it started",
  crowd: "Whose thing is it",
  finish: "Finish it",
  flag: "Whose flag",
  capital: "Capitals",
  landmark: "Where in the world",
  currency: "Money talk",
  maker: "Who made it",
  when: "When was it",
};
