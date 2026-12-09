// The endless lanes in "Clock the internet". Shared by the page builder and the game.
// Each lane mixes a few pools at random; Chaos mixes all of them.

import { POOL_IDS, type LaneId, type PoolId } from "./types.ts";

export type LaneKey = LaneId | "chaos";
export type Lane = { id: LaneKey; icon: string; name: string; tag: string; color: string; pools: PoolId[] };

export const LANES: Lane[] = [
  { id: "games", icon: "gamepad", name: "Gamer brain", tag: "Players and Pokémon", color: "lime", pools: ["games", "pokemon"] },
  { id: "music", icon: "vinyl", name: "On repeat", tag: "Songs and fanbases", color: "pink", pools: ["music", "artists"] },
  { id: "anime", icon: "onigiri", name: "Anime arc", tag: "Shows and characters", color: "orange", pools: ["anime", "characters"] },
  { id: "wiki", icon: "crown", name: "Main character", tag: "Who's trending", color: "blue", pools: ["wiki"] },
  { id: "memes", icon: "shades", name: "Meme lore", tag: "Meme vs meme", color: "mint", pools: ["memes"] },
  { id: "oddities", icon: "cap", name: "Real or cap", tag: "Real or fake?", color: "lilac", pools: ["oddities"] },
  { id: "side", icon: "map", name: "Side quest", tag: "Random rabbit holes", color: "coral", pools: ["topics", "repos", "books"] },
  { id: "chaos", icon: "dice", name: "Chaos mode", tag: "All of it", color: "yellow", pools: POOL_IDS },
];

export const laneById = (id: string) => LANES.find((l) => l.id === id);
