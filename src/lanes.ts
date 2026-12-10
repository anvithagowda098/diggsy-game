// The endless lanes. Each one draws questions at random from its genres; Chaos draws from all of them.

import { GENRES, type Genre, type LaneId } from "./types.ts";

export type LaneKey = LaneId | "chaos";
export type Lane = { id: LaneKey; icon: string; name: string; tag: string; color: string; genres: Genre[] };

export const LANES: Lane[] = [
  { id: "trending", icon: "bolt", name: "This week online", tag: "Memes, slang, who everyone's googling", color: "pink", genres: ["trending"] },
  { id: "life", icon: "leaf", name: "Weird life", tag: "Animals, plants, microbes", color: "lime", genres: ["life"] },
  { id: "brain", icon: "brain", name: "Brain bugs", tag: "Biases, illusions, phobias", color: "lilac", genres: ["brain"] },
  { id: "tech", icon: "chip", name: "Online lore", tag: "Games, code, the early web", color: "blue", genres: ["tech", "games"] },
  { id: "words", icon: "book", name: "Word nerd", tag: "Where words come from", color: "coral", genres: ["words"] },
  { id: "history", icon: "hourglass", name: "History's weird corners", tag: "Dates, firsts, lost things", color: "orange", genres: ["history"] },
  { id: "maps", icon: "map", name: "Map brain", tag: "Flags, capitals, landmarks", color: "mint", genres: ["maps"] },
  { id: "chaos", icon: "dice", name: "Chaos mode", tag: "Memes to moons, all mixed", color: "yellow", genres: GENRES },
];

export const laneById = (id: string) => LANES.find((l) => l.id === id);
