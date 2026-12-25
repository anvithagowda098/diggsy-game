// The Burrow: your streak, personal bests and everything you saved.

import { LANES } from "./lanes.ts";
import { boot, cleanName, mount, nav, setFocusMode, state, topbar } from "./app.ts";
import { BASE, h, pic } from "./ui.ts";
import { currentStreak, save } from "./store.ts";
import { badge, icon, type IconName } from "./icons.ts";
import { MODES } from "./train.ts";

export function burrowView() {
  setFocusMode(false);
  const streak = currentStreak(state, boot.latest);
  const saved = h("div", { class: "saved" });

  const drawSaved = () => {
    if (!state.burrow.length) {
      saved.replaceWith(h("div", { class: "empty" }, badge("heart"), h("b", { text: "Nothing saved yet" }), nav(`${BASE}scroll/`, { class: "btn f-lilac" }, "Go scroll", icon("right"))));
      return;
    }
    saved.replaceChildren(
      ...state.burrow.map((f) => {
        const img = pic(f.img, "");
        const card = h("a", { class: `saved-card ${img ? "" : "noimg"}`, href: f.link, target: "_blank", rel: "noopener" }, img, h("div", { class: "art-fallback" }, badge("hole")), h("p", { text: f.title }));
        card.append(
          h(
            "button",
            {
              class: "rm",
              "aria-label": `Remove ${f.title}`,
              onClick: (e: Event) => {
                e.preventDefault();
                state.burrow = state.burrow.filter((b) => b.link !== f.link);
                save(state);
                drawSaved();
              },
            },
            icon("x"),
          ),
        );
        return card;
      }),
    );
  };
  drawSaved();

  const nameInput = h("input", {
    id: "name",
    class: "input",
    type: "text",
    autocomplete: "nickname",
    maxlength: "20",
    placeholder: "Your name on share cards",
    value: state.name,
    onInput: (e: Event) => {
      state.name = cleanName((e.target as HTMLInputElement).value);
      save(state);
    },
  });

  const stat = (color: string, art: IconName, n: number, label: string) => h("div", { class: `stat f-${color}` }, icon(art), h("b", { text: String(n) }), h("span", { text: label }));

  mount(
    h(
      "section",
      { class: "enter" },
      topbar(),
      h("h1", { tabindex: "-1", class: "page-title", text: "Your Burrow" }),
      h(
        "div",
        { class: "stats" },
        stat("orange", "flame", streak, "day streak"),
        stat("blue", "shield", state.shields, "shields"),
        stat("pink", "heart", state.burrow.length, "saved"),
        stat("mint", "bolt", state.runs, "runs"),
      ),
      h("div", { class: "sec" }, h("h2", { text: "Bests" })),
      h(
        "div",
        { class: "bests" },
        ...LANES.map((l) => nav(`${BASE}clock/${l.id}/`, { class: `best-row f-${l.color}` }, icon(l.icon as IconName), l.name, h("b", { text: state.bests[l.id] ? String(state.bests[l.id]) : "–" }))),
        ...MODES.map((m) => nav(m.path, { class: `best-row f-${m.color}` }, icon(m.icon), m.name, h("b", { text: String(state.bests[`train-${m.id}`] || "–") }))),
      ),
      h("div", { class: "sec" }, h("h2", { text: "Saved" })),
      saved,
      h("div", { class: "sec" }, h("h2", { text: "You" })),
      h("label", { for: "name", class: "sr-only", text: "Your name on share cards" }),
      nameInput,
      h("p", { style: "margin-top:18px" }, h("a", { class: "link", href: `${BASE}dig/` }, "Past Digs", icon("right"))),
    ),
  );
}
