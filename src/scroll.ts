// Scroll: a WikiTok-style feed. Every card comes from a source picked at random
// (no weighting, no ranking), with a pop quiz every few swipes, also at random.
// Double-tap or the heart keeps a card in your Burrow. Random Wikipedia articles,
// fetched in the browser, are mixed in and keep the feed going forever.

import type { Item, PoolId } from "./types.ts";
import { POOL_IDS } from "./types.ts";
import { loadPool, logo, nav, onLeave, state } from "./app.ts";
import { BASE, COLORS, boom, buzz, countUp, h, pic, rand, shareOut, shuffle, toast } from "./ui.ts";
import { save, toggleFind, isSaved } from "./store.ts";
import { okay } from "./filters.ts";
import { POOL } from "./pools.ts";
import { badge, icon, type IconName } from "./icons.ts";
import { picCard, rfButtons, verdict } from "./widgets.ts";
import { track } from "./track.ts";

type CardSlide = { kind: "card"; title: string; sub?: string; text?: string; img?: string; link: string; tag: string; art: IconName };
type Slide = CardSlide | { kind: "rf"; item: Item } | { kind: "duel"; pool: PoolId; a: Item; b: Item };
type Source = PoolId | "random";

const toCard = (pool: PoolId, i: Item): CardSlide | null => {
  if (!i.link || (pool === "oddities" && !i.real)) return null;
  return { kind: "card", title: i.title, sub: i.sub || undefined, text: i.text, img: i.img, link: i.link, tag: POOL[pool].tag(i), art: POOL[pool].icon };
};

export function scrollView() {
  document.body.classList.add("feed-mode");
  onLeave(() => document.body.classList.remove("feed-mode"));

  const feed = h("div", { class: "feed", tabindex: "0", "aria-label": "Scroll feed" });
  const quizPill = h("span", { class: "pill", "aria-label": "Pop quiz score" }, icon("cap"), "0/0");
  const savedPill = nav(`${BASE}burrow/`, { class: "pill", "aria-label": "Saved" }, icon("heart"), String(state.burrow.length));
  const top = h("div", { class: "feed-top" }, logo(), h("div", { class: "pills" }, quizPill, savedPill));
  document.getElementById("app")!.replaceChildren(top, feed);
  feed.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });

  const quiz = { right: 0, played: 0 };
  const buckets = new Map<Source, CardSlide[]>();
  const pools = new Map<PoolId, Item[]>();
  let count = 0;
  let nextQuiz = 3 + Math.floor(Math.random() * 4);
  let busy = false;
  let fetching = false;
  let alive = true;
  onLeave(() => (alive = false));

  const loader = h("section", { class: "slide slide-end", style: "--c: var(--yellow)" }, badge("spade", "float"), h("h2", { class: "slide-title", style: "padding:0", text: "Digging…" }));

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        if (!busy && Number(el.dataset.i) >= count - 3) void more(6);
        if (!el.dataset.seen) {
          el.dataset.seen = "1";
          state.seen += 1;
          if (state.seen % 10 === 0) save(state);
        }
      }
    },
    { root: feed, threshold: 0.6 },
  );
  onLeave(() => {
    io.disconnect();
    save(state);
  });

  // Top up the random-article bucket in the background whenever it runs low.
  async function topUp() {
    if (fetching || (buckets.get("random")?.length || 0) > 6) return;
    fetching = true;
    const got = await randomArticles().catch(() => []);
    fetching = false;
    if (alive) buckets.set("random", [...(buckets.get("random") || []), ...got]);
  }

  function quizSlide(): Slide | null {
    const odd = pools.get("oddities") || [];
    const duelPools = POOL_IDS.filter((p) => POOL[p].hl && (pools.get(p) || []).length > 4);
    const kinds = [...(odd.length ? ["rf"] : []), ...(duelPools.length ? ["duel"] : [])];
    if (!kinds.length) return null;
    if (rand(kinds) === "rf") {
      const fakes = odd.filter((i) => !i.real);
      const item = Math.random() < 0.5 && fakes.length ? rand(fakes) : rand(odd.filter((i) => i.real));
      return item ? { kind: "rf", item } : null;
    }
    const pool = rand(duelPools);
    const list = pools.get(pool)!;
    for (let t = 0; t < 20; t++) {
      const a = rand(list);
      const b = rand(pool === "topics" && a.group ? list.filter((x) => x.group === a.group) : list);
      if (a.title !== b.title && a.value !== b.value) return { kind: "duel", pool, a, b };
    }
    return null;
  }

  function draw(): Slide | null {
    count += 1;
    if (count >= nextQuiz) {
      nextQuiz = count + 3 + Math.floor(Math.random() * 5);
      const q = quizSlide();
      if (q) return q;
    }
    const live = [...buckets.keys()].filter((k) => buckets.get(k)!.length);
    if ((buckets.get("random")?.length || 0) < 4) void topUp();
    if (!live.length) return null;
    return buckets.get(rand(live))!.pop() || null;
  }

  async function more(n: number) {
    busy = true;
    try {
      for (let k = 0; k < n; k++) {
        let s = draw();
        if (!s) {
          feed.append(loader);
          await topUp();
          loader.remove();
          if (!alive) return;
          s = draw();
          if (!s) {
            toast("The internet ran dry. Check your connection?");
            return;
          }
        }
        const el = slide(s, count);
        el.dataset.i = String(count);
        feed.append(el);
        io.observe(el);
      }
    } finally {
      busy = false;
    }
  }

  function slide(s: Slide, i: number): HTMLElement {
    const el = h("section", { class: "slide", style: `--c: var(--${COLORS[i % COLORS.length]}); --tilt: ${rand([-3, -2, 2, 3])}deg` });
    if (s.kind === "card") cardSlide(el, s, i);
    else if (s.kind === "rf") rfSlide(el, s.item);
    else duelSlide(el, s);
    return el;
  }

  function cardSlide(el: HTMLElement, s: CardSlide, i: number) {
    el.setAttribute("aria-label", s.title);
    const img = pic(s.img, "");
    const polaroid = h("div", { class: `polaroid ${img ? "" : "noimg"}`, "aria-hidden": "true" }, img, h("div", { class: "art-fallback" }, badge(s.art)));
    const find = { title: s.title, link: s.link, img: s.img, from: s.tag };
    const heart = h("button", { "aria-label": "Save", "aria-pressed": String(isSaved(state, s.link)), class: isSaved(state, s.link) ? "on" : "" }, icon("heart"));
    const setHeart = (on: boolean) => {
      heart.classList.toggle("on", on);
      heart.setAttribute("aria-pressed", String(on));
      savedPill.replaceChildren(icon("heart"), String(state.burrow.length));
    };
    const like = (force?: boolean) => {
      if (force && isSaved(state, s.link)) return;
      const on = toggleFind(state, find);
      setHeart(on);
      if (on) {
        buzz(10);
        track("scroll-save");
      }
    };
    heart.addEventListener("click", () => like());
    let lastTap = 0;
    el.addEventListener("pointerup", (e) => {
      if ((e.target as Element).closest("button, a")) return;
      const now = Date.now();
      if (now - lastTap < 320) {
        like(true);
        const pop = h("span", { class: "heart-pop", "aria-hidden": "true" }, icon("heart"));
        el.append(pop);
        setTimeout(() => pop.remove(), 800);
        lastTap = 0;
      } else lastTap = now;
    });
    const parts: (Node | null)[] = [
      polaroid,
      h("span", { class: `sticker ${i % 2 ? "r" : ""}` }, icon(s.art), s.tag),
      h("h2", { class: "slide-title", text: s.title }),
      s.sub ? h("p", { class: "slide-sub", text: s.sub }) : null,
      s.text ? h("p", { class: "slide-text", text: s.text }) : null,
      i === 1 ? h("p", { class: "hint", "aria-hidden": "true" }, icon("chevron")) : null,
      h(
        "div",
        { class: "rail" },
        heart,
        h("a", { href: s.link, target: "_blank", rel: "noopener", "aria-label": "Open", onClick: () => track("scroll-open") }, icon("open")),
        h("button", { "aria-label": "Share", onClick: () => shareOut(s.title, s.link) }, icon("share")),
      ),
    ];
    el.append(...parts.filter((x): x is Node => Boolean(x)));
  }

  function scoreQuiz(right: boolean) {
    quiz.played += 1;
    if (right) quiz.right += 1;
    quizPill.replaceChildren(icon("cap"), `${quiz.right}/${quiz.played}`);
    buzz(right ? 14 : [30, 40, 30]);
  }

  function rfSlide(el: HTMLElement, item: Item) {
    el.classList.add("slide-quiz");
    const holder = h("div", {});
    const answer = (k: number) => {
      const right = (k === 0) === Boolean(item.real);
      scoreQuiz(right);
      const v = verdict(right, null, item.real ? item.text || "" : "Made up.", item.real ? item.link : undefined, item.real ? item.img : undefined);
      holder.replaceChildren(v);
      if (right) boom(v);
    };
    holder.append(rfButtons(false, Boolean(item.real), null, answer));
    el.append(h("span", { class: "sticker" }, icon("cap"), "Real or cap?"), h("h2", { class: "slide-title", text: item.title }), holder);
  }

  function duelSlide(el: HTMLElement, s: { pool: PoolId; a: Item; b: Item }) {
    el.classList.add("slide-quiz");
    const spec = POOL[s.pool];
    const hl = spec.hl!;
    const grid = h("div", { class: "mini-hl" });
    const out = h("div", {});
    const answer = (k: number) => {
      const win = s.a.value >= s.b.value ? 0 : 1;
      const right = k === win;
      scoreQuiz(right);
      grid.querySelectorAll<HTMLButtonElement>(".pic").forEach((b, j) => {
        b.disabled = true;
        b.classList.add(j === win ? "win" : "lose");
        const v = j ? s.b.value : s.a.value;
        const val = h("span", {}, hl.year ? String(v) : "0");
        b.querySelector(".pic-body")!.append(h("span", { class: "pic-value" }, val, h("small", { text: hl.unit ? ` ${hl.unit}` : "" })));
        if (!hl.year) countUp(val, v);
      });
      out.replaceChildren(verdict(right, null, ""));
      if (right) boom(grid);
    };
    [s.a, s.b].forEach((it, k) => grid.append(picCard({ title: it.title, sub: "", img: it.img }, spec.icon, k ? "pink" : "blue", null, { onClick: () => answer(k) })));
    const q = hl.year ? "Which is newer?" : `Which has more ${hl.unit}?`;
    el.append(h("span", { class: "sticker" }, icon(spec.icon), s.pool === "topics" && s.a.group ? s.a.group : "Pop quiz"), h("h2", { class: "slide-title", text: q }), grid, out);
  }

  // Load every pool; whichever arrive first start the feed.
  void topUp();
  Promise.allSettled(POOL_IDS.map((p) => loadPool(p))).then((got) => {
    if (!alive) return;
    got.forEach((g, k) => {
      if (g.status !== "fulfilled") return;
      const id = POOL_IDS[k];
      pools.set(id, g.value.items);
      buckets.set(id, shuffle(g.value.items.map((i) => toCard(id, i)).filter((x): x is CardSlide => Boolean(x))));
    });
    void more(8);
  });
}

/** Random articles straight from Wikipedia, like WikiTok, filtered for the game. */
async function randomArticles(): Promise<CardSlide[]> {
  const qs = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    origin: "*",
    generator: "random",
    grnnamespace: "0",
    grnlimit: "20",
    prop: "extracts|pageimages|description",
    exintro: "1",
    explaintext: "1",
    exsentences: "3",
    exlimit: "20",
    piprop: "thumbnail",
    pithumbsize: "500",
  });
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${qs}`, { headers: { "Api-User-Agent": "DiggsyGame/0.3 (https://github.com/anvithagowda098/diggsy-game)" } });
  const j = await res.json();
  const pages: any[] = j?.query?.pages || [];
  return pages
    .filter((p) => p.extract && p.extract.length > 120 && !/^List of/i.test(p.title) && okay(`${p.title} ${p.description || ""} ${p.extract}`) && (p.thumbnail || p.extract.length > 280))
    .map((p) => ({
      kind: "card" as const,
      title: String(p.title),
      sub: p.description ? String(p.description).charAt(0).toUpperCase() + String(p.description).slice(1) : undefined,
      text: String(p.extract),
      img: p.thumbnail?.source,
      link: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(p.title).replace(/ /g, "_"))}`,
      tag: rand(["Random article", "Wikipedia roulette", "Pulled at random"]),
      art: "dice" as IconName,
    }));
}
