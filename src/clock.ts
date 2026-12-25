// Endless lanes. Three lives, +1 per right answer, beat your best.
// Every question is drawn at random from the lane's genres.

import type { Quiz } from "./types.ts";
import { LANES, laneById, type Lane, type LaneKey } from "./lanes.ts";
import { cleanName, go, loadQs, mount, nav, setFocusMode, state, topbar } from "./app.ts";
import { BASE, boom, buzz, countUp, exact, h, rand, shareOut, toast, whatsapp } from "./ui.ts";
import { save } from "./store.ts";
import { track } from "./track.ts";
import { GENRE, FORMAT } from "./genres.ts";
import { badge, icon, type IconName } from "./icons.ts";
import { dock, nextButton, verdict } from "./widgets.ts";
import { quizBody } from "./quizui.ts";
import { trainTile } from "./train.ts";

const LIVES = 3;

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
      h("h1", { tabindex: "-1", class: "page-title", text: "Endless" }),
      h("div", { class: "lanes" }, trainTile(), ...[LANES[LANES.length - 1], ...LANES.slice(0, -1)].map(laneTile)),
    ),
  );
}

// ---------- one lane ----------

type Run = { lane: LaneKey; score: number; lives: number; combo: number; used: Set<string>; qs: Quiz[]; lastF?: string };

export function laneView(id: string) {
  const lane = laneById(id);
  if (!lane) return go(`${BASE}clock/`, true);
  setFocusMode(false);
  // Start fetching while they look at the lane.
  const ready = Promise.allSettled(lane.genres.map((g) => loadQs(g)));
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
        const qs = got.flatMap((g) => (g.status === "fulfilled" ? g.value.qs : []));
        if (!qs.length) {
          startBtn.replaceChildren("Start", icon("play"));
          toast("Couldn't load this one. Try again?");
          return;
        }
        track(`run-start-${lane.id}`);
        play({ lane: lane.id, score: 0, lives: LIVES, combo: 0, used: new Set(), qs });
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

// ---------- playing ----------

const keyOf = (q: Quiz) => q.prompt + (q.clue || q.pic || "") + q.opts.map((o) => o.t).join("|");

/** A format at random (never the same one twice running), then a question in it: no lane is all one kind. */
function nextQ(run: Run): Quiz | null {
  if (!run.qs.length) return null;
  if (run.used.size >= run.qs.length * 0.85) run.used.clear();
  const fresh = run.qs.filter((q) => !run.used.has(keyOf(q)));
  const formats = [...new Set(fresh.map((q) => q.f))];
  const f = rand(formats.length > 1 ? formats.filter((x) => x !== run.lastF) : formats);
  const q = rand(fresh.filter((x) => x.f === f));
  if (!q) return null;
  run.used.add(keyOf(q));
  run.lastF = q.f;
  return q;
}

function play(run: Run) {
  const q = nextQ(run);
  if (!q) return gameOver(run);
  ask(run, q);
}

function ask(run: Run, q: Quiz) {
  setFocusMode(true);
  const lane = laneById(run.lane)!;
  const g = GENRE[q.g];
  const lives = hearts(run.lives);
  const scorePill = h("span", { class: "pill score-pill", "aria-label": `Score ${run.score}` }, icon("bolt"), String(run.score));
  const quit = h("button", { class: "x", "aria-label": "End this run", onClick: () => (run.score ? gameOver(run) : laneView(lane.id)) }, icon("x"));
  const holder = h("div", {});
  const after = h("div", {});
  const heading = h("h2", { class: "prompt", tabindex: "-1", text: q.prompt });
  const screen = h("section", { class: "enter" });

  const draw = (pick: number | null) => holder.replaceChildren(quizBody(q, pick != null, pick, choose));
  const choose = (k: number) => {
    const right = k === q.answer;
    draw(k);
    after.append(verdict(right, null, q.why, q.link, q.img));
    if (right) {
      run.score += 1;
      run.combo += 1;
      buzz(14);
      boom(after.querySelector(".verdict") || after);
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
  };
  draw(null);

  screen.append(
    h("div", { class: "gamebar" }, quit, h("div", { style: "flex:1" }), lives, scorePill),
    h(
      "div",
      { class: "label-row" },
      h("span", { class: `sticker f-${g.color}` }, icon(g.icon), FORMAT[q.f]),
      run.combo >= 2 ? h("span", { class: "pill" }, icon("flame"), `x${run.combo}`) : null,
    ),
    heading,
    holder,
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
