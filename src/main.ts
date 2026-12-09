import "./style.css";
import { ROUND_NAMES, type Dig, type Round } from "./types.ts";
import { currentStreak, finish, load, save, type Play } from "./store.ts";
import { initTracking, track } from "./track.ts";

// The page carries its Dig inline (written at build time), so there is
// nothing to fetch and no server to pay for.
type Boot = { mode: "live" | "archive" | "list"; latest: number; dig: Dig };
const boot: Boot = JSON.parse(document.getElementById("dig-data")?.textContent || "{}");
const BASE = import.meta.env.BASE_URL; // always ends with "/"
const dig = boot.dig;
const live = boot.mode === "live" || dig.n === boot.latest;
const app = document.getElementById("app")!;
const state = load();
const POINTS = 200;
const canShare = typeof navigator.share === "function";

// ---------- tiny DOM helper (text always goes in as text, never as HTML) ----------

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Child[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "text") el.textContent = String(v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c != null && c !== false) el.append(c);
  return el;
}

function mount(screen: HTMLElement, focus?: HTMLElement | null) {
  app.replaceChildren(screen);
  window.scrollTo({ top: 0 });
  (focus || screen.querySelector<HTMLElement>("h1, h2"))?.focus({ preventScroll: true });
}

// Internet-style numbers: 52.7K, 1.1M. `exact` for the guess round.
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const fmt = (n: number) => (n >= 10000 ? compact.format(n) : n.toLocaleString("en-US"));
const exact = (n: number) => n.toLocaleString("en-US");
const linkText = (url: string) =>
  /steampowered/.test(url)
    ? "See it on Steam"
    : /music\.apple/.test(url)
      ? "Play it on Apple Music"
      : /anilist/.test(url)
        ? "See it on AniList"
        : /ycombinator/.test(url)
          ? "Open the post"
          : "Read on Wikipedia";
const nice = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const squares = (right: boolean[]) => right.map((r) => (r ? "🟦" : "⬜")).join("");
const digUrl = (n: number) => (n === boot.latest ? BASE : `${BASE}dig/${n}/`);

// ---------- the friend who sent the link ----------

type Friend = { n: number; right: boolean[]; streak: number; name: string };
const cleanName = (s: string) => s.replace(/[^\p{L}\p{N} .'-]/gu, "").trim().slice(0, 20);

function readFriend(): Friend | null {
  const m = new URLSearchParams(location.search)
    .get("b")
    ?.match(/^(\d{1,6})\.([01]{3,8})\.(\d{1,4})(?:\.(.*))?$/);
  if (!m) return null;
  return { n: +m[1], right: [...m[2]].map((c) => c === "1"), streak: +m[3], name: cleanName(m[4] || "") };
}
const friend = readFriend();
const friendLabel = (f: Friend) => (f.name ? `${f.name}'s` : "Your friend's");
const friendScore = (f: Friend) => `${f.right.filter(Boolean).length}/${f.right.length}`;

// ---------- shared bits ----------

function topbar(right?: Child) {
  return h(
    "header",
    { class: "topbar" },
    h("a", { class: "brand", href: BASE, text: "Diggsy" }),
    right ?? null,
  );
}

function streakText() {
  const s = currentStreak(state, boot.latest);
  return s > 0 ? `Streak ${s}` : "No streak yet";
}

function miniCard(right: boolean[]) {
  return h(
    "div",
    { class: "squares", role: "img", "aria-label": `${right.filter(Boolean).length} of ${right.length} right` },
    ...right.map((r) => h("span", { class: r ? "sq sq-on" : "sq" })),
  );
}

function playFor(n: number): Play {
  return (state.plays[n] ??= { picks: [], right: [], points: [], done: false });
}

// ---------- screens ----------

function renderHome() {
  const s = currentStreak(state, boot.latest);
  const screen = h(
    "section",
    { class: "screen" },
    topbar(h("span", { class: "meta", text: streakText() })),
    h(
      "div",
      { class: "hero" },
      h("p", { class: "eyebrow", text: live ? `Today's Dig · #${dig.n}` : `Dig #${dig.n} · ${nice(dig.date)}` }),
      h("h1", { tabindex: "-1", text: live ? "What did the internet dig into yesterday?" : `What the internet dug into on ${nice(dig.dataDate)}` }),
      h("p", { class: "muted", text: "5 rounds · about 2 minutes · no sign-up" }),
      h("button", { class: "btn btn-primary", onClick: start, text: live ? "Play today's Dig" : `Play Dig #${dig.n}` }),
    ),
    h(
      "div",
      { class: "chips" },
      h("div", { class: "chip" }, h("strong", { text: String(s) }), h("span", { text: s === 1 ? " day streak" : " day streak" })),
      h(
        "div",
        { class: "chip", title: "A shield saves your streak if you miss one day. You earn one every 7 days in a row, up to 2." },
        h("strong", { text: String(state.shields) }),
        h("span", { text: state.shields === 1 ? " shield" : " shields" }),
      ),
    ),
    h(
      "div",
      { class: "card" },
      h("h2", { class: "card-title", text: "How it works" }),
      h(
        "ul",
        { class: "plain" },
        h("li", { text: "A new Dig drops every evening around 8 pm IST. Same five rounds for everyone." }),
        h("li", { text: "Real data, not trivia: what the internet read, played, streamed and watched yesterday, plus one weird Wikipedia article that may be fake." }),
        h("li", { text: "Finish, share your squares with your batch, and fall down today's rabbit hole." }),
      ),
    ),
    !live && h("p", { class: "center" }, h("a", { class: "link", href: BASE, text: "Play today's Dig instead" })),
    footer(),
  );
  mount(screen);
}

function renderLanding(f: Friend) {
  track("landing-view");
  const same = f.n === dig.n;
  const screen = h(
    "section",
    { class: "screen" },
    topbar(h("span", { class: "meta", text: "sent to you" })),
    h(
      "div",
      { class: "card card-soft" },
      h("p", { class: "eyebrow", text: `${friendLabel(f)} result · Dig #${f.n}` }),
      miniCard(f.right),
      h("p", { class: "score-line", text: `${friendScore(f)}${f.streak > 1 ? ` · on a ${f.streak}-day streak` : ""}` }),
    ),
    h("h1", { tabindex: "-1", text: same ? `Can you beat ${friendScore(f)}?` : `They played Dig #${f.n}. Today's is #${dig.n}.` }),
    h("p", { class: "muted", text: "Five rounds, about two minutes. No sign-up, no app needed." }),
    h("button", {
      class: "btn btn-primary",
      onClick: () => {
        track("landing-play");
        start();
      },
      text: `Play Dig #${dig.n}`,
    }),
    !same &&
      f.n < boot.latest &&
      h("p", { class: "center" }, h("a", { class: "link", href: `${digUrl(f.n)}${location.search}`, text: `Play Dig #${f.n} to compare` })),
    h("p", { class: "muted small center", text: "Diggsy: the daily dig into what the internet is obsessed with." }),
    footer(),
  );
  mount(screen);
}

function start() {
  const play = playFor(dig.n);
  if (!play.picks.length) track(live ? "dig-start" : "dig-start-archive");
  save(state);
  renderRound(play.picks.length);
}

function progress(i: number, revealed: boolean) {
  const play = playFor(dig.n);
  return h(
    "div",
    { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(dig.rounds.length), "aria-valuenow": String(i + (revealed ? 1 : 0)) },
    ...dig.rounds.map((_, k) => h("span", { class: k < play.right.length ? (play.right[k] ? "seg seg-right" : "seg seg-wrong") : k === i ? "seg seg-now" : "seg" })),
  );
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
      const off = Math.abs(pick - r.answer) / r.answer;
      return { right: off <= 0.25, points: Math.round(POINTS * Math.max(0, 1 - off)) };
    }
  }
}

function answer(i: number, pick: number) {
  const play = playFor(dig.n);
  if (play.picks.length !== i) return; // double tap
  const r = dig.rounds[i];
  const s = score(r, pick);
  play.picks.push(pick);
  play.right.push(s.right);
  play.points.push(s.points);
  save(state);
  renderRound(i, true);
}

function optionButton(label: Child, sub: Child[], onPick: () => void, cls = "") {
  const lines = sub.filter(Boolean).map((x) => h("span", {}, x));
  return h("button", { class: `option ${cls}`.trim(), onClick: onPick }, h("span", { class: "option-title" }, label), lines.length ? h("span", { class: "option-sub" }, ...lines) : null);
}

function renderRound(i: number, revealed = false) {
  if (i >= dig.rounds.length) return endGame();
  const r = dig.rounds[i];
  const play = playFor(dig.n);
  const pick = play.picks[i] ?? null;
  const right = play.right[i];
  const body = h("div", { class: "round-body" });
  let feedback: Child = null;

  const state = (k: number, correct: boolean) =>
    !revealed ? "" : [correct ? "is-right" : "", k === pick ? "is-picked" : "", k === pick && !correct ? "is-wrong" : ""].join(" ");
  const lock = (btn: HTMLButtonElement) => {
    if (revealed) btn.disabled = true;
    return btn;
  };

  if (r.kind === "hol") {
    const winner = r.a.value >= r.b.value ? 0 : 1;
    [r.a, r.b].forEach((c, k) => {
      body.append(
        lock(
          optionButton(
            c.title,
            [c.sub, revealed && h("strong", { class: "value", text: `${fmt(c.value)} ${r.unit}` })],
            () => answer(i, k),
            state(k, k === winner),
          ),
        ),
      );
      if (k === 0) body.append(h("p", { class: "vs", "aria-hidden": "true", text: "or" }));
    });
    if (revealed) {
      const w = winner === 0 ? r.a : r.b;
      const l = winner === 0 ? r.b : r.a;
      feedback = verdict(right, play.points[i], `${w.title}: ${fmt(w.value)} ${r.unit}. ${l.title}: ${fmt(l.value)}.`, w.link);
    }
  } else if (r.kind === "what") {
    body.append(h("div", { class: "subject" }, h("p", { class: "subject-title", text: r.title })));
    r.options.forEach((o, k) => body.append(lock(optionButton(o, [], () => answer(i, k), state(k, k === r.answer)))));
    if (revealed) feedback = verdict(right, play.points[i], r.extract, r.link);
  } else if (r.kind === "realfake") {
    body.append(h("div", { class: "subject" }, h("p", { class: "subject-title", text: r.title }), r.blurb ? h("p", { class: "muted", text: r.blurb }) : null));
    const row = h("div", { class: "pair" });
    ["Real", "Fake"].forEach((label, k) => row.append(lock(optionButton(label, [], () => answer(i, k), `option-short ${state(k, (k === 0) === r.real)}`))));
    body.append(row);
    if (revealed) feedback = verdict(right, play.points[i], r.reveal, r.link);
  } else {
    body.append(h("div", { class: "subject" }, h("p", { class: "subject-title", text: r.title })));
    if (!revealed) {
      const input = h("input", {
        id: "guess",
        class: "input",
        type: "number",
        inputmode: "numeric",
        min: "0",
        step: "1",
        placeholder: "Your guess",
        required: true,
        "aria-describedby": "guess-help",
      }) as HTMLInputElement;
      const form = h(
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
        h("button", { class: "btn btn-primary", type: "submit", text: "Lock it in" }),
      );
      body.append(form, h("p", { id: "guess-help", class: "muted small", text: `Within 25% counts as right. Closer means more points.` }));
    } else {
      const g = pick ?? 0;
      const off = Math.round((Math.abs(g - r.answer) / r.answer) * 100);
      feedback = verdict(right, play.points[i], `The answer: ${exact(r.answer)} ${r.unit}. You said ${exact(g)}, ${off}% off.`, r.link);
    }
  }

  const last = i === dig.rounds.length - 1;
  const next = revealed ? (h("button", { class: "btn btn-primary", onClick: () => renderRound(i + 1), text: last ? "See your result" : "Next round" }) as HTMLButtonElement) : null;
  const heading = h("h2", { class: "prompt", tabindex: "-1", text: r.prompt });
  const screen = h(
    "section",
    { class: "screen" },
    topbar(h("span", { class: "meta", text: `Dig #${dig.n}` })),
    progress(i, revealed),
    h("p", { class: "eyebrow", text: `Round ${i + 1} of ${dig.rounds.length} · ${r.label || ROUND_NAMES[r.kind]}` }),
    heading,
    body,
    feedback,
    next,
    // For Real or fake the source would give the answer away, so it waits for the reveal.
    revealed || r.kind !== "realfake" ? h("p", { class: "source", text: `Source: ${r.source}` }) : null,
  );
  mount(screen, revealed ? screen.querySelector<HTMLElement>(".verdict-title") : heading);
  // On a phone the verdict and Next button sit below the fold: bring them up.
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  next?.scrollIntoView({ block: "end", behavior: calm ? "auto" : "smooth" });
}

function verdict(right: boolean, points: number, text: string, link?: string) {
  return h(
    "div",
    { class: `verdict ${right ? "verdict-right" : "verdict-wrong"}` },
    h("p", { class: "verdict-title", tabindex: "-1", text: right ? `Right! +${points} points` : points > 0 ? `Not quite. +${points} points` : "Not this time" }),
    h("p", { text }),
    link ? h("a", { class: "link", href: link, target: "_blank", rel: "noopener", text: linkText(link) }) : null,
  );
}

function endGame() {
  const play = playFor(dig.n);
  if (!play.done) {
    const r = finish(state, dig.n, live);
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

function renderResult(news?: { usedShield: boolean; newShield: boolean }) {
  const play = playFor(dig.n);
  const got = play.right.filter(Boolean).length;
  const total = play.points.reduce((a, b) => a + b, 0);
  const streak = currentStreak(state, boot.latest);

  const versus =
    friend && friend.n === dig.n
      ? (() => {
          const theirs = friend.right.filter(Boolean).length;
          const who = friend.name || "Your friend";
          const line = got > theirs ? `You beat ${who}: ${got} to ${theirs}.` : got === theirs ? `You tied with ${who} at ${got}.` : `${who} wins this one, ${theirs} to ${got}.`;
          return h("p", { class: "versus", text: line });
        })()
      : null;

  const status = h("p", { class: "toast", role: "status", "aria-live": "polite" });
  const say = (t: string) => {
    status.textContent = t;
    setTimeout(() => (status.textContent = ""), 2500);
  };

  const nameInput = h("input", {
    id: "name",
    class: "input",
    type: "text",
    autocomplete: "given-name",
    maxlength: "20",
    placeholder: "e.g. Aditi",
    value: state.name,
    onInput: (e: Event) => {
      state.name = cleanName((e.target as HTMLInputElement).value);
      save(state);
      wa.href = `https://wa.me/?text=${encodeURIComponent(shareText())}`;
    },
  });

  const wa = h("a", {
    class: "btn btn-primary",
    href: `https://wa.me/?text=${encodeURIComponent(shareText())}`,
    target: "_blank",
    rel: "noopener",
    onClick: () => track("share-whatsapp"),
    text: "Share to WhatsApp",
  });

  const more = h("button", {
    class: "btn",
    onClick: async () => {
      const text = shareText();
      if (canShare) {
        try {
          await navigator.share({ text });
          track("share-native");
        } catch {}
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        track("share-copy");
        say("Copied. Paste it in your batch group.");
      } catch {
        say("Couldn't copy. Long-press the squares to copy them.");
      }
    },
    text: canShare ? "More ways to share" : "Copy result",
  });

  const recap = h(
    "ol",
    { class: "recap" },
    ...dig.rounds.map((r, k) =>
      h(
        "li",
        { class: play.right[k] ? "ok" : "no" },
        h("span", { class: "sr-only", text: play.right[k] ? "Right: " : "Wrong: " }),
        h("span", { "aria-hidden": "true", class: "mark", text: play.right[k] ? "✓" : "✗" }),
        h("span", { text: recapLine(r) }),
      ),
    ),
  );

  const screen = h(
    "section",
    { class: "screen" },
    topbar(h("span", { class: "meta", text: streak > 0 ? `Streak ${streak}` : "" })),
    h("p", { class: "eyebrow", text: `Dig #${dig.n} done${live ? "" : ` · ${nice(dig.date)}`}` }),
    h("div", { class: "score" }, h("h1", { class: "big", tabindex: "-1", text: `${got}/${play.right.length}` }), h("p", { class: "muted", text: `${exact(total)} points` })),
    versus,
    news?.usedShield ? h("p", { class: "note", text: "A shield saved your streak for the day you missed." }) : null,
    news?.newShield ? h("p", { class: "note", text: `7 days in a row: you earned a shield. It covers one missed day.` }) : null,
    h(
      "div",
      { class: "card card-soft sharecard" },
      h("p", { class: "card-title", text: `Diggsy #${dig.n}` }),
      miniCard(play.right),
      h("p", { class: "score-line", text: `${got}/${play.right.length}${streak > 1 && live ? ` · ${streak}-day streak` : ""}` }),
      h("p", { class: "muted small", text: "Your card shows squares only: no spoilers." }),
    ),
    wa,
    more,
    status,
    h("div", { class: "field" }, h("label", { for: "name", text: "Name on your card (optional)" }), nameInput),
    holeCard(),
    live
      ? h("p", { class: "next", text: nextDropText(), "data-next": "" })
      : h("p", { class: "center" }, h("a", { class: "btn", href: BASE, text: "Play today's Dig" })),
    h("details", { class: "card" }, h("summary", { text: "Today's answers" }), recap),
    burrow(),
    footer(),
  );
  mount(screen);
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
      return `“${r.title}” was ${r.real ? "real" : "fake"}`;
    case "guess":
      return `${fmt(r.answer)} ${r.unit} on “${r.title}”`;
  }
}

function holeCard() {
  const hole = dig.hole;
  const extract = hole.extract.length > 420 ? hole.extract.slice(0, 420).replace(/\s+\S*$/, "") + "…" : hole.extract;
  return h(
    "div",
    { class: "card hole" },
    h("p", { class: "eyebrow", text: "Today's rabbit hole" }),
    h("h2", { class: "card-title", text: hole.title }),
    h("p", { text: extract }),
    h("a", {
      class: "btn",
      href: hole.link,
      target: "_blank",
      rel: "noopener",
      onClick: () => {
        if (!state.burrow.some((b) => b.title === hole.title)) state.burrow.unshift({ n: dig.n, title: hole.title, link: hole.link });
        state.burrow = state.burrow.slice(0, 200);
        save(state);
        track("hole-open");
      },
      text: "Go down it",
    }),
  );
}

function burrow() {
  if (!state.burrow.length) return null;
  return h(
    "details",
    { class: "card" },
    h("summary", { text: `Your Burrow · ${state.burrow.length} ${state.burrow.length === 1 ? "find" : "finds"}` }),
    h(
      "ul",
      { class: "plain burrow" },
      ...state.burrow.map((b) => h("li", {}, h("a", { class: "link", href: b.link, target: "_blank", rel: "noopener", text: b.title }), h("span", { class: "muted small", text: ` · Dig #${b.n}` }))),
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
  return `Next Dig drops around 8 pm, in ${hrs ? `${hrs}h ` : ""}${mins % 60}m.`;
}
function tickCountdown() {
  const el = app.querySelector<HTMLElement>("[data-next]");
  if (!el) return;
  el.textContent = nextDropText();
  setTimeout(tickCountdown, 30_000);
}

function footer() {
  return h(
    "footer",
    { class: "footer" },
    h(
      "p",
      {},
      h("a", { class: "link", href: `${BASE}dig/`, text: "Past Digs" }),
      " · Data from Wikipedia (CC BY-SA), Apple Music, Steam and AniList.",
    ),
    h("p", { text: "No login, no tracking cookies. Your streak lives on this device." }),
  );
}

function renderList() {
  const screen = h(
    "section",
    { class: "screen" },
    topbar(),
    h("h1", { tabindex: "-1", text: "Past Digs" }),
    h("p", { class: "muted", text: "Every Dig so far. Old ones don't count toward your streak." }),
    h("a", { class: "btn btn-primary", href: BASE, text: "Play today's Dig" }),
  );
  mount(screen);
}

// ---------- boot ----------

initTracking();
if (boot.mode === "list") renderList();
else {
  const play = state.plays[dig.n];
  if (play?.done) renderResult();
  else if (play && play.picks.length) renderRound(play.picks.length);
  else if (friend) renderLanding(friend);
  else renderHome();
}
