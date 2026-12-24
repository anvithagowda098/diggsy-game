// Layer 4, the questions themselves. Claude writes them (the steps are in WEEKLY.md); this is what
// code can check about one by itself, and the shape the bank keeps it in.

import type { Format, Quiz } from "../../src/types.ts";
import { okay } from "../../src/filters.ts";
import { cap, noEmoji, type Rand } from "../lib.mts";
import { isTalk, type Evidence } from "./evidence.mts";
import { wordsOf } from "./find.mts";
import type { Area, Half, Judged, Stage } from "./judge.mts";
import { GOOD } from "./voice.mts";

export type Banked = { q: Quiz; subject: string; half: Half; stage: Stage; area: Area; hosts: string[]; urls: string[]; made: string; score: number; used?: string; for?: "scroll" };

/** What the sticker says: how alive the subject is, from evidence, so nothing old is called new. */
export const TAGS: Record<Stage, string> = { breaking: "Just kicked off", rising: "Blowing up", established: "Internet famous", niche: "Niche corner", evergreen: "Rabbit hole" };

export const SHAPES: Partial<Record<Format, string>> = {
  scene: `"scene": put the player in a moment and ask what's going on. e.g. "It's the 1st of the month and your friend says 'rabbit' before hello. What are they up to?"`,
  reason: `"reason": describe the odd thing people do, ask why. The real reason is the surprise.`,
  backstory: `"backstory": ask how it began or what set it off. The origin is the surprise.`,
  crowd: `"crowd": describe a habit, rule or phrase and ask which group of people it belongs to.`,
  means: `"means": quote the word or phrase and ask what it means to the people who use it.`,
  finish: `"finish": one true sentence with its surprising part replaced by ____, to be completed. Put that sentence in "prompt".`,
};
export type Draft = { format: Format; prompt: string; answer: string; wrong1: string; wrong2: string; wrong3: string; reveal: string; quote: string };

// The words in order; commas, dashes, brackets and quote marks may differ.
const plain = (s: string) => ` ${s.toLowerCase().replace(/[‘’']/g, "").replace(/\[\d+\]/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** Is this quote really in the text, word for word? */
export const quoted = (quote: string, text: string, min = 5) => {
  const q = plain(quote);
  return q.trim().split(" ").length >= min && plain(text).includes(q);
};

const tidy = (s: string) => noEmoji(s).replace(/\s*[—–]\s*/g, ", ").replace(/!+/g, ".").replace(/\s+/g, " ").trim();
const option = (s: string) => cap(tidy(s).replace(/\.$/, ""));

/** Everything about a draft that code can judge by itself. Returns what's wrong, or null. */
export function flaw(d: Draft, ev: Evidence): string | null {
  const opts = [d.answer, d.wrong1, d.wrong2, d.wrong3].map(option);
  if (!d.prompt || d.prompt.length > 190 || d.prompt.length < 20) return "prompt length";
  if (d.format === "finish" ? !/_{3,}/.test(d.prompt) : !/\?["”’]?$/.test(d.prompt.trim())) return "prompt shape";
  if (opts.some((o) => o.length < 2 || o.length > 95)) return "option length";
  if (new Set(opts.map((o) => o.toLowerCase())).size < 4) return "options repeat";
  if (GOOD.some((g) => option(g.right) === opts[0])) return "copied an example";
  if (d.reveal.length < 30 || d.reveal.length > 330) return "reveal length";
  const others = Math.max(...opts.slice(1).map((o) => o.length));
  if (opts[0].length > others * 1.7 && opts[0].length > 30) return "answer stands out";
  if (/^\W*(\d[\d,.%]*|(19|20)\d\ds?)\W*$/.test(opts[0])) return "number question";
  if (/\b(what|which) (year|date|percentage|website|platform|app|country|city)\b|\bhow (many|much)\b|\bwhen (did|was|were)\b|\baccording to\b|\b(the|this) (article|source|study|author|video|post)\b/i.test(d.prompt)) return "exam question";
  // The answer's unusual words mustn't already be in the question, unless a wrong answer has them too.
  const ask = new Set(wordsOf(d.prompt));
  const wrong = new Set(wordsOf(opts.slice(1).join(" ")));
  if (wordsOf(opts[0]).filter((w) => w.length > 4 && ask.has(w) && !wrong.has(w)).length >= 2) return "answer in the question";
  if (!okay(`${d.prompt} ${opts.join(" ")} ${d.reveal}`)) return "not for a light game";
  if (!quoted(d.quote, ev.a.text, 5)) return "quote not in source";
  return null;
}

/** The four options in a random order, and where the right one landed. */
export function deal(d: Draft, r: Rand): { shown: string[]; spot: number } {
  const [right, ...shown] = [d.answer, d.wrong1, d.wrong2, d.wrong3].map(option);
  const spot = Math.floor(r() * 4);
  shown.splice(spot, 0, right);
  return { shown, spot };
}

/** A question that passed, in the shape the bank keeps. */
export function pack(j: Judged, d: Draft, ev: Evidence, { shown, spot }: { shown: string[]; spot: number }, fun: number, today: string): Banked {
  const finish = d.format === "finish";
  const q: Quiz = {
    f: d.format,
    g: j.half === "online" ? "trending" : "world",
    tag: TAGS[j.stage],
    about: j.subject,
    prompt: finish ? "Finish the sentence" : tidy(d.prompt),
    ...(finish ? { clue: tidy(d.prompt).replace(/_{3,}/, "_____") } : {}),
    opts: shown.map((t) => ({ t })),
    answer: spot,
    why: tidy(d.reveal),
    link: isTalk(ev.a.host) ? ev.b.url : ev.a.url, // a page about it, never a social post
    img: ev.img,
  };
  return { q, subject: j.subject, half: j.half, stage: j.stage, area: j.area, hosts: [ev.a.host, ev.b.host], urls: j.finds.map((f) => f.url).slice(0, 4), made: today, score: j.wow * 2 + j.play + j.share + fun * 2 };
}
