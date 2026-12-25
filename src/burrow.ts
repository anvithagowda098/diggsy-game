// The Burrow: your streak, your bests in what you've played, and everything you saved.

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
      saved.replaceWith(h("div", { class: "empty" }, badge("heart"), h("b", { text: "Nothing saved yet" }), nav(BASE, { class: "btn f-lilac" }, "Go scroll", icon("right"))));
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

  // Only what they've played: a row with nothing in it says nothing.
  const played = [
    ...MODES.map((m) => ({ path: m.path, color: m.color, icon: m.icon, name: m.name, best: state.bests[`train-${m.id}`] })),
    ...LANES.map((l) => ({ path: `${BASE}clock/${l.id}/`, color: l.color, icon: l.icon as IconName, name: l.name, best: state.bests[l.id] })),
  ].filter((x) => x.best);
  const bests = played.map((x) => nav(x.path, { class: `best-row f-${x.color}` }, icon(x.icon), x.name, h("b", { text: String(x.best) })));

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
        stat("pink", "heart", state.burrow.length, "saved"),
      ),
      ...(bests.length ? [h("div", { class: "sec" }, h("h2", { text: "Bests" })), h("div", { class: "bests" }, ...bests)] : []),
      h("div", { class: "sec" }, h("h2", { text: "Saved" })),
      saved,
      h("div", { class: "sec" }, h("h2", { text: "Your name" })),
      h("label", { for: "name", class: "sr-only", text: "Your name on share cards" }),
      nameInput,
    ),
  );
}
