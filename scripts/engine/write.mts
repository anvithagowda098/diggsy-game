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
import { BAD, examples, GOOD } from "./voice.mts";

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

const WRITE = `You write questions for Diggsy, a daily curiosity game for people aged 18 to 25 all over the world. A good one feels like a friend leaning over and saying "wait, you have to hear this". It is never an exam, a news quiz or a fact off a list.

First the hook: the strangest true thing that SOURCE A and SOURCE B both support, in one plain sentence, the way you'd tell a friend. Look past the headline. The best bit is often a small human detail in the middle. If all they offer is news, an opinion, a product, a plot or a definition nobody would retell, or they disagree, set skip to true.

Then write two different questions, "one" and "two". In each, the right answer is the surprise.
- Set it up, then ask. One plain, true sentence paints the odd situation so a stranger can picture it. Then a very short question.
- The right option must answer exactly what was asked. Say the question and the answer aloud together: they have to fit like a reply.
- Someone who never saw the post, article or video can still picture it and make a guess. Never mention an article, source, study or author.
- Never ask for a date, a number, a percentage, a place name, a website, an app or a person's name.
- The right option is something you can picture, in plain words, 3 to 9 words long.
- Each wrong option is its own little story: as short, as concrete and as believable as the right one, a bit funny if it fits, and wrong according to the sources.
- Nothing in the question hints at the answer, and none of the answer's words are in it.
- "reveal": one or two sentences, at most 200 characters, with the best extra detail from the sources. Don't repeat the answer.
- "quote": 6 to 25 words copied exactly, letter for letter, from SOURCE A, that show the right option is right.
- Everyday words that someone who learned English at school knows. No emojis, hype, exclamation marks or dashes as pauses. Never say weird, quirky, bizarre, viral or surprising: show it. Each question is at most 170 characters.`;

const TAKE = {
  type: "object",
  additionalProperties: false,
  required: ["format", "prompt", "answer", "wrong1", "wrong2", "wrong3", "reveal", "quote"],
  properties: {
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
const WRITE_SCHEMA = { type: "object", additionalProperties: false, required: ["hook", "skip", "one", "two"], properties: { hook: { type: "string" }, skip: { type: "boolean" }, one: TAKE, two: TAKE } };
export type Draft = { format: Format; prompt: string; answer: string; wrong1: string; wrong2: string; wrong3: string; reveal: string; quote: string };
export type Pair = { hook: string; skip: boolean; one: Draft; two: Draft };

const CHECK = `You are the last person to see a quiz question before it goes out in Diggsy, a daily curiosity game for people aged 18 to 25 all over the world. Be hard to please. Answer only from the two sources given, not from what you know.
- pick: the letter of the option the sources support, or "none" if they support none or don't say.
- also: letters of any other option that could fairly be called right too, or "" if there are none.
- quote: 5 to 25 words copied exactly, letter for letter, from SOURCE B, that support your pick. "" if source B doesn't support it.
- reveal_true: is every claim in the question and the reveal stated in the sources?
- fits: read the question and your pick together. Is it a direct, natural reply to exactly what was asked?
- obvious: can the answer be told from the wording alone, without knowing or thinking (a repeated word, the question explains it, the only serious or only long option)?
- needs_post: could only someone who saw one specific post or article answer or understand it?
- exam: does it feel like school trivia, the news, a date or number question, an advert, a dictionary, or something from a list of random facts?
- retell: how a player would pass the answer on to a friend, in one short sentence.
- fun: 1 to 5, for that sentence. 5: they'd stop the conversation to say it, like "a man built a house five feet wide just to ruin his neighbour's view". 4: they'd send it to the group chat. 3: they'd nod and forget it. 2: it's news or a definition. 1: who cares.`;

const CHECK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["pick", "also", "quote", "reveal_true", "fits", "obvious", "needs_post", "exam", "retell", "fun"],
  properties: {
    pick: { type: "string", enum: ["A", "B", "C", "D", "none"] },
    also: { type: "string" },
    quote: { type: "string" },
    reveal_true: { type: "boolean" },
    fits: { type: "boolean" },
    obvious: { type: "boolean" },
    needs_post: { type: "boolean" },
    exam: { type: "boolean" },
    retell: { type: "string" },
    fun: { type: "integer" },
  },
};
export type Check = { pick: string; also: string; quote: string; reveal_true: boolean; fits: boolean; obvious: boolean; needs_post: boolean; exam: boolean; retell: string; fun: number };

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

/** Everything the second reader has to agree on. Returns what's wrong, or null. */
export function doubt(c: Check, right: string, ev: Evidence): string | null {
  if (c.pick !== right) return "checker picked another answer";
  if (/[A-D]/.test(c.also.replace(new RegExp(right, "g"), ""))) return "two right answers";
  if (!quoted(c.quote, ev.b.text, 4)) return "second source doesn't say so";
  if (!c.reveal_true) return "reveal not in sources";
  if (!c.fits) return "answer doesn't fit the question";
  if (c.obvious) return "too obvious";
  if (c.needs_post) return "needs the post";
  if (c.exam) return "feels like an exam";
  if (c.fun < 4) return "not fun enough";
  return null;
}

/** Two goes at a question about a subject. Each comes with what's wrong with it, or null; a string says why there are none. */
export async function draft(j: Judged, ev: Evidence, turn: number, model?: string): Promise<{ hook: string; takes: { d: Draft; bad: string | null }[] } | string> {
  if (!(await left("writer", model))) return "no AI left";
  const shapes = [0, 2, 3, 5].map((k) => ORDER[(turn + k) % ORDER.length]);
  const user = `Questions in the voice to match. Learn the voice, don't copy the wording:
${examples(turn)}

Never like these:
${BAD}

Now your subject: ${j.subject} (${j.half === "online" ? "internet culture" : "the wider world"})
${j.hook ? `What caught our eye: ${j.hook}\n` : ""}Pick the two shapes that suit it best:
${shapes.map((s) => `- ${SHAPES[s]}`).join("\n")}
${j.before.length ? `Already asked, so find a clearly different angle: ${j.before.slice(-3).join(" / ")}\n` : ""}
SOURCE A (${ev.a.host}):
${ev.a.text}

SOURCE B (${ev.b.host}):
${ev.b.text}`;
  const p = await ask<Pair>("writer", WRITE, user, WRITE_SCHEMA, 3200, model);
  if (!p?.one || !p.two) return "no draft";
  if (p.skip) return "skipped by the writer";
  return { hook: p.hook, takes: [p.one, p.two].map((d) => ({ d, bad: flaw(d, ev) })) };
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

export async function check(j: Judged, d: Draft, ev: Evidence, r: Rand, today: string, model?: string): Promise<Banked | string> {
  if (!(await left("checker", model))) return "no AI left";
  const { shown, spot } = deal(d, r);
  const user = `Question: ${d.prompt}
${shown.map((o, k) => `${"ABCD"[k]}. ${o}`).join("\n")}
Reveal shown afterwards: ${d.reveal}

SOURCE A (${ev.a.host}):
${ev.a.text}

SOURCE B (${ev.b.host}):
${ev.b.text}`;
  const c = await ask<Check>("checker", CHECK, user, CHECK_SCHEMA, 1600, model);
  if (!c) return "no check";
  const why = doubt(c, "ABCD"[spot], ev);
  if (why) return why;
  return pack(j, d, ev, { shown, spot }, c.fun, today);
}
