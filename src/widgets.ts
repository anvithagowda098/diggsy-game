// Pieces shared by the Daily Dig, the endless lanes and Scroll.

import { L_WORDS, W_WORDS, h, linkText, pic, rand, type Child } from "./ui.ts";
import { badge, icon, type IconName } from "./icons.ts";

/** A picture card for higher-or-lower. With no picture it shows the pool's icon on colour. */
export function picCard(c: { title: string; sub: string; img?: string }, art: IconName, color: string, value: Child, props: Record<string, unknown> = {}, tag: "button" | "div" = "button") {
  const img = pic(c.img, "");
  return h(
    tag,
    { ...props, class: `pic ${img ? "" : "noimg"} ${String(props.class || "")}`.trim(), style: `--c: var(--${color})`, type: tag === "button" ? "button" : null },
    img,
    badge(art, "pic-badge"),
    h("span", { class: "pic-body" }, h("span", { class: "pic-title", text: c.title }), c.sub ? h("span", { class: "pic-sub", text: c.sub }) : null, value),
  );
}

export function subject(title: string, line: string | null, img?: string, blur = false) {
  const text = h("div", {}, h("p", { class: "subject-title", text: title }), line ? h("p", { class: "muted", text: line }) : null);
  if (!img) return h("div", { class: "subject" }, text);
  return h("div", { class: "subject" }, h("div", { class: "subject-row" }, h("div", { class: `art ${blur ? "blur" : ""}`, "aria-hidden": "true" }, pic(img, "")), text));
}

export function optButton(k: number, label: string, onPick: () => void, revealed: boolean, isRight: boolean, isPicked: boolean) {
  const cls = !revealed ? "" : isRight ? "right" : isPicked ? "wrong" : "dim";
  return h("button", { class: `opt ${cls}`, onClick: onPick, disabled: revealed }, h("span", { class: "k", "aria-hidden": "true", text: "ABCD"[k] }), h("span", { text: label }));
}

export function rfButtons(revealed: boolean, real: boolean, pick: number | null, onPick: (k: number) => void) {
  const row = h("div", { class: "btn-row rf" });
  (
    [
      ["Real", "check"],
      ["Cap", "cap"],
    ] as const
  ).forEach(([label, art], k) => {
    const isRight = (k === 0) === real;
    row.append(
      h("button", { class: `btn btn-big ${revealed && !isRight ? "dim" : ""}`, onClick: () => onPick(k), disabled: revealed, "aria-pressed": revealed ? String(pick === k) : null }, icon(art), label),
    );
  });
  return row;
}

/** "More / Fewer" for higher-or-lower. */
export function moreLess(more: string, less: string, choose: (more: boolean) => void) {
  return h(
    "div",
    { class: "btn-row" },
    h("button", { class: "btn f-lime", onClick: () => choose(true) }, icon("up"), more),
    h("button", { class: "btn f-pink", onClick: () => choose(false) }, icon("down"), less),
  );
}

export function goLink(link: string, onClick?: () => void) {
  return h("a", { class: "link", href: link, target: "_blank", rel: "noopener", onClick }, linkText(link), icon("open"));
}

export function verdict(right: boolean, points: number | null, text: string, link?: string, img?: string) {
  const title = points == null ? (right ? "Correct" : "Wrong") : right ? `Right! +${points}` : points > 0 ? `Close. +${points}` : "Not this time";
  return h(
    "div",
    { class: `verdict ${right ? "" : "no"}` },
    h("span", { class: "stamp", "aria-hidden": "true", text: right ? rand(W_WORDS) : rand(L_WORDS) }),
    img ? pic(img, "", "verdict-pic") : null,
    h("p", { class: "verdict-title", tabindex: "-1", text: title }),
    text ? h("p", { text }) : null,
    link ? goLink(link) : null,
  );
}

/** The thumb-zone bar that holds "Next" once a question is answered. */
export function dock(...kids: Child[]) {
  return h("div", { class: "dock" }, ...kids);
}

export function nextButton(label: string, onClick: () => void, last = false) {
  return h("button", { class: "btn btn-ink", onClick }, label, icon(last ? "sparkle" : "right")) as HTMLButtonElement;
}
