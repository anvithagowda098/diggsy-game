// Train (/train/): practice for the daily games where you type an answer and its rarity is the score.
// Five prompts, 30 seconds each. You type, a room of people empties (or fills) to show how many
// would have said the same, then you get five better answers to keep.
// The lists come from Wikipedia (scripts/gym.mts). Rare = few people look it up and few languages cover it.

import type { GymAsk, GymFile, GymItem, GymList } from "./types.ts";
import { cleanName, loadGym, loadGymIndex, mount, nav, onLeave, setFocusMode, state, topbar } from "./app.ts";
import { BASE, COLORS, boom, buzz, calm, countUp, exact, h, pic, rand, shareOut, shuffle, toast, whatsapp } from "./ui.ts";
import { isSaved, save, toggleFind } from "./store.ts";
import { track } from "./track.ts";
import { badge, icon, type IconName } from "./icons.ts";
import { dock, nextButton } from "./widgets.ts";
import { find, indexOf, rarity, type Index } from "./match.ts";

export type Mode = "rare" | "obvious" | "countries";
const SECONDS = 30;
const PROMPTS = 5;
const ROOM = 30; // people in the picture

type ModeInfo = { id: Mode; path: string; name: string; tag: string; color: string; icon: IconName; how: string };
export const MODES: ModeInfo[] = [
  { id: "rare", path: `${BASE}train/`, name: "Empty the room", tag: "Say what nobody else would", color: "yellow", icon: "sparkle", how: "Type a right answer. The fewer people who'd say it, the emptier the room." },
  { id: "obvious", path: `${BASE}train/obvious/`, name: "Pack the room", tag: "Say what everyone would", color: "pink", icon: "chat", how: "Type the answer everyone would give. Boring wins." },
  { id: "countries", path: `${BASE}train/countries/`, name: "Lost on the map", tag: "Name the countries people forget", color: "mint", icon: "compass", how: "Type a country that fits. The more forgotten it is, the better." },
];
const infoOf = (m: Mode) => MODES.find((x) => x.id === m)!;

/** How full the room is, from what everyone says (0) to what nobody does (100). */
const LEVELS: [number, string][] = [
  [0, "Everyone's here"],
  [15, "House party"],
  [40, "Group chat"],
  [65, "Two nerds"],
  [85, "Just you"],
];
const levelOf = (rare: number) => [...LEVELS].reverse().find(([min]) => rare >= min)![1];

export const wikiUrl = (x: GymItem) => `https://en.wikipedia.org/wiki/${encodeURIComponent((x.t || x.n).replace(/ /g, "_"))}`;
const picUrl = (x: GymItem) => (x.i ? `https://${x.i.includes("/thumb/") ? "thumb" : "upload"}.wikimedia.org/wikipedia/${x.i}` : undefined);

// ---------- one prompt ----------

/** A prompt ready to play: the answers that fit, how rare each is, and how to read what's typed. */
type Ask = { id: string; list: string; prompt: string; icon: IconName; color: string; items: GymItem[]; rare: number[]; index: Index; others?: { items: GymItem[]; index: Index } };

const indexes = new Map<string, Index>();
function indexFor(key: string, items: GymItem[], strip: string[] = []) {
  if (!indexes.has(key)) indexes.set(key, indexOf(items, strip));
  return indexes.get(key)!;
}

function askFrom(l: GymList, f: GymFile): Ask {
  return { id: l.id, list: l.id, prompt: l.prompt, icon: l.icon as IconName, color: l.color, items: f.items, rare: rarity(f.items.map((x) => x.w)), index: indexFor(l.id, f.items, l.strip) };
}

function askCountry(a: GymAsk, k: number, f: GymFile): Ask {
  const items = a.m.map((i) => f.items[i]);
  return { id: a.k, list: "countries", prompt: a.p, icon: "map", color: COLORS[k % COLORS.length], items, rare: rarity(items.map((x) => x.w)), index: indexFor(`c-${a.k}`, items), others: { items: f.items, index: indexFor("countries", f.items) } };
}

/** Five prompts nobody's had lately, easy ones first. Or exactly the ones in a friend's link. */
async function deal(mode: Mode, wanted: string[]): Promise<Ask[]> {
  const old = new Set(state.asked);
  const freshFirst = <T extends { id: string }>(a: T[]) => [...shuffle(a.filter((x) => !old.has(x.id))), ...shuffle(a.filter((x) => old.has(x.id)))];
  if (mode === "countries") {
    const f = await loadGym("countries");
    const all = f.asks!.map((a, k) => ({ id: a.k, a, k }));
    const theirs = wanted.map((w) => all.find((x) => x.id === w)).filter((x) => x != null);
    // Never five of the same kind ("starts with A", "starts with B").
    const kinds = new Map<string, number>();
    const mixed = freshFirst(all).filter((x) => {
      const kind = x.id.startsWith("thatstartswith") ? "letter" : x.id.startsWith("thatendsin") ? "ending" : x.id.startsWith("thatpays") ? "money" : x.id.startsWith("withalandborder") ? "border" : x.id.endsWith("speakingcountry") ? "speaks" : x.id.startsWith("in") ? "in" : x.id;
      kinds.set(kind, (kinds.get(kind) || 0) + 1);
      return kinds.get(kind)! <= 1 || (kind === "in" && kinds.get(kind)! <= 2);
    });
    return (theirs.length === PROMPTS ? theirs : shuffle(mixed.slice(0, PROMPTS))).map((x) => askCountry(x.a, x.k, f));
  }
  const lists = (await loadGymIndex()).filter((l) => mode === "rare" || l.obv);
  let picked = wanted.map((w) => lists.find((l) => l.id === w)).filter((l) => l != null);
  if (picked.length !== PROMPTS) {
    const easy = freshFirst(lists.filter((l) => l.easy));
    const rest = freshFirst(lists.filter((l) => !l.easy));
    picked = [easy[0], easy[1], rest[0], easy[2], rest[1]];
  }
  const got = await Promise.allSettled(picked.map(async (l) => askFrom(l, await loadGym(l.id))));
  const asks = got.flatMap((g) => (g.status === "fulfilled" ? [g.value] : []));
  if (asks.length < PROMPTS) throw new Error("Some lists didn't load");
  return asks;
}

// ---------- the room ----------

/** Thirty people. `here` of them are in the room to begin with; `to` are left once it settles. */
function room(here: number, to = here, note = "", color = "yellow") {
  const el = h("div", { class: `room f-${color}`, role: "img", "aria-label": note || `A room with ${to} of ${ROOM} people in it` });
  // The back row leaves first, so whoever is left stands at the front.
  const line = (from: number) => shuffle(Array.from({ length: 10 }, (_, k) => from + k));
  const order = [...line(20), ...line(10), ...line(0)];
  for (let k = 0; k < ROOM; k++) {
    const place = order.indexOf(k);
    const now = place < here;
    const then = place < to;
    el.append(h("i", { class: `${now ? "" : "out"} ${now !== then ? (then ? "arrive" : "leave") : ""}`.trim(), style: `--c:var(--${COLORS[(k * 3 + (k >> 3)) % COLORS.length]});--d:${calm() ? 0 : 150 + Math.abs(place - (now ? ROOM : 0)) * 28}ms;--h:${(k * 7) % 5}px` }));
  }
  return el;
}
const people = (rare: number) => Math.max(1, Math.round(ROOM * (1 - rare / 100)));

// ---------- before a run ----------

export function modeTile(m: ModeInfo) {
  const best = state.bests[`train-${m.id}`] || 0;
  return nav(
    m.path,
    { class: `lane f-${m.color}` },
    badge(m.icon, "lane-badge"),
    h("span", { class: "lane-text" }, h("span", { class: "lane-name", text: m.name }), h("span", { class: "lane-tag", text: m.tag })),
    h("span", { class: "lane-best" }, best ? icon("trophy") : null, best ? String(best) : "New"),
  );
}

export function trainTile() {
  const best = Math.max(0, ...MODES.map((m) => state.bests[`train-${m.id}`] || 0));
  return nav(
    `${BASE}train/`,
    { class: "lane lane-wide f-coral" },
    badge("trophy", "lane-badge"),
    h("span", { class: "lane-text" }, h("span", { class: "lane-name", text: "Train for trivia games" }), h("span", { class: "lane-tag", text: "Type the answer nobody else would" })),
    h("span", { class: "lane-best" }, best ? icon("trophy") : null, best ? String(best) : "New"),
  );
}

export function trainView(mode: Mode) {
  setFocusMode(false);
  const m = infoOf(mode);
  const q = new URLSearchParams(location.search);
  const theirs = Number(q.get("s"));
  const beat = theirs > 0 && theirs <= PROMPTS * 100 ? theirs : 0;
  const who = cleanName(q.get("n") || "") || "Your friend";
  const wanted = (q.get("p") || "").split(".").filter((x) => /^[a-z0-9]{2,40}$/.test(x));
  // Everything is fetched while they read, so Start opens the keyboard straight away.
  let ready = deal(mode, wanted);
  ready.catch(() => {});
  const best = state.bests[`train-${mode}`] || 0;
  const start = h(
    "button",
    {
      class: "btn btn-ink btn-xl",
      onClick: async () => {
        start.replaceChildren("Loading…");
        try {
          begin(mode, await ready, beat ? { who, score: beat } : undefined);
        } catch {
          ready = deal(mode, wanted);
          ready.catch(() => {});
          start.replaceChildren("Start", icon("play"));
          toast("Couldn't load this one. Try again?");
        }
      },
    },
    "Start",
    icon("play"),
  ) as HTMLButtonElement;
  mount(
    h(
      "section",
      { class: "enter train" },
      topbar(),
      h("h1", { tabindex: "-1", class: "page-title train-title", text: "Get scarily good at daily trivia games" }),
      beat ? h("p", { class: "challenge", text: `${who} got ${beat}${wanted.length === PROMPTS ? " on these five" : ""}. Beat it.` }) : null,
      h(
        "div",
        { class: `lane-hero f-${m.color}` },
        room(mode === "obvious" ? 7 : ROOM, mode === "obvious" ? ROOM : 4, " ", m.color),
        h("h2", { text: m.name }),
        h("p", { text: m.how }),
        best ? h("div", { class: "hero-meta" }, h("span", { class: "pill" }, icon("trophy"), String(best))) : null,
        start,
      ),
      h("div", { class: "lanes train-tiles" }, ...MODES.filter((x) => x.id !== mode).map(modeTile)),
      h("p", { class: "train-note", text: "Good practice if you play Krillion, Noillirk or Farflung. Diggsy isn't connected to any of them." }),
    ),
  );
}

// ---------- playing ----------

type Turn = { ask: Ask; at: number; points: number; next?: GymItem };
type Run = { mode: Mode; asks: Ask[]; turns: Turn[]; recalled: number; rival?: { who: string; score: number } };

function begin(mode: Mode, asks: Ask[], rival?: Run["rival"]) {
  track(`train-start-${mode}`);
  state.asked = [...asks.map((a) => a.id), ...state.asked].slice(0, 25);
  save(state);
  play({ mode, asks, turns: [], recalled: 0, rival });
}

const total = (run: Run) => run.turns.reduce((n, t) => n + t.points, 0);

function bar(run: Run, right: Node) {
  const quit = h("button", { class: "x", "aria-label": "End this run", onClick: () => trainView(run.mode) }, icon("x"));
  const now = run.turns.length;
  return h("div", { class: "gamebar" }, quit, h("div", { class: "segs", "aria-hidden": "true" }, ...run.asks.map((_, k) => h("span", { class: `seg ${k < now ? (run.turns[k].points >= 40 ? "ok" : run.turns[k].points ? "mid" : "no") : k === now ? "now" : ""}` }))), right);
}

function play(run: Run) {
  setFocusMode(true);
  const ask = run.asks[run.turns.length];
  const clock = h("span", { class: "pill clock-pill", role: "timer", "aria-label": `${SECONDS} seconds` }, String(SECONDS));
  const say = h("p", { class: "train-say", role: "status", "aria-live": "polite" });
  const input = h("input", { id: "answer", class: "input", type: "text", autocomplete: "off", autocorrect: "off", autocapitalize: "words", spellcheck: "false", enterkeyhint: "go", maxlength: "60", placeholder: "Type it" }) as HTMLInputElement;
  let over = false;
  const end = (at: number, why?: string) => {
    if (over) return;
    over = true;
    clearInterval(tick);
    input.blur(); // puts the keyboard away
    settle(run, ask, at, why);
  };
  const form = h(
    "form",
    {
      class: "guess",
      onSubmit: (e: Event) => {
        e.preventDefault();
        const typed = input.value.trim();
        if (!typed) return input.focus();
        const { at } = find(typed, ask.index);
        if (at >= 0) return end(at);
        // Not one of ours: say so, and let them try again. It never costs more than the seconds it took.
        const near = ask.others ? find(typed, ask.others.index).at : -1;
        say.textContent = near >= 0 ? `${ask.others!.items[near].n} doesn't fit this one.` : "Not on our list. Try another.";
        if (near < 0) track(`train-miss-${ask.list}`);
        input.classList.remove("shake");
        void input.offsetWidth; // so the shake plays again
        input.classList.add("shake");
        buzz([20, 30, 20]);
        input.select();
      },
    },
    h("label", { for: "answer", class: "sr-only", text: ask.prompt }),
    input,
    h("div", { class: "train-go" }, h("button", { class: "btn f-lime", type: "submit", text: "Lock it in" }), h("button", { class: "btn train-skip", type: "button", onClick: () => end(-1, "Skipped") }, "Skip")),
  );
  const fuse = h("div", { class: "fuse", "aria-hidden": "true" }, h("i", { style: `animation-duration:${SECONDS}s` }));
  mount(
    h(
      "section",
      { class: "enter train" },
      bar(run, clock),
      fuse,
      h("div", { class: "label-row" }, h("span", { class: `sticker f-${ask.color}` }, icon(ask.icon), run.mode === "obvious" ? "What would everyone say?" : "What would nobody say?")),
      h("h2", { class: "prompt", text: ask.prompt }),
      form,
      say,
      room(run.mode === "obvious" ? 0 : ROOM, run.mode === "obvious" ? 0 : ROOM, " ", ask.color),
    ),
    input,
  );
  const t0 = performance.now();
  let shown = SECONDS;
  const tick = setInterval(() => {
    const left = Math.max(0, Math.ceil(SECONDS - (performance.now() - t0) / 1000));
    if (left !== shown) {
      shown = left;
      clock.textContent = String(left);
      clock.classList.toggle("low", left <= 5);
    }
    if (!left) {
      // Whatever was typed when the clock ran out still counts.
      const { at } = find(input.value, ask.index);
      end(at, "Time's up");
    }
  }, 100);
  onLeave(() => clearInterval(tick));
}

// ---------- the answer ----------

/** Five answers worth remembering: rarer than theirs, spread out, with a picture where there is one. */
function rarer(ask: Ask, at: number): number[] {
  const mine = at >= 0 ? ask.rare[at] : 0;
  const taught = new Set(state.taught[ask.list] || []);
  const good = (min: number) => ask.items.flatMap((x, k) => (!x.x && k !== at && ask.rare[k] >= min ? [k] : []));
  let pool = good(Math.max(45, mine + 4));
  if (pool.length < 5) pool = good(Math.max(30, mine - 25));
  if (pool.length < 5) pool = good(0).slice(-12);
  const out: number[] = [];
  for (let b = 0; b < 5; b++) {
    const part = pool.slice(Math.floor((pool.length * b) / 5), Math.floor((pool.length * (b + 1)) / 5));
    const fresh = part.filter((k) => !taught.has(ask.items[k].n));
    const from = fresh.length ? fresh : part;
    // One with a picture and something to say about it sticks best.
    const seen = from.filter((k) => ask.items[k].i);
    const told = (seen.length ? seen : from).filter((k) => (ask.items[k].d || "").length > 32);
    if (from.length) out.push(rand(told.length ? told : seen.length ? seen : from));
  }
  return out;
}

function row(x: GymItem, side: string, me = false) {
  const link = wikiUrl(x);
  const img = pic(picUrl(x), "");
  const heart = h("button", { class: "keep", "aria-pressed": String(isSaved(state, link)), "aria-label": `Save ${x.n}` }, icon("heart"));
  heart.addEventListener("click", () => {
    const on = toggleFind(state, { title: x.n, link, img: picUrl(x), from: "Train" });
    heart.setAttribute("aria-pressed", String(on));
    if (on) buzz(12);
  });
  return h(
    "li",
    { class: `steal ${me ? "me" : ""}` },
    h("span", { class: `steal-pic art ${img ? "" : "noimg"}` }, img, h("b", { text: side })),
    h("a", { class: "steal-text", href: link, target: "_blank", rel: "noopener" }, h("b", { text: x.n }), x.d ? h("span", { text: x.d }) : null),
    heart,
  );
}

function settle(run: Run, ask: Ask, at: number, why?: string) {
  const obvious = run.mode === "obvious";
  const x = at >= 0 ? ask.items[at] : null;
  const rare = at >= 0 ? ask.rare[at] : 0;
  const points = at < 0 ? 0 : Math.max(1, obvious ? 100 - rare : rare);
  const better = obvious ? ask.items.slice(0, 5).map((_, k) => k) : rarer(ask, at);
  // Did they use something we showed them on another day (or another round)?
  const recalled = Boolean(x && !obvious && (state.taught[ask.list] || []).includes(x.n));
  if (recalled) run.recalled += 1;
  const next = obvious ? ask.items[0] : ask.items[better[better.length - 1]];
  run.turns.push({ ask, at, points, next });
  if (!obvious) {
    state.taught[ask.list] = [...new Set([...better.map((k) => ask.items[k].n), ...(state.taught[ask.list] || [])])].slice(0, 60);
    save(state);
  }
  const last = run.turns.length >= run.asks.length;
  const good = points >= 65;
  const left = x ? people(rare) : obvious ? 0 : ROOM;
  const title = h("h2", { class: "train-name", tabindex: "-1", text: x ? x.n : why || "Time's up" });
  const looks = x ? x.v < 1 ? "It doesn't even have its own Wikipedia page." : `${x.v < 2 ? "One person" : `About ${exact(round(x.v))} people`} a day look${x.v < 2 ? "s" : ""} it up on Wikipedia.` : obvious ? "Say anything next time. The first thing in your head is usually it." : "Any right answer beats silence.";
  const card = h(
    "div",
    { class: `verdict train-verdict ${points >= 65 ? "f-lime" : points >= 40 ? "f-yellow" : points ? "f-orange" : "no"}` },
    h("span", { class: "stamp", "aria-label": `${points} points`, text: `+${points}` }),
    x?.i ? pic(picUrl(x), "", "verdict-pic") : null,
    x ? h("span", { class: "sticker f-card", text: levelOf(rare) }) : null,
    title,
    x?.d ? h("p", { text: `${x.d}.` }) : null,
    h("p", { class: "small", text: looks }),
    recalled ? h("p", { class: "train-recall" }, icon("check"), "You picked this one up here.") : null,
  );
  const scorePill = h("span", { class: "pill score-pill", "aria-label": `Score ${total(run)}` }, icon("bolt"), String(total(run)));
  const screen = h(
    "section",
    { class: "enter train has-dock" },
    bar(run, scorePill),
    h("p", { class: "train-asked", text: ask.prompt }),
    room(obvious ? 0 : ROOM, left, x ? `${levelOf(rare)}: ${left} of ${ROOM} people` : " ", ask.color),
    card,
    h("div", { class: "sec train-sec" }, h("h2", { text: obvious ? "Our guess at the top five" : at >= 0 && rare >= 85 ? "Five more like it" : "Five rarer ones" })),
    h("ol", { class: "steals" }, ...better.map((k) => row(ask.items[k], obvious ? `#${k + 1}` : `+${Math.max(1, ask.rare[k])}`, k === at))),
    dock(nextButton(last ? "See your score" : "Next", () => (last ? finish(run) : play(run)), last)),
  );
  mount(screen, title);
  if (points) buzz(good ? [12, 40, 12] : 14);
  if (good) setTimeout(() => card.isConnected && boom(card.querySelector(".stamp")), calm() ? 0 : 500);
}

/** 1,873 to 1,900: nobody needs the last digits. */
const round = (n: number) => (n < 20 ? n : n < 100 ? Math.round(n / 5) * 5 : Number(n.toPrecision(2)));

// ---------- the end ----------

const QUIPS: [number, string[]][] = [
  [0, ["Everybody starts somewhere.", "The room is packed. You're in it."]],
  [120, ["Warmed up.", "You know things. Now know weirder things."]],
  [220, ["The group chat is scared of you.", "Good pulls."]],
  [320, ["Who even knows that? You do.", "People are leaving the room."]],
  [420, ["Total silence in there.", "Unwell amount of knowledge."]],
];
const DULL: [number, string[]][] = [
  [0, ["You think differently. Not useful here.", "Too interesting for this one."]],
  [250, ["Pretty normal, actually.", "Nearly one of the crowd."]],
  [400, ["You ARE the crowd.", "Perfectly average. That's the win."]],
];

function finish(run: Run) {
  setFocusMode(false);
  const m = infoOf(run.mode);
  const score = total(run);
  const key = `train-${run.mode}`;
  const prev = state.bests[key] || 0;
  state.bests[key] = Math.max(prev, score);
  state.runs += 1;
  save(state);
  track(`train-finish-${run.mode}`);
  const name = cleanName(state.name);
  const url = `${location.origin}${m.path}?s=${score}&p=${run.asks.map((a) => a.id).join(".")}${name ? `&n=${encodeURIComponent(name)}` : ""}`;
  const text = run.mode === "obvious" ? `I packed the room: ${score}/500 on Diggsy. Same five for you.` : `I emptied the room: ${score}/500 on Diggsy. Same five for you.`;
  const quip = rand([...(run.mode === "obvious" ? DULL : QUIPS)].reverse().find(([min]) => score >= min)![1]);
  const head = h("h1", { class: "big-score", tabindex: "-1", text: "0" });
  const rival = run.rival;
  mount(
    h(
      "section",
      { class: "enter train" },
      topbar(),
      h("span", { class: `sticker f-${m.color}` }, icon(m.icon), m.name),
      h("div", { class: "result-head" }, h("div", { class: "of" }, head, h("span", { text: "/500" })), h("span", { class: "sticker r f-yellow" }, icon("trophy"), score > prev ? "New best" : `Best ${prev}`)),
      rival ? h("p", { class: "versus", text: score > rival.score ? `You beat ${rival.who.replace("Your", "your")} by ${score - rival.score}.` : score === rival.score ? `Dead level with ${rival.who.replace("Your", "your")}.` : `${rival.who} wins by ${rival.score - score}.` }) : h("p", { class: "score-line", style: "margin:-6px 0 18px", text: quip }),
      run.recalled ? h("p", { class: "note", text: run.recalled === 1 ? "One of those was an answer you picked up here." : `${run.recalled} of those were answers you picked up here.` }) : null,
      h(
        "ol",
        { class: "tally card" },
        ...run.turns.map((t) =>
          h(
            "li",
            {},
            h("span", { class: `tally-n ${t.points >= 65 ? "f-lime" : t.points >= 40 ? "f-yellow" : t.points ? "f-orange" : "f-coral"}`, text: String(t.points) }),
            h("span", { class: "tally-text" }, h("small", { text: t.ask.prompt }), h("b", { text: t.at >= 0 ? t.ask.items[t.at].n : "Nothing" }), t.next && t.points < 85 && t.next !== t.ask.items[t.at] ? h("span", {}, "Next time: ", h("a", { class: "link", href: wikiUrl(t.next), target: "_blank", rel: "noopener", text: t.next.n })) : null),
          ),
        ),
      ),
      h(
        "div",
        { class: "stack", style: "margin-top:20px" },
        h("button", { class: "btn btn-ink btn-xl", onClick: () => again(run.mode) }, "Five more", icon("refresh")),
        h(
          "div",
          { class: "share-row" },
          h("a", { class: "btn f-lime", href: whatsapp(`${text} ${url}`), target: "_blank", rel: "noopener", onClick: () => track("train-share-whatsapp") }, icon("chat"), "Challenge the chat"),
          h("button", { class: "btn btn-icon", "aria-label": "More ways to share", onClick: () => (track("train-share-more"), shareOut(text, url)) }, icon("share")),
        ),
        nav(BASE, { class: "btn f-lilac" }, "Scroll weird stuff to know", icon("right")),
      ),
      h("div", { class: "sec" }, h("h2", { text: "Try another" })),
      h("div", { class: "lanes" }, ...MODES.filter((x) => x.id !== run.mode).map(modeTile)),
    ),
  );
  countUp(head, score, exact, 700);
  if (score > prev && score) boom(head);
}

/** Straight into five new prompts, without a friend's link hanging around in the address. */
function again(mode: Mode) {
  history.replaceState(null, "", infoOf(mode).path);
  trainView(mode);
}
