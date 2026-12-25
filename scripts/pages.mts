// Turns the built index.html into every page of the site:
//   /               Scroll, the home page: the endless feed
//   /daily/         the Daily Dig, inline (nothing to fetch)
//   /clock/         the endless lanes
//   /clock/<lane>/  one lane (its own page, so a challenge link opens straight into it)
//   /train/          typed practice for the daily trivia games (and /train/obvious/, /train/countries/)
//   /scroll/        the feed again (old links)
//   /burrow/        the player's saved stuff and stats
//   /dig/<n>/       each past Dig, with its answers in the HTML for search engines
//   /dig/           the list of every Dig
//   sitemap.xml, robots.txt (when SITE_URL is set)
// Run after `vite build`. The dev server uses renderPage() through vite.config.ts.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Dig, Feed, Round } from "../src/types.ts";
import { LANES } from "../src/lanes.ts";

export type Page = "today" | "archive" | "list" | "clock" | "lane" | "scroll" | "burrow" | "train";

const TRAIN: Record<string, { path: string; title: string; description: string; og: string }> = {
  rare: {
    path: "train/",
    title: "Practice for Krillion and other rare-answer trivia games · Diggsy",
    description: "Type a right answer nobody else would say, see how rare it is, then get five rarer ones to remember. Free practice for daily trivia games, no login.",
    og: "Get scarily good at daily trivia games",
  },
  obvious: {
    path: "train/obvious/",
    title: "Practice saying the obvious answer · Diggsy",
    description: "Type the answer everyone would give. Practice for trivia games where the most common answer wins, like Noillirk. Free, no login.",
    og: "Say what everyone would say",
  },
  countries: {
    path: "train/countries/",
    title: "Practice naming rare countries · Diggsy",
    description: "Name the countries people forget, and learn five more each time. Practice for geography games like Farflung. Free, no login.",
    og: "Name the countries people forget",
  },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// JSON inside <script> must not be able to close the tag.
const safeJson = (o: unknown) => JSON.stringify(o).replace(/</g, "\\u003c");
const nice = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
const fmt = (n: number) => (n >= 10000 ? compact.format(n) : n.toLocaleString("en-US"));

export async function loadDigs(): Promise<Dig[]> {
  const dir = new URL("../data/digs/", import.meta.url);
  const files = (await readdir(dir).catch(() => [])).filter((f) => /^\d+\.json$/.test(f));
  const digs = await Promise.all(files.map(async (f) => JSON.parse(await readFile(new URL(f, dir), "utf8")) as Dig));
  return digs.sort((a, b) => a.n - b.n);
}

async function feed(id: string): Promise<Feed | null> {
  try {
    return JSON.parse(await readFile(new URL(`../public/feed/${id}.json`, import.meta.url), "utf8"));
  } catch {
    return null;
  }
}

/** Digs that are out, and the ones built early that wait for their 8 pm IST. Older Digs have no drop time: they're out. */
export function splitDigs(digs: Dig[], now = Date.now()): { out: Dig[]; next: Dig[] } {
  const waiting = (d: Dig) => Boolean(d.drop && Date.parse(d.drop) > now);
  return { out: digs.filter((d) => !waiting(d)), next: digs.filter(waiting) };
}

export type Tick = { i: string; t: string };

/** The strip on the Daily page: a few random things from today's feed. */
export async function loadTicker(): Promise<Tick[]> {
  const out: Tick[] = [];
  const short = (s: string) => (s.length > 80 ? `${s.slice(0, 78).replace(/\s+\S*$/, "")}…` : s);
  const from: [string, string, (t: string) => string][] = [
    ["trends", "bolt", (t) => `Trending: ${t}`],
    ["facts", "sparkle", (t) => t],
    ["myths", "cap", (t) => `Myth-busted: ${t}`],
    ["today", "clock", (t) => t],
    ["words", "book", (t) => `Word: ${t}`],
    ["reads", "book", (t) => t],
  ];
  for (const [id, icon, line] of from) {
    const posts = ((await feed(id))?.posts || []).filter((p) => id !== "words" || p.k === "Word origins");
    for (let k = 0; k < 2 && posts.length; k++) {
      const p = posts[Math.floor(Math.random() * posts.length)];
      out.push({ i: icon, t: short(line(p.title)) });
    }
  }
  return out.sort(() => Math.random() - 0.5);
}

function topics(d: Dig) {
  const names: string[] = [];
  for (const r of d.rounds) {
    if (r.kind === "hol") names.push(r.a.title, r.b.title);
    else if (r.kind === "what" || r.kind === "guess") names.push(r.title.replace(/[“”]/g, ""));
    else if (r.kind === "quiz") {
      // “6-7” from "What does “6-7” mean?", else the clue, else the answer (a face, a flag).
      const named = r.q.about || r.q.prompt.match(/“([^”]+)”/)?.[1];
      names.push((named || (r.q.clue && r.q.clue.length < 40 ? r.q.clue : r.q.clues?.[0] || r.q.opts[r.q.answer].t)).replace(/[.!?]$/, ""));
    }
  }
  return names.slice(0, 5).join(", ");
}

function answerLine(r: Round) {
  switch (r.kind) {
    case "hol": {
      const [w, l] = r.a.value >= r.b.value ? [r.a, r.b] : [r.b, r.a];
      return `<a href="${esc(w.link)}">${esc(w.title)}</a> (${w.value.toLocaleString("en-US")} ${esc(r.unit)}) beat <a href="${esc(l.link)}">${esc(l.title)}</a> (${l.value.toLocaleString("en-US")}).`;
    }
    case "what":
      return `<a href="${esc(r.link)}">${esc(r.title)}</a>: ${esc(r.options[r.answer])}. ${esc(r.extract)}`;
    case "realfake":
      return `“${esc(r.title)}” is ${r.real ? `a real Wikipedia article. <a href="${esc(r.link || "")}">Read it</a>.` : "made up."}`;
    case "guess":
      return `<a href="${esc(r.link)}">${esc(r.title)}</a>: ${r.year ? r.answer : `${r.answer.toLocaleString("en-US")} ${esc(r.unit)}`}.`;
    case "quiz": {
      const q = r.q;
      const ask = q.clues?.length ? `${q.prompt} ${q.clues.join(", ")}` : q.clue ? `${q.prompt} “${q.clue}”` : q.prompt;
      return `${esc(ask)} <strong>${esc(q.opts[q.answer].t)}</strong>. ${esc(q.why)} <a href="${esc(q.link)}">Dig deeper</a>.`;
    }
  }
}

type PageOpts = { page: Page; today: Dig; next?: Dig[]; dig?: Dig; lane?: string; base: string; site?: string; all?: Dig[]; ticker: Tick[] };

/** A path on this copy ("/diggsy-game/daily/") as the same page at the home address. */
const home = (o: { site?: string; base: string }, path: string) => `${o.site}/${path.startsWith(o.base) ? path.slice(o.base.length) : path.replace(/^\//, "")}`;

function meta(o: PageOpts): { path: string; title: string; description: string; og: string } {
  const { base, today } = o;
  const lane = LANES.find((l) => l.id === o.lane);
  switch (o.page) {
    case "archive":
      return {
        path: `${base}dig/${o.dig!.n}/`,
        title: `Diggsy #${o.dig!.n}, ${nice(o.dig!.date)}: ${topics(o.dig!)}`,
        description: `Dig #${o.dig!.n} from ${nice(o.dig!.date)}. Five questions, one shot, same for everyone.`,
        og: `Diggsy #${o.dig!.n}`,
      };
    case "list":
      return { path: `${base}dig/`, title: "Past Digs · Diggsy", description: "Every Daily Dig so far.", og: "Past Digs · Diggsy" };
    case "clock":
      return {
        path: `${base}clock/`,
        title: "Endless · Diggsy",
        description: "Endless questions on weird life, brain bugs, online lore, words, history and maps. Three lives. Beat your best.",
        og: "Endless questions, three lives",
      };
    case "lane":
      return {
        path: `${base}clock/${lane!.id}/`,
        title: `${lane!.name} · Diggsy`,
        description: `${lane!.tag}. Endless questions, three lives.`,
        og: `${lane!.name}: can you beat my score?`,
      };
    case "today":
      return {
        path: `${base}daily/`,
        title: `Daily Dig #${today.n} · Diggsy`,
        description: "Five questions a day: half internet culture, half the strange world outside it. Same for everyone.",
        og: "Can you beat my Diggsy score?",
      };
    case "train": {
      const t = TRAIN[o.lane || "rare"];
      return { ...t, path: `${base}${t.path}` };
    }
    case "burrow":
      return { path: `${base}burrow/`, title: "Your Burrow · Diggsy", description: "Your streak, bests and saved finds.", og: "Diggsy" };
    default:
      return {
        path: base,
        title: "Diggsy · You were going to scroll anyway",
        description: "Brain rot, reversed. An endless feed of space, science, history, maps, words, art and what the internet is talking about, with a pop quiz every few swipes.",
        og: "You were going to scroll anyway. Brain rot, reversed.",
      };
  }
}

export function renderPage(html: string, o: PageOpts): string {
  const m = meta(o);
  const head = [
    `<meta name="description" content="${esc(m.description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Diggsy">`,
    `<meta property="og:title" content="${esc(m.og)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    // SITE_URL is the home site's root; this copy's own folder (/diggsy-game/ on GitHub Pages) is dropped.
    o.site ? `<meta property="og:image" content="${esc(home(o, o.base))}og.png">` : "",
    // Size and words for the preview, so WhatsApp and X draw it right away.
    o.site ? `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` : "",
    o.site ? `<meta property="og:image:alt" content="Diggsy: You were going to scroll anyway. Brain rot, reversed.">` : "",
    o.site ? `<meta property="og:url" content="${esc(home(o, m.path))}">` : "",
    o.site ? `<link rel="canonical" href="${esc(home(o, m.path))}">` : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  const boot = { page: o.page, latest: o.today.n, today: o.today, next: o.next, dig: o.page === "archive" ? o.dig : undefined, ticker: o.page === "today" ? o.ticker : [], lane: o.lane };
  let body = `<script type="application/json" id="dig-data">${safeJson(boot)}</script>`;
  // What Diggsy is, in plain words, for anything that reads the page without running it: search
  // engines, link previews, research tools. The app hides it (html.js) and draws itself instead.
  body += `
  <section class="about-static" aria-label="About Diggsy">
    <h1>Diggsy: a doomscroll that teaches you things</h1>
    <p>You were going to scroll anyway. Brain rot, reversed. Diggsy is a free, endless, full-screen feed of random knowledge: space, physics, weird animals, word origins, history rabbit holes, maps, museum art, explainer videos and what the internet is talking about this week. Every card explains itself in a few sentences and links out to read more.</p>
    <p>Games are built in:</p>
    <ul>
      <li><a href="${o.base}">Scroll</a>: the endless feed, with a pop quiz every few cards.</li>
      <li><a href="${o.base}daily/">Daily Dig</a>: five questions, half about internet culture (memes, trends, fandoms, slang) and half about the strange world outside it (rituals, niche art, odd hobbies, lost history). The same for everyone, new every evening.</li>
      <li><a href="${o.base}clock/">Endless</a>: trivia lanes with three lives: this week online, flags and capitals, word origins, brain bugs, history and more.</li>
      <li><a href="${o.base}train/">Train</a>: typed practice for daily trivia games where rare answers win. Type an answer, see how rare it is, get five rarer ones to remember. Diggsy isn't connected to Krillion, Noillirk or Farflung.</li>
    </ul>
    <p>No login, no ads, no cookies. Today's Daily Dig #${o.today.n}: ${esc(topics(o.today))}. <a href="${o.base}dig/">Past Digs and their answers</a>.</p>
  </section>`;
  if (o.page === "archive" && o.dig) {
    const d = o.dig;
    body += `
  <section class="answers" aria-labelledby="answers-h">
    <h2 id="answers-h">Dig #${d.n} answers</h2>
    <details>
      <summary>Show the answers (spoilers)</summary>
      <ol>${d.rounds.map((r) => `<li>${answerLine(r)}</li>`).join("")}</ol>
      <p>Rabbit hole: <a href="${esc(d.hole.link)}">${esc(d.hole.title)}</a>. ${esc(d.hole.extract.slice(0, 300))}</p>
    </details>
  </section>`;
  }
  if (o.page === "list" && o.all) {
    body += `
  <section class="answers" aria-label="All Digs">
    <ol class="dig-list" reversed>${[...o.all]
      .reverse()
      .map((d) => `<li><a href="${o.base}dig/${d.n}/"><strong>Dig #${d.n}</strong> · ${esc(nice(d.date))}</a><br><span>${esc(topics(d))}</span></li>`)
      .join("")}</ol>
  </section>`;
  }

  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(m.title)}</title>`)
    .replace("<!--diggsy:head-->", head)
    .replace("<!--diggsy:body-->", body);
}

/** Which page a path is, for the dev server. Mirrors parseRoute in src/app.ts. */
export function routeOf(path: string, base: string, digs: Dig[]): { page: Page; dig?: Dig; lane?: string } {
  const p = (path.startsWith(base) ? path.slice(base.length) : path.replace(/^\//, "")).replace(/index\.html$/, "");
  const d = p.match(/^dig\/(\d+)\/?$/);
  const past = d && digs.find((x) => x.n === Number(d[1]));
  if (past) return { page: "archive", dig: past };
  if (/^dig\/?$/.test(p)) return { page: "list" };
  if (/^clock\/?$/.test(p)) return { page: "clock" };
  const l = p.match(/^clock\/([a-z]+)\/?$/);
  if (l && LANES.some((x) => x.id === l[1])) return { page: "lane", lane: l[1] };
  if (/^daily\/?$/.test(p)) return { page: "today" };
  if (/^burrow\/?$/.test(p)) return { page: "burrow" };
  const t = p.match(/^train(?:\/(obvious|countries))?\/?$/);
  if (t) return { page: "train", lane: t[1] || "rare" };
  return { page: "scroll" };
}

async function main() {
  const base = process.env.BASE_PATH || "/";
  // Cloudflare Pages sets CF_PAGES during its builds: the site lives at diggsy.pages.dev.
  const site = (process.env.SITE_URL || (process.env.CF_PAGES ? "https://diggsy.pages.dev" : "")).replace(/\/+$/, "") || undefined;
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  const template = await readFile(`${dist}index.html`, "utf8");
  if (!template.includes("<!--diggsy:body-->")) throw new Error("dist/index.html has no <!--diggsy:body--> placeholder");
  const { out: digs, next } = splitDigs(await loadDigs());
  if (!digs.length) throw new Error("No Digs yet. Run `npm run dig` first.");
  const today = digs[digs.length - 1];
  const ticker = await loadTicker();

  const write = async (dir: string, o: { page: Page; dig?: Dig; lane?: string; all?: Dig[] }) => {
    await mkdir(`${dist}${dir}`, { recursive: true });
    await writeFile(`${dist}${dir}index.html`, renderPage(template, { ...o, today, next, base, site, ticker }));
  };
  await write("", { page: "scroll" });
  await write("daily/", { page: "today" });
  await write("clock/", { page: "clock" });
  for (const l of LANES) await write(`clock/${l.id}/`, { page: "lane", lane: l.id });
  for (const [id, t] of Object.entries(TRAIN)) await write(t.path, { page: "train", lane: id });
  await write("scroll/", { page: "scroll" });
  await write("burrow/", { page: "burrow" });
  for (const d of digs) await write(`dig/${d.n}/`, { page: "archive", dig: d });
  await write("dig/", { page: "list", all: digs });

  if (site) {
    const urls = [base, `${base}daily/`, `${base}clock/`, ...LANES.map((l) => `${base}clock/${l.id}/`), ...Object.values(TRAIN).map((t) => `${base}${t.path}`), `${base}scroll/`, `${base}dig/`, ...digs.map((d) => `${base}dig/${d.n}/`)];
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(home({ site, base }, u))}</loc></url>`).join("\n")}\n</urlset>\n`;
    await writeFile(`${dist}sitemap.xml`, sitemap);
    await writeFile(`${dist}robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${home({ site, base }, base)}sitemap.xml\n`);
  }
  console.info(`Wrote Scroll, Daily (Dig #${today.n}), Endless, ${LANES.length} lanes, Train, Burrow, ${digs.length} archive pages and the list, ${next.length} Dig${next.length === 1 ? "" : "s"} waiting${site ? ", sitemap and robots.txt" : ""}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
