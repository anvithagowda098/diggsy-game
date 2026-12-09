// Turns the built index.html into every page of the site:
//   /             today's Dig, inline (nothing to fetch)
//   /dig/<n>/     each past Dig, with its answers in the HTML for search engines
//   /dig/         the list of every Dig
//   sitemap.xml, robots.txt (when SITE_URL is set)
// Run after `vite build`. The dev server uses renderPage() through vite.config.ts.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Dig, Round } from "../src/types.ts";

export type Mode = "live" | "archive" | "list";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// JSON inside <script> must not be able to close the tag.
const safeJson = (o: unknown) => JSON.stringify(o).replace(/</g, "\\u003c");
const nice = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export async function loadDigs(): Promise<Dig[]> {
  const dir = new URL("../data/digs/", import.meta.url);
  const files = (await readdir(dir).catch(() => [])).filter((f) => /^\d+\.json$/.test(f));
  const digs = await Promise.all(files.map(async (f) => JSON.parse(await readFile(new URL(f, dir), "utf8")) as Dig));
  return digs.sort((a, b) => a.n - b.n);
}

function topics(d: Dig) {
  const names: string[] = [];
  for (const r of d.rounds) {
    if (r.kind === "hol") names.push(r.a.title, r.b.title);
    else if (r.kind === "what") names.push(r.title);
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
      return `“${esc(r.title)}” is ${r.real ? `a real Wikipedia article. <a href="${esc(r.link || "")}">Read it</a>.` : "fake."}`;
    case "guess":
      return `<a href="${esc(r.link)}">${esc(r.title)}</a>: ${r.answer.toLocaleString("en-US")} ${esc(r.unit)}.`;
  }
}

type PageOpts = { mode: Mode; dig: Dig; latest: number; base: string; site?: string; all?: Dig[] };

export function renderPage(html: string, o: PageOpts): string {
  const { dig, mode, base } = o;
  const path = mode === "live" ? base : mode === "list" ? `${base}dig/` : `${base}dig/${dig.n}/`;
  const title =
    mode === "live"
      ? `Diggsy #${dig.n}: what did the internet dig into yesterday?`
      : mode === "list"
        ? "Past Digs · Diggsy"
        : `Diggsy #${dig.n}, ${nice(dig.date)}: ${topics(dig)}`;
  const description =
    mode === "archive"
      ? `Dig #${dig.n} from ${nice(dig.date)}: what the internet read, played and streamed, plus a real-or-fake Wikipedia oddity. Play it in two minutes.`
      : "A daily two-minute game about what the internet is obsessed with: guess what it read, played and streamed yesterday, spot the fake Wikipedia article, then fall down a rabbit hole. No login.";

  const head = [
    `<meta name="description" content="${esc(description)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Diggsy">`,
    `<meta property="og:title" content="${esc(mode === "live" ? "Can you beat my Diggsy score?" : title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    o.site ? `<meta property="og:image" content="${esc(o.site + base)}og.png">` : "",
    o.site ? `<meta property="og:url" content="${esc(o.site + path)}">` : "",
    o.site ? `<link rel="canonical" href="${esc(o.site + path)}">` : "",
  ]
    .filter(Boolean)
    .join("\n    ");

  let body = `<script type="application/json" id="dig-data">${safeJson({ mode, latest: o.latest, dig })}</script>`;
  if (mode === "archive") {
    body += `
  <section class="answers wrap" aria-labelledby="answers-h">
    <h2 id="answers-h">Dig #${dig.n} answers</h2>
    <details>
      <summary>Show the answers (spoilers)</summary>
      <ol>${dig.rounds.map((r) => `<li>${answerLine(r)}</li>`).join("")}</ol>
      <p>Rabbit hole: <a href="${esc(dig.hole.link)}">${esc(dig.hole.title)}</a>. ${esc(dig.hole.extract.slice(0, 300))}</p>
    </details>
  </section>`;
  }
  if (mode === "list" && o.all) {
    body += `
  <section class="answers wrap" aria-label="All Digs">
    <ol class="dig-list" reversed>${[...o.all]
      .reverse()
      .map((d) => `<li><a href="${base}dig/${d.n}/"><strong>Dig #${d.n}</strong> · ${esc(nice(d.date))}</a><br><span>${esc(topics(d))}</span></li>`)
      .join("")}</ol>
  </section>`;
  }

  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace("<!--diggsy:head-->", head)
    .replace("<!--diggsy:body-->", body);
}

async function main() {
  const base = process.env.BASE_PATH || "/";
  const site = process.env.SITE_URL?.replace(/\/+$/, "");
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  const template = await readFile(`${dist}index.html`, "utf8");
  if (!template.includes("<!--diggsy:body-->")) throw new Error("dist/index.html has no <!--diggsy:body--> placeholder");
  const digs = await loadDigs();
  if (!digs.length) throw new Error("No Digs yet. Run `npm run dig` first.");
  const latest = digs[digs.length - 1];

  await writeFile(`${dist}index.html`, renderPage(template, { mode: "live", dig: latest, latest: latest.n, base, site }));
  for (const d of digs) {
    await mkdir(`${dist}dig/${d.n}`, { recursive: true });
    await writeFile(`${dist}dig/${d.n}/index.html`, renderPage(template, { mode: "archive", dig: d, latest: latest.n, base, site }));
  }
  await writeFile(`${dist}dig/index.html`, renderPage(template, { mode: "list", dig: latest, latest: latest.n, base, site, all: digs }));

  if (site) {
    const urls = [base, `${base}dig/`, ...digs.map((d) => `${base}dig/${d.n}/`)];
    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${esc(site + u)}</loc></url>`).join("\n")}\n</urlset>\n`;
    await writeFile(`${dist}sitemap.xml`, sitemap);
    await writeFile(`${dist}robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${site}${base}sitemap.xml\n`);
  }
  console.info(`Wrote today's page (Dig #${latest.n}), ${digs.length} archive pages and the list${site ? ", sitemap and robots.txt" : ""}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
