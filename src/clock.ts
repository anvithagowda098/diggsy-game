// Clock the internet: endless lanes. Three lives, +1 per right answer, beat your best.
// Every question picks one of the lane's pools at random. Higher-or-lower chains
// while it stays in one pool: the card you just revealed becomes the one to beat.

import type { Item, Pool, PoolId } from "./types.ts";
import { LANES, laneById, type Lane, type LaneKey } from "./lanes.ts";
import { cleanName, go, loadPool, mount, nav, onLeave, setFocusMode, state, topbar } from "./app.ts";
import { BASE, boom, buzz, countUp, exact, h, rand, shareOut, shuffle, toast, whatsapp, W_WORDS, L_WORDS } from "./ui.ts";
import { save } from "./store.ts";
import { track } from "./track.ts";
import { POOL, show } from "./pools.ts";
import { badge, icon, type IconName } from "./icons.ts";
import { dock, moreLess, nextButton, optButton, picCard, rfButtons, subject, verdict } from "./widgets.ts";

const LIVES = 3;
const laneOf = (p: PoolId) => LANES.find((l) => l.id !== "chaos" && l.pools.includes(p)) || LANES[LANES.length - 1];

// ---------- tiles ----------

export function laneTile(l: Lane) {
  const best = state.bests[l.id] || 0;
  return nav(
    `${BASE}clock/${l.id}/`,
    { class: `lane f-${l.color} ${l.id === "chaos" ? "lane-wide" : ""}` },
    badge(l.icon as IconName, "lane-badge"),
    h("span", { class: "lane-text" }, h("span", { class: "lane-name", text: l.name }), h("span", { class: "lane-tag", text: l.tag })),
    h("span", { class: "lane-best" }, best ? icon("trophy") : null, best ? String(best) : "New"),
  );
}

export function clockView() {
  setFocusMode(false);
  mount(
    h(
      "section",
      { class: "enter" },
      topbar(),
      h("h1", { tabindex: "-1", class: "page-title", text: "Clock the internet" }),
      h("div", { class: "lanes" }, ...[LANES[LANES.length - 1], ...LANES.slice(0, -1)].map(laneTile)),
    ),
  );
}

// ---------- one lane ----------

type Q =
  | { kind: "hl"; pool: PoolId; left: Item; right: Item }
  | { kind: "pick"; pool: PoolId; prompt: string; subject: string; sub?: string; img?: string; options: string[]; answer: number; reveal: string; link: string }
  | { kind: "rf"; pool: PoolId; item: Item };

type Run = {
  lane: LaneKey;
  score: number;
  lives: number;
  combo: number;
  prev?: Item;
  prevPool?: PoolId;
  used: Set<string>;
  pools: Partial<Record<PoolId, Pool>>;
  reals: Item[];
  fakes: Item[];
};

export function laneView(id: string) {
  const lane = laneById(id);
  if (!lane) return go(`${BASE}clock/`, true);
  setFocusMode(false);
  // Start fetching while they look at the lane.
  const ready = Promise.allSettled(lane.pools.map((p) => loadPool(p)));
  const q = new URLSearchParams(location.search);
  const theirs = Number(q.get("s"));
  const who = cleanName(q.get("n") || "") || "Your friend";
  const best = state.bests[lane.id] || 0;
  const startBtn = h(
    "button",
    {
      class: "btn btn-ink btn-xl",
      onClick: async () => {
        startBtn.replaceChildren("Loading…");
        const got = await ready;
        const pools: Run["pools"] = {};
        got.forEach((g, k) => {
          if (g.status === "fulfilled" && g.value.items?.length) pools[lane.pools[k]] = g.value;
        });
        if (!Object.keys(pools).length) {
          startBtn.replaceChildren("Start", icon("play"));
          toast("Couldn't load this one. Try again?");
          return;
        }
        track(`run-start-${lane.id}`);
        const odd = pools.oddities?.items || [];
        play({ lane: lane.id, score: 0, lives: LIVES, combo: 0, used: new Set(), pools, reals: odd.filter((i) => i.real), fakes: odd.filter((i) => !i.real) });
      },
    },
    "Start",
    icon("play"),
  ) as HTMLButtonElement;
  mount(
    h(
      "section",
      { class: "enter" },
      topbar(),
      h(
        "div",
        { class: `lane-hero f-${lane.color}` },
        badge(lane.icon as IconName, "hero-badge"),
        h("h1", { tabindex: "-1", text: lane.name }),
        h("div", { class: "hero-meta" }, hearts(LIVES), best ? h("span", { class: "pill" }, icon("trophy"), String(best)) : null),
        startBtn,
      ),
      theirs > 0 && theirs < 10000 ? h("p", { class: "challenge", text: `${who} clocked ${theirs}. Beat it.` }) : null,
      h("div", { class: "sec" }, h("h2", { text: "More lanes" })),
      h("div", { class: "lanes" }, ...LANES.filter((l) => l.id !== lane.id).map(laneTile)),
    ),
  );
}

const hearts = (n: number) =>
  h("span", { class: "lives", "aria-label": `${n} lives left` }, ...Array.from({ length: LIVES }, (_, k) => h("span", { class: k < n ? "" : "gone" }, icon("heart"))));

// ---------- making questions ----------

const mainArtist = (a: string) => a.split(/\s*(?:,|&| and | x | feat\.?| ft\.?| with )\s*/i)[0].trim();
const songTitle = (n: string) => n.replace(/\s*[([].*?[)\]]/g, "").trim();
const fresh = (run: Run, key: string, tries: number) => !run.used.has(key) || tries > 24;

function nextHL(run: Run, pool: PoolId): Q | null {
  const all = run.pools[pool]?.items || [];
  if (all.length < 4 || !POOL[pool].hl) return null;
  const chained = run.prev && run.prevPool === pool ? run.prev : null;
  const left = chained || rand(all);
  // Topics only face off inside their own category: cryptid vs cryptid.
  const items = left.group && pool === "topics" ? all.filter((i) => i.group === left.group) : all;
  for (let t = 0; t < 40; t++) {
    const right = rand(items);
    if (right.title === left.title || right.value === left.value || !fresh(run, pool + right.title, t)) continue;
    run.used.add(pool + right.title).add(pool + left.title);
    return { kind: "hl", pool, left, right };
  }
  return null;
}

function nextMusic(run: Run): Q | null {
  const songs = run.pools.music?.items || [];
  if (songs.length < 8) return null;
  for (let t = 0; t < 40; t++) {
    const s = rand(songs);
    const title = songTitle(s.title);
    const main = mainArtist(s.sub);
    const has = (x: string) => x.toLowerCase().includes(main.toLowerCase());
    if (!title || !main || has(title) || !fresh(run, `music${s.title}`, t)) continue;
    const reveal = `“${s.title}” by ${s.sub}. #${s.value} in ${s.group || "the charts"} right now.`;
    // Options come from the same country's chart when there are enough.
    const local = songs.filter((o) => o.group === s.group);
    const from = local.length >= 12 ? local : songs;
    if (Math.random() < 0.6) {
      const options = [s.sub];
      const seen = new Set([main.toLowerCase()]);
      for (const o of shuffle(from)) {
        if (options.length >= 4) break;
        const m = mainArtist(o.sub).toLowerCase();
        if (seen.has(m) || has(o.sub)) continue;
        seen.add(m);
        options.push(o.sub);
      }
      if (options.length < 4) continue;
      const sh = shuffle(options);
      run.used.add(`music${s.title}`);
      return { kind: "pick", pool: "music", prompt: "Who's behind it?", subject: `“${title}”`, img: s.img, options: sh, answer: sh.indexOf(s.sub), reveal, link: s.link };
    }
    const options = [title];
    const seen = new Set([main.toLowerCase()]);
    for (const o of shuffle(from)) {
      if (options.length >= 4) break;
      const m = mainArtist(o.sub).toLowerCase();
      const ot = songTitle(o.title);
      if (!ot || seen.has(m) || has(o.sub) || has(o.title) || options.includes(ot)) continue;
      seen.add(m);
      options.push(ot);
    }
    if (options.length < 4) continue;
    const sh = shuffle(options);
    run.used.add(`music${s.title}`);
    return { kind: "pick", pool: "music", prompt: `Which one is by ${main}?`, subject: main, img: s.img, options: sh.map((x) => `“${x}”`), answer: sh.indexOf(title), reveal, link: s.link };
  }
  return null;
}

function nextRF(run: Run): Q | null {
  if (!run.reals.length || !run.fakes.length) return null;
  for (let t = 0; t < 40; t++) {
    const item = Math.random() < 0.5 ? rand(run.reals) : rand(run.fakes);
    if (!fresh(run, `odd${item.title}`, t)) continue;
    run.used.add(`odd${item.title}`);
    return { kind: "rf", pool: "oddities", item };
  }
  return null;
}

function nextQ(run: Run): Q | null {
  const have = (Object.keys(run.pools) as PoolId[]).filter((p) => run.pools[p]?.items.length);
  // Forget what was asked once most of it has been seen.
  const size = have.reduce((a, p) => a + (run.pools[p]?.items.length || 0), 0);
  if (run.used.size > size * 0.8) run.used.clear();
  for (let t = 0; t < 12; t++) {
    const pool = rand(have);
    const q = pool === "music" ? nextMusic(run) : pool === "oddities" ? nextRF(run) : nextHL(run, pool);
    if (q) return q;
  }
  return null;
}

// ---------- playing ----------

function play(run: Run) {
  const q = nextQ(run);
  if (!q) return gameOver(run);
  ask(run, q);
}

function ask(run: Run, q: Q) {
  setFocusMode(true);
  const lane = laneById(run.lane)!;
  const home = laneOf(q.pool);
  const spec = POOL[q.pool];
  const lives = hearts(run.lives);
  const scorePill = h("span", { class: "pill score-pill", "aria-label": `Score ${run.score}` }, icon("bolt"), String(run.score));
  const quit = h("button", { class: "x", "aria-label": "End this run", onClick: () => (run.score ? gameOver(run) : laneView(lane.id)) }, icon("x"));
  const body = h("div", {});
  const after = h("div", {});
  const heading = h("h2", { class: "prompt", tabindex: "-1" });
  const screen = h("section", { class: "enter" });
  let autoNext = 0;
  onLeave(() => clearTimeout(autoNext));

  const done = (right: boolean, card?: Element | null) => {
    if (right) {
      run.score += 1;
      run.combo += 1;
      buzz(14);
      boom(card || after);
      if (run.combo > 0 && run.combo % 5 === 0) toast(`${run.combo} in a row`);
    } else {
      run.lives -= 1;
      run.combo = 0;
      buzz([30, 40, 30]);
    }
    lives.replaceWith(hearts(run.lives));
    scorePill.replaceChildren(icon("bolt"), String(run.score));
    const dead = run.lives <= 0;
    const next = nextButton(dead ? "See your score" : "Next", () => (dead ? gameOver(run) : play(run)), dead);
    screen.classList.add("has-dock");
    screen.append(dock(next));
    after.querySelector(".verdict")?.scrollIntoView({ block: "nearest" });
    if (q.kind === "hl" && right && !dead) autoNext = window.setTimeout(() => next.isConnected && play(run), 1300);
  };

  if (q.kind === "hl") {
    const hl = spec.hl!;
    heading.textContent = hl.q;
    const top = picCard(q.left, spec.icon, home.color, h("span", { class: "pic-value" }, show(hl, q.left.value), h("small", { text: hl.unit ? ` ${hl.unit}` : "" })), {}, "div");
    const hidden = h("span", { class: "hl-q", text: "?" });
    const bottom = picCard(q.right, spec.icon, home.color === "blue" ? "pink" : "blue", hidden, {}, "div");
    const row = moreLess(hl.more, hl.less, (more) => {
      row.querySelectorAll("button").forEach((b) => ((b as HTMLButtonElement).disabled = true));
      const right = more ? q.right.value >= q.left.value : q.right.value <= q.left.value;
      const val = h("span", {}, hl.year ? String(q.right.value) : "0");
      hidden.replaceWith(h("span", { class: "pic-value" }, val, h("small", { text: hl.unit ? ` ${hl.unit}` : "" })));
      if (!hl.year) countUp(val, q.right.value);
      bottom.classList.add(right ? "win" : "lose", "picked");
      bottom.append(h("span", { class: "stamp", text: right ? rand(W_WORDS) : rand(L_WORDS) }));
      run.prev = q.right;
      run.prevPool = q.pool;
      done(right, bottom);
    });
    body.append(h("div", { class: "hl" }, top, h("span", { class: "vs", "aria-hidden": "true", text: "VS" }), bottom), row);
  } else if (q.kind === "pick") {
    heading.textContent = q.prompt;
    const card = subject(q.subject, q.sub || null, q.img, true);
    const opts = h("div", { class: "opts" });
    const draw = (picked: number | null) =>
      opts.replaceChildren(...q.options.map((o, k) => optButton(k, o, () => choose(k), picked != null, k === q.answer, k === picked)));
    const choose = (k: number) => {
      draw(k);
      card.querySelector(".art")?.classList.remove("blur");
      after.append(verdict(k === q.answer, null, q.reveal, q.link));
      done(k === q.answer, after.querySelector(".verdict"));
    };
    draw(null);
    body.append(card, opts);
  } else {
    heading.textContent = "Real Wikipedia article, or cap?";
    body.append(subject(q.item.title, null));
    const holder = h("div", {});
    const draw = (picked: number | null) => holder.replaceChildren(rfButtons(picked != null, Boolean(q.item.real), picked, choose));
    const choose = (k: number) => {
      draw(k);
      const right = (k === 0) === Boolean(q.item.real);
      const text = q.item.real ? q.item.text || "" : "Made up.";
      after.append(verdict(right, null, text, q.item.real ? q.item.link : undefined, q.item.real ? q.item.img : undefined));
      done(right, after.querySelector(".verdict"));
    };
    draw(null);
    body.append(holder);
  }

  const label = q.kind === "hl" && q.pool === "topics" && q.left.group ? q.left.group : home.name;
  screen.append(
    h("div", { class: "gamebar" }, quit, h("div", { style: "flex:1" }), lives, scorePill),
    h(
      "div",
      { class: "label-row" },
      h("span", { class: `sticker f-${home.color}` }, icon(spec.icon), label),
      run.combo >= 2 ? h("span", { class: "pill" }, icon("flame"), `x${run.combo}`) : null,
    ),
    heading,
    body,
    after,
  );
  mount(screen, heading);
}

// ---------- game over ----------

const QUIPS: [number, string[]][] = [
  [0, ["Speedrun to zero. Respect.", "The internet humbled you."]],
  [1, ["Warm-up round.", "Tutorial complete."]],
  [5, ["Decent. The internet sees you.", "Not bad for a casual."]],
  [10, ["Chronically online (compliment).", "Okay, you're actually good."]],
  [20, ["You ARE the algorithm.", "Touch grass? Never heard of her."]],
];

function gameOver(run: Run) {
  setFocusMode(false);
  const lane = laneById(run.lane)!;
  const prev = state.bests[lane.id] || 0;
  const newBest = run.score > prev;
  state.bests[lane.id] = Math.max(prev, run.score);
  state.runs += 1;
  save(state);
  track(`run-end-${lane.id}`);
  const quip = rand([...QUIPS].reverse().find(([min]) => run.score >= min)![1]);
  const name = cleanName(state.name);
  const url = `${location.origin}${BASE}clock/${lane.id}/?s=${run.score}${name ? `&n=${encodeURIComponent(name)}` : ""}`;
  const text = `I clocked ${run.score} in ${lane.name} on Diggsy. Beat that.`;
  const head = h("h1", { class: "big-score", tabindex: "-1", text: "0" });
  mount(
    h(
      "section",
      { class: "enter" },
      topbar(),
      h("span", { class: `sticker f-${lane.color}` }, icon(lane.icon as IconName), lane.name),
      h("div", { class: "result-head" }, head, h("span", { class: "sticker r f-yellow" }, icon("trophy"), newBest && run.score ? "New best" : `Best ${Math.max(prev, run.score)}`)),
      h("p", { class: "score-line", style: "margin:-6px 0 18px", text: quip }),
      h(
        "div",
        { class: "stack" },
        h("button", { class: "btn btn-ink btn-xl", onClick: () => laneView(lane.id) }, "Run it back", icon("refresh")),
        h(
          "div",
          { class: "share-row" },
          h("a", { class: "btn f-lime", href: whatsapp(`${text} ${url}`), target: "_blank", rel: "noopener", onClick: () => track("run-share-whatsapp") }, icon("chat"), "Challenge the chat"),
          h("button", { class: "btn btn-icon", "aria-label": "More ways to share", onClick: () => shareOut(text, url) }, icon("share")),
        ),
      ),
      h("div", { class: "sec" }, h("h2", { text: "Try another" })),
      h("div", { class: "lanes" }, ...LANES.filter((l) => l.id !== lane.id).map(laneTile)),
    ),
  );
  countUp(head, run.score, exact, 500);
  if (newBest && run.score) boom(head);
}
