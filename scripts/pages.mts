// Turns the built index.html into every page of the site:
//   /               Today: the home screen and today's Dig, inline (nothing to fetch)
//   /clock/         Clock the internet: the endless lanes
//   /clock/<lane>/  one lane (its own page, so a challenge link opens straight into it)
//   /scroll/        the feed
//   /burrow/        the player's saved stuff and stats
//   /dig/<n>/       each past Dig, with its answers in the HTML for search engines
//   /dig/           the list of every Dig
//   sitemap.xml, robots.txt (when SITE_URL is set)
// Run after `vite build`. The dev server uses renderPage() through vite.config.ts.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Dig, Item, Pool, Round } from "../src/types.ts";
import { LANES } from "../src/lanes.ts";

export type Page = "today" | "archive" | "list" | "clock" | "lane" | "scroll" | "burrow";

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

async function pool(id: string): Promise<Pool | null> {
  try {
    return JSON.parse(await readFile(new URL(`../public/pools/${id}.json`, import.meta.url), "utf8"));
  } catch {
    return null;
  }
}

export type Tick = { i: string; t: string };

/** The strip on the home screen: one random thing from each pool, in a random order. */
export async function loadTicker(): Promise<Tick[]> {
  const any = (p: Pool | null, ok: (i: Item) => boolean = () => true) => {
    const list = (p?.items || []).filter(ok);
    return list.length ? list[Math.floor(Math.random() * list.length)] : null;
  };
  const song = (t: string) => t.replace(/\s*[([].*?[)\]]/g, "");
  const lines: [string, (i: Item) => string, ((i: Item) => boolean)?][] = [
    ["wiki", (i) => `${i.title} · ${fmt(i.value)} reads in a day`],
    ["games", (i) => `${i.title} · ${fmt(i.value)} playing at once`],
    ["music", (i) => `#${i.value} in ${i.group}: ${song(i.title)} · ${i.sub}`, (i) => i.value <= 10],
    ["anime", (i) => `${i.title} · ${fmt(i.value)} fans`],
    ["characters", (i) => `${i.title} · ${fmt(i.value)} fans`],
    ["artists", (i) => `${i.title} · ${fmt(i.value)} fans`],
    ["topics", (i) => `${i.group}: ${i.title}`],
    ["oddities", (i) => `Real article: ${i.title}`, (i) => Boolean(i.real)],
    ["repos", (i) => `${i.title} · ${fmt(i.value)} stars`],
    ["pokemon", (i) => `${i.title} is ${fmt(i.value)} cm tall`],
    ["memes", (i) => `${i.title} · ${fmt(i.value)} views`],
  ];
  const ICON: Record<string, string> = { wiki: "crown", games: "gamepad", music: "vinyl", anime: "onigiri", characters: "star", artists: "mic", topics: "compass", oddities: "cap", repos: "branch", pokemon: "ruler", memes: "shades" };
  const out: Tick[] = [];
  for (const [id, line, ok] of lines) {
    const it = any(await pool(id), ok);
    if (it) out.push({ i: ICON[id], t: line(it) });
  }
  return out.sort(() => Math.random() - 0.5);
}

function topics(d: Dig) {
  const names: string[] = [];
  for (const r of d.rounds) {
    if (r.kind === "hol") names.push(r.a.title, r.b.title);
    else if (r.kind === "what" || r.kind === "guess") names.push(r.title.replace(/[“”]/g, ""));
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
      return `<a href="${esc(r.link)}">${esc(r.title)}</a>: ${r.answer.toLocaleString("en-US")} ${esc(r.unit)}.`;
  }
}

type PageOpts = { page: Page; today: Dig; dig?: Dig; lane?: string; base: string; site?: string; all?: Dig[]; ticker: Tick[] };

function meta(o: PageOpts): { path: string; title: string; description: string; og: string } {
  const { base, today } = o;
  const lane = LANES.find((l) => l.id === o.lane);
  switch (o.page) {
    case "archive":
      return {
        path: `${base}dig/${o.dig!.n}/`,
        title: `Diggsy #${o.dig!.n}, ${nice(o.dig!.date)}: ${topics(o.dig!)}`,
        description: `Dig #${o.dig!.n} from ${nice(o.dig!.date)}. Five rounds about what the internet was into.`,
        og: `Diggsy #${o.dig!.n}`,
      };
    case "list":
      return { path: `${base}dig/`, title: "Past Digs · Diggsy", description: "Every Daily Dig so far.", og: "Past Digs · Diggsy" };
    case "clock":
      return {
        path: `${base}clock/`,
        title: "Clock the internet · Diggsy",
        description: "Endless rounds. Three lives. Beat your best.",
        og: "Clock the internet: endless rounds, three lives",
      };
    case "lane":
      return {
        path: `${base}clock/${lane!.id}/`,
        title: `${lane!.name} · Diggsy`,
        description: `${lane!.tag}. Endless rounds, three lives.`,
        og: `${lane!.name}: can you beat my score?`,
      };
    case "scroll":
      return {
        path: `${base}scroll/`,
        title: "Scroll the weird web · Diggsy",
        description: "An endless feed of the weird web.",
        og: "Scroll the weird web",
      };
    case "burrow":
      return { path: `${base}burrow/`, title: "Your Burrow · Diggsy", description: "Your streak, bests and saved finds.", og: "Diggsy" };
    default:
      return {
        path: base,
        title: "Diggsy",
        description: "The internet, as a game. Games, music, anime, memes and the weirdest corners of Wikipedia.",
        og: "Can you beat my Diggsy score?",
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
    o.site ? `<meta property="og:image" content="${esc(o.site + o.base)}og.png">` : "",
    o.site ? `<meta property="og:url" content="${esc(o.site + m.path)}">` : "",
    o.site ? `<link rel="canonical" href="${esc(o.site + m.path)}">` : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  const boot = { page: o.page, latest: o.today.n, today: o.today, dig: o.page === "archive" ? o.dig : undefined, ticker: o.page === "today" ? o.ticker : [], lane: o.lane };
  let body = `<script type="application/json" id="dig-data">${safeJson(boot)}</script>`;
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
  if (/^scroll\/?$/.test(p)) return { page: "scroll" };
  if (/^burrow\/?$/.test(p)) return { page: "burrow" };
  return { page: "today" };
}

async function main() {
  const base = process.env.BASE_PATH || "/";
  const site = process.env.SITE_URL?.replace(/\/+$/, "");
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  const template = await readFile(`${dist}index.html`, "utf8");
  if (!template.includes("<!--diggsy:body-->")) throw new Error("dist/index.html has no <!--diggsy:body--> placeholder");
  const digs = await loadDigs();
  if (!digs.length) throw new Error("No Digs yet. Run `npm run dig` first.");
  const today = digs[digs.length - 1];
  const ticker = await loadTicker();

  const write = async (dir: string, o: { page: Page; dig?: Dig; lane?: string; all?: Dig[] }) => {
    await mkdir(`${dist}${dir}`, { recursive: true });
    await writeFile(`${dist}${dir}index.html`, renderPage(template, { ...o, today, base, site, ticker }));
  };
  await write("", { page: "today" });
  await write("clock/", { page: "clock" });
  for (const l of LANES) await write(`clock/${l.id}/`, { page: "lane", lane: l.id });
  await write("scroll/", { page: "scroll" });
  await write("burrow/", { page: "burrow" });
  for (const d of digs) await write(`dig/${d.n}/`, { page: "archive", dig: d });
  await write("dig/", { page: "list", all: digs });

  if (site) {
    const urls = [base, `${base}clock/`, ...LANES.map((l) => `${base}clock/${l.id}/`), `${base}scroll/`, `${base}dig/`, ...digs.map((d) => `${base}dig/${d.n}/`)];
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(site + u)}</loc></url>`).join("\n")}\n</urlset>\n`;
    await writeFile(`${dist}sitemap.xml`, sitemap);
    await writeFile(`${dist}robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${site}${base}sitemap.xml\n`);
  }
  console.info(`Wrote Today (Dig #${today.n}), Clock, ${LANES.length} lanes, Scroll, Burrow, ${digs.length} archive pages and the list${site ? ", sitemap and robots.txt" : ""}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
