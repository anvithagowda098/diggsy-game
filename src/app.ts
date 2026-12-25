// What every screen shares: the boot data written into the page, the player's
// state, in-app navigation, pool loading and the page chrome.

import type { Dig, Feed, FeedId, Genre, GymFile, GymList, Pool, PoolId, QuizSet } from "./types.ts";
import { currentStreak, load, type State } from "./store.ts";
import { BASE, h, type Child } from "./ui.ts";
import { icon } from "./icons.ts";

export type Page = "today" | "archive" | "list" | "clock" | "lane" | "scroll" | "burrow" | "train";
export type Tick = { i: string; t: string };
export type Boot = { page: Page; latest: number; today: Dig; next?: Dig[]; dig?: Dig; ticker: Tick[]; lane?: string };

// Each page carries today's Dig inline (written at build time): nothing to fetch for it.
export const boot: Boot = JSON.parse(document.getElementById("dig-data")?.textContent || "{}");
/**
 * Digs are built a day or two early and wait in the page. When the clock passes 8 pm IST the
 * waiting one becomes today's, whether or not the site has been rebuilt since.
 */
export function rollOver(now = Date.now()) {
  while (boot.next?.length && Date.parse(boot.next[0].drop || "") <= now) {
    boot.today = boot.next.shift()!;
    boot.latest = boot.today.n;
  }
}
if (boot.today) rollOver();

export const state: State = load();
export const app = document.getElementById("app")!;

export type Route = { page: Page; lane?: string; n?: number };

export function parseRoute(path = location.pathname): Route {
  let p = path.startsWith(BASE) ? path.slice(BASE.length) : path.replace(/^\//, "");
  p = p.replace(/index\.html$/, "");
  // Scroll is home. An old shared Dig link (/?b=...) still opens the Dig.
  if (!p) return { page: new URLSearchParams(location.search).has("b") ? "today" : "scroll" };
  if (/^daily\/?$/.test(p)) return { page: "today" };
  if (/^dig\/?$/.test(p)) return { page: "list" };
  const d = p.match(/^dig\/(\d+)\/?$/);
  if (d) return { page: "archive", n: Number(d[1]) };
  if (/^clock\/?$/.test(p)) return { page: "clock" };
  const l = p.match(/^clock\/([a-z]+)\/?$/);
  if (l) return { page: "lane", lane: l[1] };
  if (/^scroll\/?$/.test(p)) return { page: "scroll" };
  if (/^burrow\/?$/.test(p)) return { page: "burrow" };
  const t = p.match(/^train(?:\/(obvious|countries))?\/?$/);
  if (t) return { page: "train", lane: t[1] || "rare" };
  return { page: "scroll" };
}

// ---------- navigation ----------

let renderer: () => void = () => {};
export const setRenderer = (fn: () => void) => (renderer = fn);

/** Move inside the app without a page load. */
export function go(path: string, replace = false) {
  if (replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
  renderer();
}

let leaving: (() => void)[] = [];
/** Run `fn` when the player leaves the current screen (timers, observers). */
export const onLeave = (fn: () => void) => void leaving.push(fn);
export function runLeave() {
  for (const fn of leaving)
    try {
      fn();
    } catch {}
  leaving = [];
}

/** A link that stays inside the app. */
export const nav = (path: string, props: Record<string, unknown>, ...kids: Child[]) => h("a", { ...props, href: path, "data-nav": "" }, ...kids);

export function mount(screen: HTMLElement, focus?: HTMLElement | null) {
  app.replaceChildren(screen);
  window.scrollTo({ top: 0 });
  (focus || screen.querySelector<HTMLElement>("h1, h2"))?.focus({ preventScroll: true });
}

/** Hide the tab bar while a round is on, so a stray tap can't end it. */
export const setFocusMode = (on: boolean) => document.body.classList.toggle("focus", on);

// ---------- pools for the endless lanes and Scroll ----------

const cache = new Map<string, Promise<any>>();
function loadJson<T>(path: string): Promise<T> {
  if (!cache.has(path))
    cache.set(
      path,
      fetch(`${BASE}${path}`)
        .then((r) => {
          if (!r.ok) throw new Error(`${path}: ${r.status}`);
          return r.json() as Promise<T>;
        })
        .catch((e) => {
          cache.delete(path);
          throw e;
        }),
    );
  return cache.get(path)!;
}
export const loadPool = (id: PoolId) => loadJson<Pool>(`pools/${id}.json`);
export const loadFeed = (id: FeedId) => loadJson<Feed>(`feed/${id}.json`);
export const loadGym = (id: string) => loadJson<GymFile>(`gym/${id}.json`);
export const loadGymIndex = () => loadJson<GymList[]>("gym/index.json");
export const loadQs = (g: Genre) => loadJson<QuizSet>(`qs/${g}.json`);

// ---------- chrome ----------

export const cleanName = (s: string) => s.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 20);

export function topbar(right?: Child) {
  const s = currentStreak(state, boot.latest);
  return h(
    "header",
    { class: "top" },
    logo(),
    right ?? h("div", { class: "pills" }, nav(`${BASE}burrow/`, { class: "pill", "aria-label": `Daily streak: ${s}` }, icon("flame"), String(s))),
  );
}

export const logo = () => nav(BASE, { class: "logo", "aria-label": "Diggsy, home" }, "diggsy", icon("spade", "logo-mark"));
