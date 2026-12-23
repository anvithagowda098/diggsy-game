// Layer 4, game generation: one AI writes the question from the two sources, a different AI
// answers it blind, and code checks that both quotes are really there. Anything short of a
// clean pass is thrown away: nobody reviews these by hand, so doubt means no.

import type { Format, Quiz } from "../../src/types.ts";
import { okay } from "../../src/filters.ts";
import { cap, noEmoji, type Rand } from "../lib.mts";
import { ask, left } from "./ai.mts";
import { isTalk, type Evidence } from "./evidence.mts";
import { wordsOf } from "./find.mts";
import type { Area, Half, Judged, Stage } from "./judge.mts";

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
const ORDER: Format[] = ["scene", "reason", "backstory", "crowd", "means", "finish"];

const WRITE = `You write one multiple-choice question for Diggsy, a daily curiosity game for people aged 18 to 25 all over the world. It should feel like a friend saying "wait, you have to hear this", never like an exam.

Use only facts stated in BOTH sources for the right answer. Then:
- Ask about the strange part: why people do it, what on earth is going on, how it started, who would do that.
- It must stand alone. Someone who has never seen the post, article or video can still picture it and guess.
- Never ask for a date, a number, a percentage, a place name, a website, an app, or the name of a person. Never mention an article, source, study or author.
- The right answer is the surprising bit, in plain words, 3 to 12 words long.
- The three wrong answers are the same length and tone, just as believable, a little funny if it fits, clearly different from each other, and wrong according to the sources.
- Don't give the answer away in the question. Don't use words from the right answer in it.
- "reveal": one or two sentences, at most 220 characters, with the best extra detail from the sources. Don't just repeat the answer.
- "quote": 6 to 25 words copied exactly, letter for letter, from SOURCE A, that show the answer is right.
- Plain, warm, short. No emojis, no hype words, no dashes as pauses, no exclamation marks. Question at most 150 characters.
- If the sources can't give a question that makes someone say "wait, what?", or they disagree, set skip to true.`;

const WRITE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["skip", "format", "prompt", "answer", "wrong1", "wrong2", "wrong3", "reveal", "quote"],
  properties: {
    skip: { type: "boolean" },
    format: { type: "string", enum: ORDER },
    prompt: { type: "string" },
    answer: { type: "string" },
    wrong1: { type: "string" },
    wrong2: { type: "string" },
    wrong3: { type: "string" },
    reveal: { type: "string" },
    quote: { type: "string" },
  },
};
export type Draft = { skip: boolean; format: Format; prompt: string; answer: string; wrong1: string; wrong2: string; wrong3: string; reveal: string; quote: string };

const CHECK = `You test quiz questions before they go out, with nobody checking after you. Answer only from the two sources given, not from what you know.
- pick: the letter of the option the sources support, or "none" if they support none or don't say.
- also: letters of any other option that could fairly be called right too, or "" if there are none.
- quote: 5 to 25 words copied exactly, letter for letter, from SOURCE B, that support your pick. "" if source B doesn't support it.
- reveal_true: is every claim in the reveal stated in the sources?
- obvious: can the answer be told from the wording alone, without knowing or thinking (a repeated word, the only serious or only long option)?
- needs_post: could only someone who saw one specific post or article answer or understand it?
- exam: does it feel like school trivia, a date or number question, an advert, or something from a list of random facts?
- fun: 1 to 5. Would a group of friends argue about it and enjoy the answer? 3 is average.`;

const CHECK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["pick", "also", "quote", "reveal_true", "obvious", "needs_post", "exam", "fun"],
  properties: {
    pick: { type: "string", enum: ["A", "B", "C", "D", "none"] },
    also: { type: "string" },
    quote: { type: "string" },
    reveal_true: { type: "boolean" },
    obvious: { type: "boolean" },
    needs_post: { type: "boolean" },
    exam: { type: "boolean" },
    fun: { type: "integer" },
  },
};
export type Check = { pick: string; also: string; quote: string; reveal_true: boolean; obvious: boolean; needs_post: boolean; exam: boolean; fun: number };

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
  if (d.skip) return "skipped";
  if (!d.prompt || d.prompt.length > 190 || d.prompt.length < 20) return "prompt length";
  if (d.format === "finish" ? !/_{3,}/.test(d.prompt) : !/\?["”’]?$/.test(d.prompt.trim())) return "prompt shape";
  if (opts.some((o) => o.length < 2 || o.length > 95)) return "option length";
  if (new Set(opts.map((o) => o.toLowerCase())).size < 4) return "options repeat";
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

/** Everything the second reader has to agree on. Returns what's wrong, or null. */
export function doubt(c: Check, right: string, ev: Evidence): string | null {
  if (c.pick !== right) return "checker picked another answer";
  if (/[A-D]/.test(c.also.replace(new RegExp(right, "g"), ""))) return "two right answers";
  if (!quoted(c.quote, ev.b.text, 4)) return "second source doesn't say so";
  if (!c.reveal_true) return "reveal not in sources";
  if (c.obvious) return "too obvious";
  if (c.needs_post) return "needs the post";
  if (c.exam) return "feels like an exam";
  if (c.fun < 3) return "not fun";
  return null;
}

/** Write one question about a subject. The second value says why not, for the build log. */
export async function draft(j: Judged, ev: Evidence, turn: number): Promise<Draft | string> {
  if (!(await left("writer"))) return "no AI left";
  const shapes = [ORDER[turn % ORDER.length], ORDER[(turn + 2) % ORDER.length], ORDER[(turn + 3) % ORDER.length]];
  const user = `Subject: ${j.subject} (${j.half === "online" ? "internet culture" : "the wider world"})
Pick whichever of these shapes suits it best:
${shapes.map((s) => `- ${SHAPES[s]}`).join("\n")}
${j.before.length ? `Already asked, so find a clearly different angle: ${j.before.slice(-3).join(" / ")}\n` : ""}
SOURCE A (${ev.a.host}):
${ev.a.text}

SOURCE B (${ev.b.host}):
${ev.b.text}`;
  const d = await ask<Draft>("writer", WRITE, user, WRITE_SCHEMA);
  if (!d) return "no draft";
  return flaw(d, ev) || d;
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

export async function check(j: Judged, d: Draft, ev: Evidence, r: Rand, today: string): Promise<Banked | string> {
  if (!(await left("checker"))) return "no AI left";
  const { shown, spot } = deal(d, r);
  const user = `Question: ${d.prompt}
${shown.map((o, k) => `${"ABCD"[k]}. ${o}`).join("\n")}
Reveal shown afterwards: ${d.reveal}

SOURCE A (${ev.a.host}):
${ev.a.text}

SOURCE B (${ev.b.host}):
${ev.b.text}`;
  const c = await ask<Check>("checker", CHECK, user, CHECK_SCHEMA, 900);
  if (!c) return "no check";
  const why = doubt(c, "ABCD"[spot], ev);
  if (why) return why;
  return pack(j, d, ev, { shown, spot }, c.fun, today);
}
