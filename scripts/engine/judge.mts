// Layer 2, cultural intelligence: is this a thing, and would anyone care?
// Plain counting does the first cut (how many places, how fresh, how unusual), then the AI reads
// the shortlist and names the subject, who it belongs to and what's wrong with it. How new or
// fast something is never comes from the AI: that's counted from dates and memory.

import { shuffle, type Rand } from "../lib.mts";
import { ask, left } from "./ai.mts";
import type { Topic } from "./find.mts";
import { direction, mayAsk, notice, type Memory } from "./memory.mts";

export type Stage = "breaking" | "rising" | "established" | "niche" | "evergreen";
export type Half = "online" | "world";
export const AREAS = ["food", "fashion", "music", "games", "books", "screen", "art", "places", "history", "science", "language", "habits", "hobbies", "web", "nature", "rituals"] as const;
export type Area = (typeof AREAS)[number];
export type Judged = Topic & { subject: string; half: Half; stage: Stage; area: Area; wow: number; play: number; share: number; before: string[]; hook?: string };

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

const SYSTEM = `You are the culture editor of Diggsy, a daily curiosity game for people aged 18 to 25 all over the world, half internet culture and half the wider, stranger world. You read short notes about things people are writing about and judge each one as a possible quiz subject.

For each note give:
- hook: the one thing in it a bored friend would stop scrolling for, in one plain sentence of at most 25 words. Good: "Strangers online spent 17 years trying to name one song taped off the radio." Good: "A man built a house five feet wide just to ruin his neighbour's view." If all it offers is that something came out, was announced, is popular, has a history or means something, write "".
- subject: the name of the thing itself, exactly as the title of an encyclopedia or meme-wiki page about it would give it, 1 to 5 words. Nothing added to explain it: "Cicada 3301", not "Cicada 3301 internet mystery"; "Wollemi pine", not "Wollemi pine living fossil"; "pinball", not "pinball game allure". If a story is about a person, place or object with a name, use that name. If it has no name of its own, use the plainest words people would search for: "scarecrow village", "extreme ironing".
- half: "online" if it began on, spread through or lives on the internet; "world" if not.
- kind: "established" (most people online would recognise it), "niche" (a small devoted group's thing) or "evergreen" (interesting whenever you hear it).
- area: the closest one.
- wow, play, share: 1 to 5. wow: would a bored friend say "wait, what?" play: could someone who never saw the post still guess at it, and is there a surprising why or how? share: would they send it to a group chat? Score the hook, and be harsh: 3 is average, 5 is rare, and no hook means 1. School facts, puzzles, product news and celebrity updates score 1 or 2.
- problem: "none", or the worst that applies: "ad" (a brand or campaign), "bait" (made to farm outrage or clicks), "one_off" (a single post, person or event, nothing wider), "sad", "politics", "too_local" (only makes sense in one country), "dull" (a generic fact any list of trivia has), "fake" (likely made up), "no_thing" (an opinion, essay, list, guide, advice or bit of news with no single thing in it that could be looked up).
- rank: put this set in order. 1 is the one you'd most want to be asked about, then 2, and so on. No ties.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["notes"],
  properties: {
    notes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "hook", "subject", "half", "kind", "area", "wow", "play", "share", "problem", "rank"],
        properties: {
          id: { type: "integer" },
          hook: { type: "string" },
          subject: { type: "string" },
          half: { type: "string", enum: ["online", "world"] },
          kind: { type: "string", enum: ["established", "niche", "evergreen"] },
          area: { type: "string", enum: [...AREAS] },
          wow: { type: "integer" },
          play: { type: "integer" },
          share: { type: "integer" },
          problem: { type: "string", enum: ["none", "ad", "bait", "one_off", "sad", "politics", "too_local", "dull", "fake", "no_thing"] },
          rank: { type: "integer" },
        },
      },
    },
  },
};
export type Note = { id: number; hook: string; rank: number; subject: string; half: Half; kind: "established" | "niche" | "evergreen"; area: Area; wow: number; play: number; share: number; problem: string };

const BATCH = 9;
/** The share of each batch that goes any further. */
const TOP = 0.45;

/** The stage, from evidence: dates, how many places, and what memory saw before. */
export function stageOf(kind: Note["kind"], t: Topic, going: ReturnType<typeof direction>, now = Date.now()): Stage {
  const fresh = t.newest ? (now - Date.parse(t.newest)) / 86400e3 <= 7 : false;
  const spread = t.hosts.length + t.signals.length;
  if (t.side !== "world" && fresh && spread >= 2) {
    if (going === "new" && kind !== "evergreen") return "breaking";
    if (going === "rising") return "rising";
  }
  return kind;
}

/** The AI's notes on a few subjects. When a reply comes back broken, each half gets one more go. */
export async function read(batch: Topic[], model?: string): Promise<[Topic, Note][]> {
  const notes = batch.map((t, k) => `[${k}] ${t.finds[0].title}\n${t.finds[0].text.slice(0, 260)}${t.finds[1] ? `\nAlso: ${t.finds[1].title.slice(0, 90)}` : ""}\n(${t.hosts.length} place${t.hosts.length > 1 ? "s" : ""}: ${t.hosts.slice(0, 3).join(", ")})`).join("\n\n");
  const got = await ask<{ notes: Note[] }>("judge", SYSTEM, notes, SCHEMA, 3000, model);
  if (got) return (got.notes || []).filter((n) => batch[n.id] && n.subject && n.subject.length <= 70).map((n) => [batch[n.id], n]);
  if (batch.length <= BATCH / 2 || !(await left("judge", model))) return [];
  const half = Math.ceil(batch.length / 2);
  return [...(await read(batch.slice(0, half), model)), ...(await read(batch.slice(half), model))];
}

export async function judge(list: Topic[], memory: Memory, today: string): Promise<Judged[]> {
  const out: Judged[] = [];
  const dropped: Record<string, number> = {};
  for (let i = 0; i < list.length; i += BATCH) {
    if (!(await left("judge"))) break;
    const notes = await read(list.slice(i, i + BATCH));
    // An AI asked for marks out of five is kind to everything. Asked for an order, it has to choose.
    const cut = [...notes].sort((a, b) => a[1].rank - b[1].rank)[Math.ceil(notes.length * TOP) - 1]?.[1].rank ?? 0;
    for (const [t, n] of notes) {
      const no = n.problem !== "none" ? n.problem : n.hook.trim().length < 20 ? "no hook" : n.rank > cut ? "others were better" : "";
      if (no) {
        dropped[no] = (dropped[no] || 0) + 1;
        continue;
      }
      const urls = t.finds.map((f) => f.url);
      const k = notice(memory, { subject: n.subject, urls }, today, t.hosts.length + t.signals.length);
      const may = mayAsk(k, today, t.hosts.length);
      if (!may.ok) {
        dropped["asked before"] = (dropped["asked before"] || 0) + 1;
        continue;
      }
      if (out.some((o) => o.subject.toLowerCase() === n.subject.toLowerCase())) continue;
      out.push({ ...t, subject: n.subject, half: n.half, stage: stageOf(n.kind, t, direction(k, today)), area: n.area, wow: n.wow, play: n.play, share: n.share, before: may.before, hook: n.hook.trim() });
    }
  }
  console.info(`  judged ${list.length}: kept ${out.length}; dropped ${Object.entries(dropped).map(([k, v]) => `${v} ${k}`).join(", ") || "none"}`);
  return out;
}

/** What to write about first: surprise counts most, then how it plays, then how alive it is. */
export const worth = (j: Judged) => j.wow * 2 + j.play * 1.6 + j.share * 1.2 + (j.stage === "breaking" || j.stage === "rising" ? 1.5 : 0) + Math.min(2, j.hosts.length - 1) + j.score * 0.15;
