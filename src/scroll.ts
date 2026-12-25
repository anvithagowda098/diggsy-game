// Scroll, the home page: an endless feed, half internet culture and half random.
// Of every two cards, one is what the internet is into now (Gen Z trends, TikTok,
// new memes, BookTok, YouTube, aesthetics, slang, rituals, lore, niche art, web
// finds) and one is a random find (deep reads, facts, myths, On this day, word
// origins, museum pieces, rabbit holes from twelve genres, live Wikipedia), in
// either order. Within its half, each card picks a source at random: no ranking.
// Every card explains itself in a few lines and links out. A pop quiz drops in
// every few swipes. Double-tap or the heart keeps a card in your Burrow.

import type { FeedId, Genre, Item, Link, PoolId, Post, Quiz } from "./types.ts";
import { CULTURE_IDS, FEED_IDS, GENRES } from "./types.ts";
import { loadFeed, loadPool, loadQs, logo, mount, nav, onLeave, setFocusMode, state } from "./app.ts";
import { BASE, COLORS, boom, buzz, fmt, h, pic, rand, shareOut, shuffle, toast } from "./ui.ts";
import { save, toggleFind, isSaved } from "./store.ts";
import { okay } from "./filters.ts";
import { GENRE, FORMAT } from "./genres.ts";
import { badge, icon, type IconName } from "./icons.ts";
import { verdict } from "./widgets.ts";
import { quizBody } from "./quizui.ts";
import { track } from "./track.ts";

type Card = Post & { from: string };
type Slide = { kind: "card"; card: Card } | { kind: "quiz"; q: Quiz };
type Bucket = FeedId | "steam" | "anime" | "charts" | "repos" | "mostread" | "odd" | "random";

const FEED_ICON: Partial<Record<FeedId, IconName>> = {
  trends: "bolt", pulse: "shades", tiktok: "bolt", newmemes: "shades", booktok: "book", youtube: "play", aesthetics: "shades", slang: "chat", rituals: "sparkle", lore: "eye", nicheart: "eye", webfinds: "compass",
  hn: "branch", reads: "book", watch: "play", facts: "sparkle", myths: "cap", today: "clock", words: "book", art: "eye",
  space: "planet", physics: "atom", life: "leaf", brain: "brain", maths: "sigma", tech: "chip", games: "gamepad", music: "vinyl", stories: "star", history: "hourglass", maps: "map", weird: "compass",
};

const wiki = (u: string): Link[] => [{ t: "Wikipedia", u }];

/**
 * "First one. Second one. And a third that the source cut off…" → ["First one.", "Second one."].
 * A last piece that doesn't end a sentence (a feed's "…" or a bare cut) goes, as long as a whole
 * sentence comes before it; a card never ends mid-thought.
 */
function sentencesOf(text: string): string[] {
  const bits = text
    .replace(/<!\[CDATA\[|\]\]>/g, "") // leftovers from a feed's markup
    .trim()
    .split(/(?<=[.!?]["”’)]?)\s+(?=[\p{Lu}\p{N}“"‘(])/u)
    .filter(Boolean);
  // "Dr. Who", "the U.S. Army", "J. R. R. Tolkien": not the end of a sentence.
  const parts: string[] = [];
  for (const b of bits) {
    const last = parts[parts.length - 1];
    if (last && /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|Gen|Sgt|Mt|vs|etc|approx|No|Vol|Inc|Ltd|Co|U\.S|U\.K|e\.g|i\.e|[A-Z])\.$/.test(last)) parts[parts.length - 1] = `${last} ${b}`;
    else parts.push(b);
  }
  const ends = (s: string) => /[.!?]["”’)]?$/.test(s) && !/(\.\.\.|…)$/.test(s);
  while (parts.length > 1 && !ends(parts[parts.length - 1])) parts.pop();
  return parts;
}

/** The culture pools (charts, Steam, anime...) as cards: each says why it's here. */
function fromPool(pool: PoolId, i: Item): Card | null {
  if (!i.link) return null;
  switch (pool) {
    case "games":
      return i.text ? { k: "Steam right now", from: pool, title: i.title, sub: `${fmt(i.value)} playing at once`, text: i.text, img: i.img, icon: "gamepad", links: [{ t: "Steam", u: i.link }] } : null;
    case "pokemon":
      return i.text ? { k: "Pokédex", from: pool, title: i.title, sub: `${i.sub}, ${fmt(i.value)} cm`, text: i.text, img: i.img, icon: "ruler", links: [{ t: "Pokédex", u: i.link }] } : null;
    case "anime":
    case "characters":
      return i.text ? { k: pool === "anime" ? "Anime" : "Characters", from: pool, title: i.title, sub: i.sub, text: i.text, img: i.img, icon: pool === "anime" ? "onigiri" : "star", links: [{ t: "AniList", u: i.link }] } : null;
    case "music":
      return { k: `#${i.value} in ${i.group || "the charts"}`, from: pool, title: i.title, sub: i.sub, text: `Number ${i.value} on Apple Music's ${i.group ? `${i.group} ` : ""}chart today. Diggsy reads a different country's chart every day.`, img: i.img, icon: "vinyl", links: [{ t: "Apple Music", u: i.link }] };
    case "repos":
      return i.sub ? { k: "On GitHub", from: pool, title: i.title, sub: `${fmt(i.value)} stars`, text: i.sub, img: i.img, icon: "branch", links: [{ t: "GitHub", u: i.link }] } : null;
    case "wiki":
      return i.text ? { k: "Most read this week", from: pool, title: i.title, sub: `${fmt(i.value)} reads`, text: i.text, img: i.img, icon: "crown", links: wiki(i.link) } : null;
    case "oddities":
      return i.real && i.text ? { k: "Unusual article", from: pool, title: i.title, sub: i.sub || undefined, text: i.text, img: i.img, icon: "cap", links: wiki(i.link) } : null;
    default:
      return null;
  }
}

const POOLS_OF: [Bucket, PoolId[]][] = [
  ["steam", ["games", "pokemon"]],
  ["anime", ["anime", "characters"]],
  ["charts", ["music"]],
  ["repos", ["repos"]],
  ["mostread", ["wiki"]],
  ["odd", ["oddities"]],
];

const SCHOOLISH = new Set<Quiz["f"]>(["bigger", "first", "flag", "capital", "landmark", "currency", "when"]);

/** The culture half of the feed: what's going on online, and who everyone is looking up. */
const CULTURE = new Set<Bucket>([...CULTURE_IDS, "mostread"]);

const firstVisit = () => !state.intro && !Object.keys(state.plays).length && !state.runs && !state.burrow.length;

export function scrollView() {
  if (firstVisit()) return welcome();
  setFocusMode(false);
  document.body.classList.add("feed-mode");
  onLeave(() => document.body.classList.remove("feed-mode"));

  const feed = h("div", { class: "feed", tabindex: "0", "aria-label": "Scroll feed" });
  // Each counter shows up once there's something to count.
  const quizPill = h("span", { class: "pill", "aria-label": "Pop quiz score", hidden: true }, icon("cap"));
  const savedPill = nav(`${BASE}burrow/`, { class: "pill", "aria-label": "Saved", hidden: !state.burrow.length }, icon("heart"), String(state.burrow.length));
  const top = h("div", { class: "feed-top" }, logo(), h("div", { class: "pills" }, quizPill, savedPill));
  document.getElementById("app")!.replaceChildren(top, feed);
  feed.focus({ preventScroll: true });
  window.scrollTo({ top: 0 });

  const quiz = { right: 0, played: 0 };
  const buckets = new Map<Bucket, Card[]>();
  const quizzes = new Map<Genre, Quiz[]>();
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

  // Half culture, half random: every two cards hold one of each, in either order.
  let halves: boolean[] = [];
  function cardFrom(): Bucket | undefined {
    const live = [...buckets.keys()].filter((k) => buckets.get(k)!.length);
    if (!halves.length) halves = shuffle([true, false]);
    const culture = halves.pop()!;
    const side = live.filter((k) => CULTURE.has(k) === culture);
    return side.length ? rand(side) : live.length ? rand(live) : undefined;
  }

  // A genre at random, then a format at random (not the last one), then a question in it.
  let lastF = "";
  function quizSlide(): Slide | null {
    const have = [...quizzes.keys()].filter((g) => quizzes.get(g)!.length);
    if (!have.length) return null;
    // Half the pop quizzes are internet culture; most of the rest are the wider world.
    const others = have.filter((g) => g !== "trending");
    const g = have.includes("trending") && (!others.length || Math.random() < 0.5) ? "trending" : others.includes("world") && Math.random() < 0.7 ? "world" : rand(others);
    const list = quizzes.get(g)!;
    const formats = [...new Set(list.map((q) => q.f))];
    const f = rand(formats.length > 1 ? formats.filter((x) => x !== lastF) : formats);
    const [q] = list.splice(list.findIndex((x) => x.f === f), 1);
    if (!q) return null;
    lastF = q.f;
    return { kind: "quiz", q };
  }

  function draw(): Slide | null {
    count += 1;
    // A quiz is due: if the questions haven't loaded yet, it comes on the next card instead.
    if (count >= nextQuiz) {
      const q = quizSlide();
      if (q) {
        nextQuiz = count + 3 + Math.floor(Math.random() * 5);
        return q;
      }
    }
    if ((buckets.get("random")?.length || 0) < 4) void topUp();
    const from = cardFrom();
    const card = from && buckets.get(from)!.pop();
    return card ? { kind: "card", card } : null;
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
        if (s.kind === "card") {
          fit(el);
          prefit.observe(el);
        }
      }
    } finally {
      busy = false;
    }
  }

  function slide(s: Slide, i: number): HTMLElement {
    const el = h("section", { class: "slide", style: `--c: var(--${COLORS[i % COLORS.length]}); --tilt: ${rand([-3, -2, 2, 3])}deg` });
    if (s.kind === "card") cardSlide(el, s.card, i);
    else quizCard(el, s.q);
    return el;
  }

  function cardSlide(el: HTMLElement, s: Card, i: number) {
    el.setAttribute("aria-label", s.title);
    const art = (s.icon as IconName) || FEED_ICON[s.from as FeedId] || "compass";
    const link = s.links[0]?.u || "";
    const img = pic(s.img, "");
    const long = s.text.length + s.title.length > 300;
    const polaroid = img ? h("div", { class: `polaroid ${long ? "short" : ""}`, "aria-hidden": "true" }, img, h("div", { class: "art-fallback" }, badge(art))) : null;
    if (!polaroid) el.classList.add("textonly");
    const find = { title: s.title, link, img: s.img, from: s.k };
    const heart = h("button", { "aria-label": "Save", "aria-pressed": String(isSaved(state, link)), class: isSaved(state, link) ? "on" : "" }, icon("heart"));
    const setHeart = (on: boolean) => {
      heart.classList.toggle("on", on);
      heart.setAttribute("aria-pressed", String(on));
      savedPill.replaceChildren(icon("heart"), String(state.burrow.length));
      savedPill.hidden = !state.burrow.length;
    };
    const like = (force?: boolean) => {
      if (force && isSaved(state, link)) return;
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
    const text = h("p", { class: "slide-text", text: s.text });
    texts.set(el, sentencesOf(s.text));
    const body = h(
      "div",
      { class: "slide-body" },
      h("span", { class: `sticker ${i % 2 ? "r" : ""}` }, icon(art), s.k),
      h("h2", { class: `slide-title ${s.title.length > 90 ? "slide-title-long" : ""} ${polaroid ? "" : "slide-title-big"}`, text: s.title }),
      ...(s.sub ? [h("p", { class: "slide-sub", text: s.sub })] : []),
      text,
      h(
        "div",
        { class: "links" },
        ...s.links.slice(0, 3).map((l) => h("a", { class: "chip", href: l.u, target: "_blank", rel: "noopener", onClick: () => track("scroll-open") }, l.t, icon("open"))),
      ),
      ...(i === 1 ? [h("p", { class: "hint", "aria-hidden": "true" }, icon("chevron"))] : []),
    );
    const parts: (Node | null)[] = [polaroid, body, h("div", { class: "rail" }, heart, h("button", { "aria-label": "Share", onClick: () => shareOut(s.title, link) }, icon("share")))];
    el.append(...parts.filter((x): x is Node => Boolean(x)));
  }

  // ---------- fitting each card to the screen it's on ----------
  // A card shows as many whole sentences as fit, never a line cut in half. If even one sentence
  // won't fit beside a decent picture, the picture goes and the words stay.
  const texts = new WeakMap<HTMLElement, string[]>();
  const PIC_MIN = 120;
  const sizeKey = () => `${innerWidth}x${innerHeight}`;

  function fit(el: HTMLElement) {
    const all = texts.get(el);
    const text = el.querySelector<HTMLElement>(".slide-text");
    if (!all || !text || !el.isConnected) return;
    const pol = el.querySelector<HTMLElement>(".polaroid");
    const hint = el.querySelector<HTMLElement>(".hint");
    const side = getComputedStyle(el).display === "grid"; // picture beside the words (wide screens)
    el.classList.remove("nopic", "squeezed");
    if (hint) hint.hidden = false;
    const pad = (k: "paddingTop" | "paddingBottom") => parseFloat(getComputedStyle(el)[k]) || 0;
    const over = () => {
      const r = el.getBoundingClientRect();
      const floor = r.bottom - pad("paddingBottom") + 2;
      const roof = r.top + pad("paddingTop") - 14; // a tilted picture pokes up a little
      return [...el.children].some((k) => {
        if (k.classList.contains("rail") || k.classList.contains("heart-pop")) return false;
        const b = k.getBoundingClientRect();
        return b.height > 0 && (b.bottom > floor || b.top < roof); // a hidden picture has no box
      });
    };
    const tight = () => !side && !!pol && !el.classList.contains("nopic") && pol.getBoundingClientRect().height < PIC_MIN;
    let n = all.length;
    const show = (k: number) => (text.textContent = all.slice(0, k).join(" "));
    show(n);
    if ((over() || tight()) && hint) hint.hidden = true;
    while (n > 1 && (over() || tight())) show(--n);
    if ((over() || tight()) && pol) {
      // No room for a picture worth looking at: drop it, then give the words back.
      el.classList.add("nopic");
      while (n < all.length) {
        show(n + 1);
        if (over()) {
          show(n);
          break;
        }
        n += 1;
      }
    }
    if (over()) el.classList.add("squeezed"); // a tiny screen and a very long headline: the last resort
    el.dataset.fit = sizeKey();
  }

  // Cards near the screen are refitted when the window changes size or turns; the rest when they come close.
  const prefit = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting && (e.target as HTMLElement).dataset.fit !== sizeKey()) fit(e.target as HTMLElement);
    },
    { root: feed, rootMargin: "150% 0px" },
  );
  let resizing = 0;
  const refitNear = () => {
    cancelAnimationFrame(resizing);
    resizing = requestAnimationFrame(() => {
      const box = feed.getBoundingClientRect();
      for (const el of feed.querySelectorAll<HTMLElement>(".slide")) {
        const r = el.getBoundingClientRect();
        if (r.bottom > box.top - box.height * 1.5 && r.top < box.bottom + box.height * 1.5) fit(el);
      }
    });
  };
  addEventListener("resize", refitNear);
  void document.fonts?.ready.then(refitNear);
  onLeave(() => {
    prefit.disconnect();
    removeEventListener("resize", refitNear);
  });

  function quizCard(el: HTMLElement, q: Quiz) {
    el.classList.add("slide-quiz");
    const g = GENRE[q.g];
    const holder = h("div", { class: "quiz-holder" });
    const out = h("div", { class: "quiz-out" });
    const draw = (pick: number | null) => holder.replaceChildren(quizBody(q, pick != null, pick, answer));
    const answer = (k: number) => {
      const right = k === q.answer;
      quiz.played += 1;
      if (right) quiz.right += 1;
      quizPill.replaceChildren(icon("cap"), `${quiz.right}/${quiz.played}`);
      quizPill.hidden = false;
      buzz(right ? 14 : [30, 40, 30]);
      draw(k);
      const v = verdict(right, null, q.why, q.link);
      out.replaceChildren(v);
      if (right) boom(v);
      // On a short screen the verdict lands below the tab bar: bring it up inside the card.
      requestAnimationFrame(() => {
        if (el.scrollHeight > el.clientHeight + 4) el.scrollTo({ top: el.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      });
      track("scroll-quiz");
    };
    draw(null);
    // The label and the question sit in one box, like on the other cards, so the label is only as wide as its words.
    const head = h("div", { class: "quiz-top" }, h("span", { class: `sticker f-${g.color}` }, icon(g.icon), `Pop quiz · ${FORMAT[q.f]}`), h("h2", { class: "slide-title", text: q.prompt }));
    el.append(head, holder, out);
  }

  // Load every source; start once a few are in, and keep filling as the rest arrive.
  void topUp();
  const feeds = FEED_IDS.map((id) =>
    loadFeed(id).then((f) => {
      if (alive) buckets.set(id, shuffle(f.posts.map((p) => ({ ...p, from: id }))));
    }),
  );
  const pools = POOLS_OF.map(([b, ids]) =>
    Promise.allSettled(ids.map((p) => loadPool(p))).then((got) => {
      const cards: Card[] = [];
      got.forEach((g, k) => {
        if (g.status !== "fulfilled") return;
        for (const it of g.value.items) {
          const c = fromPool(ids[k], it);
          if (c) cards.push(c);
        }
      });
      if (alive && cards.length) buckets.set(b, shuffle(cards));
    }),
  );
  // Pop quizzes are for curiosity: capitals, flags and sums stay in Chaos mode.
  const qs = GENRES.filter((g) => g !== "maps" && g !== "maths").map((g) =>
    loadQs(g).then((s) => {
      if (alive) quizzes.set(g, shuffle(s.qs.filter((q) => !SCHOOLISH.has(q.f))));
    }),
  );
  let started = false;
  const begin = () => {
    if (started || !alive) return;
    started = true;
    void more(8);
  };
  [...feeds, ...pools].forEach((p) =>
    p.then(
      () => {
        // Enough of both halves for a varied first screenful.
        const live = [...buckets.keys()].filter((k) => buckets.get(k)!.length);
        const culture = live.filter((k) => CULTURE.has(k)).length;
        if (culture >= 5 && live.length - culture >= 4) begin();
      },
      () => {},
    ),
  );
  void Promise.allSettled([...feeds, ...pools, ...qs]).then(begin);
}

// ---------- the first visit: one screen, one button ----------

function welcome() {
  setFocusMode(true);
  const float = (name: IconName, cls: string) => badge(name, `float ${cls}`);
  mount(
    h(
      "section",
      { class: "welcome" },
      h(
        "div",
        { class: "welcome-art", "aria-hidden": "true" },
        float("planet", "w1 f-blue"),
        float("brain", "w2 f-pink"),
        float("hourglass", "w3 f-orange"),
        float("leaf", "w4 f-lime"),
        float("map", "w5 f-mint"),
        float("atom", "w6 f-lilac"),
        h("span", { class: "welcome-word" }, "diggsy", icon("spade", "logo-mark")),
      ),
      h("h1", { tabindex: "-1" }, "You were going to scroll anyway.", h("span", { class: "welcome-sub", text: "Brain rot, reversed." })),
      h(
        "button",
        {
          class: "btn btn-ink btn-xl",
          onClick: () => {
            state.intro = true;
            save(state);
            track("welcome-scroll");
            scrollView();
          },
        },
        "Start scrolling",
        icon("down"),
      ),
    ),
  );
}

/** Random articles straight from Wikipedia, like WikiTok, filtered for the game. */
async function randomArticles(): Promise<Card[]> {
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
  const res = await fetch(`https://en.wikipedia.org/w/api.php?${qs}`, { headers: { "Api-User-Agent": "DiggsyGame/0.5 (https://github.com/anvithagowda098/diggsy-game)" } });
  const j = await res.json();
  const pages: any[] = j?.query?.pages || [];
  return pages
    .filter((p) => p.extract && p.extract.length > 120 && !/^List of/i.test(p.title) && okay(`${p.title} ${p.description || ""} ${p.extract}`) && (p.thumbnail || p.extract.length > 280))
    .map((p) => ({
      from: "random",
      k: rand(["Random article", "Wikipedia roulette", "Pulled at random"]),
      title: String(p.title),
      sub: p.description ? String(p.description).charAt(0).toUpperCase() + String(p.description).slice(1) : undefined,
      text: String(p.extract),
      img: p.thumbnail?.source,
      icon: "dice",
      links: wiki(`https://en.wikipedia.org/wiki/${encodeURIComponent(String(p.title).replace(/ /g, "_"))}`),
    }));
}
