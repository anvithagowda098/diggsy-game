// Layer 2, the first cut: is this a thing, and could anyone care? Plain counting (how many
// places, how fresh, how unusual) gets hundreds of finds down to a list worth reading.

import { shuffle, type Rand } from "../lib.mts";
import type { Topic } from "./find.mts";

export type Stage = "breaking" | "rising" | "established" | "niche" | "evergreen";
export type Half = "online" | "world";
export const AREAS = ["food", "fashion", "music", "games", "books", "screen", "art", "places", "history", "science", "language", "habits", "hobbies", "web", "nature", "rituals"] as const;
export type Area = (typeof AREAS)[number];
export type Judged = Topic & { subject: string; half: Half; stage: Stage; area: Area; wow: number; play: number; share: number; before: string[] };

/** Titles that promise a story, a habit or a puzzle rather than an announcement. */
const CURIOUS = /\b(why|how|secret\w*|strange\w*|weird\w*|odd\w*|obsess\w*|tradition\w*|ritual\w*|superstition\w*|forgotten|lost|hidden|unusual|bizarre|mystery|mysterious|myth\w*|legend\w*|cult|subculture\w*|underground|collect\w*|fans?|fandoms?|slang|meme\w*|trend\w*|communit\w*|people (are|who)|origin\w*|invent\w*|banned|accidental\w*|surprising\w*|once|craze|craft\w*|made (of|from)|villag\w*|island|\w+core)\b/i;

/** News about companies, gadgets, policy or a film's marketing: plenty of it, and none of it is a pastime. */
const NEWSY = /\b(AI|A\.I\.|LLMs?|ChatGPT|OpenAI|Google|Microsoft|Meta|Apple|Amazon|Spotify|Netflix|Marvel|Avengers|startups?|app|researchers?|scientists? (find|discover|invent|develop)\w*|regulat\w*|surveillance|lawsuit|sues?|court|cops?|remake|soundtrack|original score|docuseries|exhibition|menu|sneakers?|collection|renovat\w*|architects?|interview|q&a|top \d+|\d+ (books|songs|movies|films|shows|games|things|traditions|locations)|best of|of 20\d\d|most viewed)\b/i;

export function prescore(t: Topic, now = Date.now()): number {
  const days = t.newest ? (now - Date.parse(t.newest)) / 86400e3 : 30;
  const lead = t.finds[0];
  return (
    Math.min(3, t.hosts.length - 1) * 2 +
    t.signals.length * 1.5 +
    (t.side === "online" ? Math.max(0, 3 - days / 6) : 0.5) +
    (t.niche ? 1.5 : 0) +
    (t.finds.some((f) => CURIOUS.test(f.title)) ? 2 : 0) +
    (CURIOUS.test(lead.text) ? 0.7 : 0) +
    (lead.text.length >= 160 ? 0.8 : 0) -
    (t.finds.every((f) => NEWSY.test(f.title)) ? 4 : NEWSY.test(lead.text) ? 1 : 0)
  );
}

/** The best of each half, from many different places: at most four subjects from any one source. */
export function shortlist(topics: Topic[], r: Rand, each: number): Topic[] {
  const out: Topic[] = [];
  for (const side of ["online", "world"] as const) {
    const per = new Map<string, number>();
    const mine = topics.filter((t) => t.side === side || t.side === "both").map((t) => ({ t, s: prescore(t) + r() * 2.5 }));
    let n = 0;
    for (const { t, s } of mine.sort((a, b) => b.s - a.s)) {
      if (n >= each) break;
      // Every video channel is a source of its own, so YouTube is capped as one place. A video
      // has no text to check facts against: it says what's going round, others say what it is.
      const video = t.finds.every((f) => f.host === "youtube.com");
      const from = video ? "YouTube" : t.finds[0].source;
      if ((per.get(from) || 0) >= (video ? 3 : 4) || out.includes(t)) continue;
      per.set(from, (per.get(from) || 0) + 1);
      t.score = s;
      out.push(t);
      n += 1;
    }
  }
  return shuffle(r, out);
}
