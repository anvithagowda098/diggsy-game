// One question on screen, the same way in the Daily Dig, the endless lanes and Scroll.
// Two-sided questions (bigger, first) are two picture cards; everything else is
// a clue and a list of options. The reveal shows the numbers, then the one-line why.

import type { Quiz } from "./types.ts";
import { GENRE } from "./genres.ts";
import { W_WORDS, h, pic, rand } from "./ui.ts";
import { picCard, optButton } from "./widgets.ts";

export const isDuo = (q: Quiz) => q.f === "bigger" || q.f === "first";

/** The question's body. `pick` is the answer chosen so far (null before), `onPick` records one. */
export function quizBody(q: Quiz, revealed: boolean, pick: number | null, onPick: (k: number) => void): HTMLElement {
  const g = GENRE[q.g];
  const body = h("div", { class: "quiz" });
  if (isDuo(q)) {
    const row = h("div", { class: "hl" });
    q.opts.forEach((o, k) => {
      const value = revealed && o.v ? h("span", { class: "pic-value" }, h("span", { text: o.v })) : null;
      const cls = revealed ? `${k === q.answer ? "win" : "lose"} ${k === pick ? "picked" : ""}` : "";
      const card = picCard({ title: o.t, sub: o.sub || "", img: o.img }, g.icon, k ? "pink" : "blue", value, {
        class: cls,
        onClick: () => onPick(k),
        disabled: revealed,
        "aria-label": `${o.t}${revealed && o.v ? `: ${o.v}` : ""}`,
      });
      if (revealed && k === q.answer) card.append(h("span", { class: "stamp", text: k === pick ? rand(W_WORDS) : "This one" }));
      row.append(card);
      if (k === 0) row.append(h("span", { class: "vs", "aria-hidden": "true", text: q.f === "first" ? "OR" : "VS" }));
    });
    body.append(row);
    return body;
  }
  // A picture to answer from: a face, a flag, a meme, a landmark.
  if (q.pic) {
    const img = pic(q.pic, "");
    if (img) img.setAttribute("loading", "eager"); // it's the question itself, so no waiting for it
    body.append(h("figure", { class: `quiz-pic quiz-pic-${q.f} ${q.f === "flag" ? "quiz-flag" : ""}` }, img || h("span")));
  }
  if (q.clues?.length) body.append(h("ul", { class: "clues" }, ...q.clues.map((c) => h("li", { text: c }))));
  // One long word ("Pteromerhanophobia") gets a smaller size rather than breaking mid-word.
  else if (q.clue) body.append(h("p", { class: `clue ${q.clue.length > 40 ? "clue-long" : !q.clue.includes(" ") && q.clue.length > 13 ? "clue-word" : ""}`, text: q.f === "origin" || q.f === "phobia" ? `“${q.clue}”` : q.clue }));
  const long = q.opts.some((o) => o.t.length > 40);
  const opts = h("div", { class: `opts ${long ? "opts-long" : ""} ${q.opts.length === 2 && !long ? "opts-two" : ""}` });
  q.opts.forEach((o, k) => opts.append(optButton(k, o.t, () => onPick(k), revealed, k === q.answer, k === pick)));
  body.append(opts);
  return body;
}

/** What the recap and the answers page say about a question. */
export function quizAnswer(q: Quiz): string {
  const a = q.opts[q.answer]?.t || "";
  switch (q.f) {
    case "bigger":
    case "first":
      return `${q.prompt} ${a} (${q.opts.map((o) => `${o.t}: ${o.v}`).join(", ")})`;
    case "link":
      return `${(q.clues || []).join(", ")}: ${a}`;
    case "origin":
    case "phobia":
      return `“${q.clue}”: ${a}`;
    case "myth":
      return `“${q.clue}” is ${a.toLowerCase()}`;
    case "spot":
      return `True: ${a}`;
    case "blank":
    case "finish":
      return (q.clue || "").replace(/_{3,}/, a);
    case "who":
    case "memepic":
    case "flag":
    case "landmark":
      return `${q.prompt.replace(/\?$/, "")}: ${a}`;
    default:
      return `${q.prompt} ${a}`;
  }
}
