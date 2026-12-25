// The two endless lanes, on the Train page. Each one draws questions at random from its genres.

import { GENRES, type Genre } from "./types.ts";

export type LaneKey = "trending" | "chaos";
export type Lane = { id: LaneKey; icon: string; name: string; tag: string; color: string; genres: Genre[] };

export const LANES: Lane[] = [
  { id: "trending", icon: "bolt", name: "This week online", tag: "Memes, slang, who everyone's googling", color: "blue", genres: ["trending"] },
  { id: "chaos", icon: "dice", name: "Chaos mode", tag: "Memes to moons, all mixed", color: "orange", genres: GENRES },
];

export const laneById = (id: string) => LANES.find((l) => l.id === id);
