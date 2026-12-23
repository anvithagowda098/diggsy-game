// Daily: the Daily Dig (five questions, same for everyone), its result and sharing.

import { ROUND_NAMES, type Card, type Dig, type Round } from "./types.ts";
import { boot, cleanName, mount, nav, rollOver, setFocusMode, state, topbar } from "./app.ts";
import { BASE, W_WORDS, boom, buzz, countUp, exact, fmt, h, nice, pic, rand, shareOut, toast, whatsapp, type Child } from "./ui.ts";
import { MILESTONES, currentStreak, finish, save, type Play } from "./store.ts";
import { track } from "./track.ts";
import { LANES } from "./lanes.ts";
import { FORMAT, GENRE } from "./genres.ts";
import { quizAnswer, quizBody } from "./quizui.ts";
import { laneTile } from "./clock.ts";
import { badge, icon, type IconName } from "./icons.ts";
import { dock, nextButton, optButton, picCard, rfButtons, subject, verdict } from "./widgets.ts";

const POINTS = 200;
let dig: Dig;
let live = true;

const squares = (right: boolean[]) => right.map((r) => (r ? "🟩" : "⬜")).join("");
const digUrl = (n: number) => (n === boot.latest ? `${BASE}daily/` : `${BASE}dig/${n}/`);
const playFor = (n: number): Play => (state.plays[n] ??= { picks: [], right: [], points: [], done: false });
const art = (r: Round): IconName => (r.kind === "quiz" ? GENRE[r.q.g].icon : (r.icon as IconName) || (r.kind === "realfake" ? "cap" : r.kind === "guess" ? "clock" : "crown"));
const label = (r: Round) => (r.kind === "quiz" ? `${r.q.tag || GENRE[r.q.g].name} · ${FORMAT[r.q.f]}` : r.label || ROUND_NAMES[r.kind]);
const prompt = (r: Round) => (r.kind === "quiz" ? r.q.prompt : r.prompt);

// ---------- the friend who sent the link ----------

type Friend = { n: number; right: boolean[]; streak: number; name: string };
function readFriend(): Friend | null {
  const m = new URLSearchParams(location.search)
    .get("b")
    ?.match(/^(\d{1,6})\.([01]{3,8})\.(\d{1,4})(?:\.(.*))?$/);
  if (!m) return null;
  return { n: +m[1], right: [...m[2]].map((c) => c === "1"), streak: +m[3], name: cleanName(m[4] || "") };
}
const friend = readFriend();
const friendScore = (f: Friend) => `${f.right.filter(Boolean).length}/${f.right.length}`;

// ---------- entry ----------

export function todayView(which: "today" | "archive") {
  rollOver();
  dig = which === "archive" && boot.dig ? boot.dig : boot.today;
  live = dig.n === boot.latest;
  const play = state.plays[dig.n];
  if (play?.done) renderResult();
  else if (play && play.picks.length) renderRound(play.picks.length);
  else if (friend) renderLanding(friend);
  else renderHome();
}

export function listView() {
  setFocusMode(false);
  mount(h("section", { class: "enter" }, topbar(), h("h1", { tabindex: "-1", text: "Past Digs", style: "font-size:40px;margin:10px 0 16px" }), nav(`${BASE}daily/`, { class: "btn f-lime" }, "Play today's Dig", icon("play"))));
}

// ---------- home ----------

function ticker() {
  if (!boot.ticker?.length) return null;
  const item = (t: { i: string; t: string }, hidden: boolean) => h("span", { "aria-hidden": hidden ? "true" : null }, icon(t.i as IconName), t.t);
  return h(
    "div",
    { class: "ticker", role: "marquee", "aria-label": "Today on the internet" },
    h("div", { class: "ticker-track" }, ...boot.ticker.map((t) => item(t, false)), ...boot.ticker.map((t) => item(t, true))),
  );
}

function dots(play: Play | undefined, total: number) {
  return h(
    "div",
    { class: "dots", "aria-hidden": "true" },
    ...Array.from({ length: total }, (_, k) => h("span", { class: `dot ${play && k < play.right.length ? (play.right[k] ? "ok" : "no") : ""}` })),
  );
}

function renderHome() {
  setFocusMode(false);
  const s = currentStreak(state, boot.latest);
  const play = state.plays[dig.n];
  // What kinds of question today: "What it means", "Who's this", "Name the meme"...
  const kinds = dig.rounds.flatMap((r) => (r.kind === "quiz" ? [{ label: FORMAT[r.q.f], g: r.q.g }] : []));
  const today = kinds.filter((k, i) => kinds.findIndex((x) => x.label === k.label) === i);
  mount(
    h(
      "section",
      { class: "enter" },
      topbar(),
      ticker(),
      h(
        "div",
        { class: "daily f-yellow" },
        h("span", { class: "sticker", text: live ? `Daily Dig #${dig.n}` : `Dig #${dig.n} · ${nice(dig.date)}` }),
        h("h1", { tabindex: "-1", text: live ? "Five rabbit holes, on the internet and off it." : `Dig #${dig.n}` }),
        today.length ? h("div", { class: "genre-row", "aria-label": "Today's questions" }, ...today.map((k) => h("span", { class: "pill" }, icon(GENRE[k.g].icon), k.label))) : null,
        dots(play, dig.rounds.length),
        h("button", { class: "btn btn-ink", onClick: start }, live ? "Play" : `Play #${dig.n}`, icon("play")),
      ),
      h(
        "div",
        { class: "chips" },
        h("span", { class: "pill", "aria-label": `${s} day streak` }, icon("flame"), `${s} day streak`),
        state.shields ? h("span", { class: "pill", "aria-label": `${state.shields} streak shields` }, icon("shield"), String(state.shields)) : null,
      ),
      !live && h("p", { class: "center", style: "margin-top:16px" }, nav(`${BASE}daily/`, { class: "link", text: "Today's Dig" })),
      h("div", { class: "sec" }, h("h2", { text: "Endless" })),
      h("div", { class: "lanes" }, ...LANES.map(laneTile)),
    ),
  );
}

// ---------- the friend's landing ----------

function renderLanding(f: Friend) {
  setFocusMode(false);
  track("landing-view");
  const same = f.n === dig.n;
  mount(
    h(
      "section",
      { class: "enter" },
      topbar(h("span")),
      h(
        "div",
        { class: "card f-pink sharecard" },
        h("span", { class: "sticker", text: `${f.name || "Your friend"} · Dig #${f.n}` }),
        miniSquares(f.right),
        h("p", { class: "score-line" }, friendScore(f), f.streak > 1 ? h("span", { class: "streak-inline" }, icon("flame"), String(f.streak)) : null),
      ),
      h("h1", { tabindex: "-1", style: "font-size:40px;margin:6px 0 18px", text: same ? `Can you beat ${friendScore(f)}?` : `Today's Dig is #${dig.n}` }),
      h(
        "div",
        { class: "stack" },
        h(
          "button",
          {
            class: "btn btn-ink btn-xl",
            onClick: () => {
              track("landing-play");
              state.intro = true;
              start();
            },
          },
          "Play",
          icon("play"),
        ),
        !same && f.n < boot.latest && h("a", { class: "btn", href: `${digUrl(f.n)}${location.search}`, text: `Play #${f.n} to compare` }),
      ),
    ),
  );
}

function miniSquares(right: boolean[]) {
  return h(
    "div",
    { class: "squares", role: "img", "aria-label": `${right.filter(Boolean).length} of ${right.length} right` },
    ...right.map((r) => h("span", { class: r ? "sq on" : "sq" })),
  );
}

// ---------- rounds ----------

function start() {
  const play = playFor(dig.n);
  if (!play.picks.length) track(live ? "dig-start" : "dig-start-archive");
  save(state);
  renderRound(play.picks.length);
}

/** Score one answer. Every round is worth 200; the guess round scales with how close you were. */
function score(r: Round, pick: number): { right: boolean; points: number } {
  switch (r.kind) {
    case "hol": {
      const winner = r.a.value >= r.b.value ? 0 : 1;
      return { right: pick === winner, points: pick === winner ? POINTS : 0 };
    }
    case "what":
      return { right: pick === r.answer, points: pick === r.answer ? POINTS : 0 };
    case "realfake": {
      const right = (pick === 0) === r.real;
      return { right, points: right ? POINTS : 0 };
    }
    case "guess": {
      if (r.year) {
        const years = Math.abs(pick - r.answer);
        return { right: years <= 3, points: Math.round(POINTS * Math.max(0, 1 - years / 40)) };
      }
      const off = Math.abs(pick - r.answer) / r.answer;
      return { right: off <= 0.25, points: Math.round(POINTS * Math.max(0, 1 - off)) };
    }
    case "quiz":
      return { right: pick === r.q.answer, points: pick === r.q.answer ? POINTS : 0 };
  }
}

function answer(i: number, pick: number) {
  const play = playFor(dig.n);
  if (play.picks.length !== i) return; // double tap
  const s = score(dig.rounds[i], pick);
  play.picks.push(pick);
  play.right.push(s.right);
  play.points.push(s.points);
  save(state);
  buzz(s.right ? 14 : [30, 40, 30]);
  renderRound(i, true);
}

function renderRound(i: number, revealed = false) {
  if (i >= dig.rounds.length) return endGame();
  setFocusMode(true);
  const r = dig.rounds[i];
  const play = playFor(dig.n);
  const pick = play.picks[i] ?? null;
  const right = play.right[i];
  const body = h("div", {});
  let feedback: Child = null;
  const counters: [HTMLElement, number][] = [];

  if (r.kind === "hol") {
    const winner = r.a.value >= r.b.value ? 0 : 1;
    const hl = h("div", { class: "hl" });
    [r.a, r.b].forEach((c: Card, k) => {
      const val = revealed ? h("span", { class: "pic-value" }, h("span", { text: "0" }), h("small", { text: ` ${r.unit}` })) : null;
      if (val) counters.push([val.firstChild as HTMLElement, c.value]);
      const cls = revealed ? `${k === winner ? "win" : "lose"} ${k === pick ? "picked" : ""}` : "";
      const card = picCard(c, art(r), k ? "pink" : "blue", val, { class: cls, onClick: () => answer(i, k), disabled: revealed, "aria-label": `${c.title}${revealed ? `: ${exact(c.value)} ${r.unit}` : ""}` });
      if (revealed && k === winner) card.append(h("span", { class: "stamp", text: k === pick ? rand(W_WORDS) : "This one" }));
      hl.append(card);
      if (k === 0) hl.append(h("span", { class: "vs", "aria-hidden": "true", text: "VS" }));
    });
    body.append(hl);
    if (revealed) {
      feedback = verdict(right, play.points[i], "", (winner === 0 ? r.a : r.b).link);
    }
  } else if (r.kind === "what") {
    body.append(subject(r.title, null, r.img, r.blur && !revealed));
    const opts = h("div", { class: "opts" });
    r.options.forEach((o, k) => opts.append(optButton(k, o, () => answer(i, k), revealed, k === r.answer, k === pick)));
    body.append(opts);
    if (revealed) feedback = verdict(right, play.points[i], r.extract, r.link);
  } else if (r.kind === "realfake") {
    body.append(subject(r.title, r.blurb || null));
    body.append(rfButtons(revealed, r.real, pick, (k) => answer(i, k)));
    if (revealed) feedback = verdict(right, play.points[i], r.reveal, r.link, r.real ? r.img : undefined);
  } else if (r.kind === "quiz") {
    body.append(quizBody(r.q, revealed, pick, (k) => answer(i, k)));
    if (revealed) feedback = verdict(right, play.points[i], r.q.why, r.q.link, r.q.img);
  } else {
    const box = subject(r.title, null);
    // Steam headers are wide; anything else (Pokémon art, covers) is shown whole.
    const banner = r.img ? h("div", { class: `banner ${/steam/.test(r.img) ? "" : "contain"}` }, pic(r.img, "")) : null;
    if (banner) box.prepend(banner);
    body.append(box);
    if (!revealed) {
      const input = h("input", { id: "guess", class: "input", type: "number", inputmode: "numeric", min: "0", step: "1", placeholder: r.year ? "Year" : "Your guess", required: true }) as HTMLInputElement;
      body.append(
        h(
          "form",
          {
            class: "guess",
            onSubmit: (e: Event) => {
              e.preventDefault();
              const g = Math.round(Number(input.value));
              if (input.value !== "" && Number.isFinite(g) && g >= 0) answer(i, g);
              else input.focus();
            },
          },
          h("label", { for: "guess", class: "sr-only", text: `Your guess, in ${r.unit}` }),
          input,
          h("button", { class: "btn f-lime", type: "submit", text: "Lock it in" }),
        ),
      );
    } else {
      const g = pick ?? 0;
      if (r.year) {
        const years = Math.abs(g - r.answer);
        feedback = verdict(right, play.points[i], `${r.why || `${r.title}: ${r.answer}.`} You said ${g}${years ? `, ${years} year${years === 1 ? "" : "s"} off` : ", spot on"}.`, r.link);
      } else {
        const off = Math.round((Math.abs(g - r.answer) / r.answer) * 100);
        feedback = verdict(right, play.points[i], `${exact(r.answer)} ${r.unit}. You said ${exact(g)}, ${off}% off.`, r.link);
      }
    }
  }

  const last = i === dig.rounds.length - 1;
  const next = revealed ? nextButton(last ? "See your score" : "Next", () => renderRound(i + 1), last) : null;
  const heading = h("h2", { class: "prompt", tabindex: "-1", text: prompt(r) });
  const screen = h(
    "section",
    { class: `${revealed ? "" : "enter"} ${next ? "has-dock" : ""}` },
    h(
      "div",
      { class: "gamebar" },
      h("button", { class: "x", "aria-label": "Pause and go home", onClick: () => renderHome() }, icon("x")),
      h(
        "div",
        { class: "segs", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(dig.rounds.length), "aria-valuenow": String(i + (revealed ? 1 : 0)) },
        ...dig.rounds.map((_, k) => h("span", { class: `seg ${k < play.right.length ? (play.right[k] ? "ok" : "no") : k === i ? "now" : ""}` })),
      ),
    ),
    h("div", { class: "label-row" }, h("span", { class: `sticker ${r.kind === "quiz" ? `f-${GENRE[r.q.g].color}` : ""}` }, icon(art(r)), label(r))),
    heading,
    body,
    feedback,
    next ? dock(next) : null,
  );
  mount(screen, revealed ? screen.querySelector<HTMLElement>(".verdict-title") : heading);
  for (const [el, v] of counters) countUp(el, v);
  if (revealed && right) boom(screen.querySelector(".verdict"));
  if (revealed) screen.querySelector(".verdict")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function endGame() {
  const play = playFor(dig.n);
  if (!play.done) {
    const r = finish(state, dig.n, live);
    // A Daily streak reaching 2, 3, 5, 7... days: counted with no ID, like return visits.
    if (r.streakMoved && MILESTONES.includes(state.streak)) track(`streak-${state.streak}`);
    save(state);
    track(live ? "dig-finish" : "dig-finish-archive");
    renderResult(r);
  } else renderResult();
}

// ---------- result and sharing ----------

function shareLink() {
  const play = playFor(dig.n);
  const bits = play.right.map((r) => (r ? 1 : 0)).join("");
  const streak = live ? currentStreak(state, boot.latest) : 0;
  const name = cleanName(state.name);
  const b = `${dig.n}.${bits}.${streak}${name ? `.${name}` : ""}`;
  return `${location.origin}${digUrl(dig.n)}?b=${encodeURIComponent(b).replace(/%20/g, "+")}`;
}

function shareText() {
  const play = playFor(dig.n);
  const got = play.right.filter(Boolean).length;
  const streak = live ? currentStreak(state, boot.latest) : 0;
  return [`Diggsy #${dig.n} · ${got}/${play.right.length}${streak > 1 ? ` · ${streak}-day streak` : ""}`, squares(play.right), `Can you beat me? ${shareLink()}`].join("\n");
}

const HYPE = ["Humbling.", "Humbling.", "Warming up.", "Solid dig.", "Big brain.", "Perfect. Brain fully un-rotted."];

function renderResult(news?: { usedShield: boolean; newShield: boolean }) {
  setFocusMode(false);
  const play = playFor(dig.n);
  const got = play.right.filter(Boolean).length;
  const total = play.points.reduce((a, b) => a + b, 0);
  const streak = currentStreak(state, boot.latest);

  const versus =
    friend && friend.n === dig.n
      ? (() => {
          const theirs = friend.right.filter(Boolean).length;
          const who = friend.name || "your friend";
          const line = got > theirs ? `You beat ${who}, ${got} to ${theirs}.` : got === theirs ? `Tied with ${who} at ${got}.` : `${who} wins this one, ${theirs} to ${got}.`;
          return h("p", { class: "versus", text: line });
        })()
      : null;

  const wa = h("a", { class: "btn f-lime", href: whatsapp(shareText()), target: "_blank", rel: "noopener", onClick: () => track("share-whatsapp") }, icon("chat"), "Send to the group chat");
  const nameInput = h("input", {
    id: "name",
    class: "input input-sm",
    type: "text",
    autocomplete: "nickname",
    maxlength: "20",
    placeholder: "Your name on the card",
    value: state.name,
    onInput: (e: Event) => {
      state.name = cleanName((e.target as HTMLInputElement).value);
      save(state);
      wa.setAttribute("href", whatsapp(shareText()));
    },
  });

  const recap = h(
    "ol",
    { class: "recap" },
    ...dig.rounds.map((r, k) =>
      h(
        "li",
        { class: play.right[k] ? "ok" : "no" },
        h("span", { class: "sr-only", text: play.right[k] ? "Right: " : "Wrong: " }),
        h("span", { class: "mark" }, icon(play.right[k] ? "check" : "x")),
        h("span", { text: recapLine(r) }),
      ),
    ),
  );

  mount(
    h(
      "section",
      { class: "enter" },
      topbar(),
      h(
        "div",
        { class: "result-head" },
        h("h1", { class: "big-score", tabindex: "-1", text: `${got}/${play.right.length}` }),
        h("span", { class: "sticker r f-pink", text: `${exact(total)} pts` }),
      ),
      h("p", { class: "score-line", style: "margin:-6px 0 16px", text: HYPE[got] || "" }),
      versus,
      news?.usedShield ? h("p", { class: "pill note-pill" }, icon("shield"), "Shield used") : null,
      news?.newShield ? h("p", { class: "pill note-pill" }, icon("shield"), "Shield earned") : null,
      h(
        "div",
        { class: "card f-blue sharecard" },
        h("p", { class: "card-title", text: `Diggsy #${dig.n}` }),
        miniSquares(play.right),
        h("p", { class: "score-line" }, `${got}/${play.right.length}`, streak > 1 && live ? h("span", { class: "streak-inline" }, icon("flame"), String(streak)) : null),
      ),
      h(
        "div",
        { class: "stack" },
        wa,
        h(
          "div",
          { class: "share-row" },
          h("label", { for: "name", class: "sr-only", text: "Your name on the card" }),
          nameInput,
          h(
            "button",
            {
              class: "btn btn-icon",
              "aria-label": "More ways to share",
              onClick: async () => {
                const how = await shareOut(shareText());
                if (how !== "cancelled" && how !== "failed") track(`share-${how}`);
              },
            },
            icon("share"),
          ),
        ),
      ),
      h("div", { class: "sec" }, h("h2", { text: "Keep going" })),
      h("div", { class: "lanes" }, laneTile(LANES[LANES.length - 1]), ...LANES.slice(0, -1).sort(() => Math.random() - 0.5).slice(0, 2).map(laneTile)),
      h("div", { class: "sec" }, h("h2", { text: "Rabbit hole" })),
      holeCard(),
      live ? h("p", { class: "next-drop", text: nextDropText(), "data-next": "" }) : h("div", { style: "margin-top:16px" }, nav(`${BASE}daily/`, { class: "btn", text: "Today's Dig" })),
      h("details", { class: "card" }, h("summary", { text: "Answers" }), recap),
    ),
  );
  if (live) tickCountdown();
}

function recapLine(r: Round) {
  switch (r.kind) {
    case "hol": {
      const [w, l] = r.a.value >= r.b.value ? [r.a, r.b] : [r.b, r.a];
      return `${w.title} (${fmt(w.value)}) beat ${l.title} (${fmt(l.value)})`;
    }
    case "what":
      return `${r.title}: ${r.options[r.answer]}`;
    case "realfake":
      return `“${r.title}” was ${r.real ? "real" : "cap"}`;
    case "guess":
      return r.year ? `${r.title}: ${r.answer}` : `${r.title}: ${fmt(r.answer)} ${r.unit}`;
    case "quiz":
      return quizAnswer(r.q);
  }
}

function holeCard() {
  const hole = dig.hole;
  const extract = hole.extract.length > 300 ? hole.extract.slice(0, 300).replace(/\s+\S*$/, "") + "…" : hole.extract;
  return h(
    "div",
    { class: "card hole" },
    pic(hole.img, "", "hole-pic"),
    h("h2", { text: hole.title }),
    h("p", { text: extract }),
    h(
      "a",
      {
        class: "btn f-orange",
        href: hole.link,
        target: "_blank",
        rel: "noopener",
        onClick: () => {
          if (!state.burrow.some((b) => b.link === hole.link)) state.burrow.unshift({ n: dig.n, title: hole.title, link: hole.link, img: hole.img, from: `Dig #${dig.n}` });
          save(state);
          toast("Saved");
          track("hole-open");
        },
      },
      "Go down it",
      icon("open"),
    ),
  );
}

// The Dig drops at 8 pm IST, which is 14:30 UTC.
function nextDropText() {
  const now = new Date();
  const drop = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 14, 30));
  if (drop <= now) drop.setUTCDate(drop.getUTCDate() + 1);
  const mins = Math.max(1, Math.round((drop.getTime() - now.getTime()) / 60000));
  const hrs = Math.floor(mins / 60);
  return `Next Dig in ${hrs ? `${hrs}h ` : ""}${mins % 60}m`;
}
function tickCountdown() {
  const el = document.querySelector<HTMLElement>("[data-next]");
  if (!el) return;
  // It went live while this page was open.
  const next = boot.next?.[0];
  if (next && Date.parse(next.drop || "") <= Date.now()) return el.replaceWith(h("div", { style: "margin-top:16px" }, nav(`${BASE}daily/`, { class: "btn", text: `Dig #${next.n} is out` })));
  el.textContent = nextDropText();
  setTimeout(tickCountdown, 30_000);
}

