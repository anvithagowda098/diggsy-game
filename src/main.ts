// Diggsy's shell: the tab bar and a tiny router. Every path is also a real page
// (written at build time), so links, refreshes and shares all work without a server.

import "@fontsource-variable/bricolage-grotesque/wght.css";
import "./style.css";
import { boot, parseRoute, runLeave, setRenderer, go, state, type Page } from "./app.ts";
import { markVisit, save } from "./store.ts";
import { BASE, h } from "./ui.ts";
import { icon, type IconName } from "./icons.ts";
import { laneById } from "./lanes.ts";
import { listView, todayView } from "./today.ts";
import { clockView, laneView } from "./clock.ts";
import { scrollView } from "./scroll.ts";
import { burrowView } from "./burrow.ts";
import { trainView, type Mode } from "./train.ts";
import { initTracking, track } from "./track.ts";

const TABS: { page: Page; path: string; art: IconName; label: string }[] = [
  { page: "scroll", path: BASE, art: "feed", label: "Scroll" },
  { page: "today", path: `${BASE}daily/`, art: "spade", label: "Daily" },
  { page: "clock", path: `${BASE}clock/`, art: "bolt", label: "Endless" },
  { page: "burrow", path: `${BASE}burrow/`, art: "hole", label: "Burrow" },
];
const TAB_OF: Record<Page, Page> = { today: "today", archive: "today", list: "today", clock: "clock", lane: "clock", scroll: "scroll", burrow: "burrow", train: "clock" };

const tabLinks = TABS.map((t) => h("a", { class: "tab", href: t.path, "data-nav": "" }, icon(t.art), t.label));
document.body.append(h("nav", { class: "tabs", "aria-label": "Sections" }, h("div", { class: "tabs-in" }, ...tabLinks)));

let first = true;

function render() {
  runLeave();
  const r = parseRoute();
  // Archive pages and the list carry their own data: load them for real.
  if (!first && ((r.page === "archive" && boot.dig?.n !== r.n) || (r.page === "list" && boot.page !== "list"))) {
    location.reload();
    return;
  }
  // Server-written answers and lists belong to the page they came with.
  if (!first) document.querySelectorAll(".answers").forEach((e) => e.remove());
  first = false;
  document.body.classList.remove("feed-mode", "focus");
  TABS.forEach((t, k) => (TAB_OF[r.page] === t.page ? tabLinks[k].setAttribute("aria-current", "page") : tabLinks[k].removeAttribute("aria-current")));

  switch (r.page) {
    case "clock":
      document.title = "Endless · Diggsy";
      return clockView();
    case "lane": {
      const l = laneById(r.lane || "");
      document.title = l ? `${l.name} · Diggsy` : "Diggsy";
      return laneView(r.lane || "");
    }
    case "train":
      document.title = "Train for trivia games · Diggsy";
      return trainView(r.lane as Mode);
    case "today":
      document.title = "Daily Dig · Diggsy";
      return todayView("today");
    case "burrow":
      document.title = "Your Burrow · Diggsy";
      return burrowView();
    case "list":
      document.title = "Past Digs · Diggsy";
      return listView();
    case "archive":
      document.title = `Diggsy #${boot.dig?.n ?? ""}`;
      return todayView("archive");
    default:
      document.title = "Diggsy · Brain rot, reversed";
      return scrollView();
  }
}

setRenderer(render);

document.addEventListener("click", (e) => {
  const a = (e.target as Element | null)?.closest?.("a[data-nav]") as HTMLAnchorElement | null;
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (a.pathname + a.search === location.pathname + location.search) render();
  else go(a.pathname + a.search);
});
window.addEventListener("popstate", render);

// On the old github.io address the page is already on its way to diggsy.pages.dev (see index.html).
if (!(window as unknown as { __diggsyMoving?: boolean }).__diggsyMoving) {
  initTracking();
  // Once a day: count that they came back (anonymously, see markVisit in store.ts).
  const returns = markVisit(state);
  if (returns.length) {
    save(state);
    returns.forEach(track);
  }
  render();
}
