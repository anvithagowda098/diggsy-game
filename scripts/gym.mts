// Builds the answer lists for the typed practice rounds: public/gym/<id>.json.
// Names, other spellings, pictures and one-liners come from Wikipedia. How well known a thing
// is = how many people a day open its English Wikipedia article (the median of the last 60
// days, so one day in the news changes nothing) blended with how many languages have an article
// on it (which doesn't move with the seasons: persimmons beat apples every December).
//   npm run gym              every list
//   npm run gym -- pasta,dog only those
// It isn't part of the daily job: what's famous moves slowly. Run it now and then.

import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { okay } from "../src/filters.ts";
import { UA, chunks, sleep, within } from "./lib.mts";
import { LISTS, type Source } from "./gym-lists.mts";
import { COUNTRY_TITLES, buildCountries } from "./gym-countries.mts";
import { squash, typos } from "../src/match.ts";
import type { GymFile, GymItem, GymList } from "../src/types.ts";

const OUT = new URL("../public/gym/", import.meta.url);
const MOST = 400; // answers we could teach: a line, a picture, other names
const MORE = 900; // and rarer ones we only recognise, so a good answer is never turned away
const CACHE = process.env.GYM_CACHE; // a folder: ask Wikipedia only once while working on the lists

async function fetchJson(url: string, init: RequestInit = {}, ms = 65_000): Promise<any> {
  const file = CACHE && `${CACHE}/${createHash("sha1").update(`${url} ${init.body || ""}`).digest("hex")}.json`;
  if (!file) return askFor(url, init, ms);
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    const j = await askFor(url, init, ms);
    if (!j.error) await writeFile(file, JSON.stringify(j));
    return j;
  }
}

async function askFor(url: string, init: RequestInit, ms: number): Promise<any> {
  for (let i = 1; ; i++) {
    try {
      return await within(ms, async (signal) => {
        const res = await fetch(url, { ...init, headers: { "User-Agent": UA, Accept: "application/json", ...(init.headers || {}) }, signal });
        if (!res.ok) throw new Error(`${res.status} ${url.slice(0, 120)}`);
        return res.json();
      });
    } catch (e) {
      if (i >= 6) throw e;
      await sleep(2000 * i);
    }
  }
}

async function wikidata(where: string, min: number): Promise<string[]> {
  const q = `SELECT DISTINCT ?art WHERE { ${where} ?item wikibase:sitelinks ?sl. FILTER(?sl >= ${min}) ?a schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?art. }`;
  const j = await fetchJson("https://query.wikidata.org/sparql?format=json", { method: "POST", body: new URLSearchParams({ query: q }), headers: { Accept: "application/sparql-results+json" } });
  return j.results.bindings.map((b: any) => String(b.art.value));
}

/** Wikipedia's Action API, following `continue` and joining each page's parts. */
async function wiki(params: Record<string, string>, each: (page: any) => void) {
  let cont: Record<string, string> = {};
  const alias = new Map<string, string>();
  for (let calls = 0; calls < 60; calls++) {
    const body = new URLSearchParams({ action: "query", format: "json", formatversion: "2", maxlag: "5", ...params, ...cont });
    const j = await fetchJson("https://en.wikipedia.org/w/api.php", { method: "POST", body });
    if (j.error) {
      await sleep(3000);
      continue;
    }
    for (const r of j.query?.redirects || []) alias.set(r.from, r.to);
    for (const p of j.query?.pages || j.query?.categorymembers || []) each(p);
    if (!j.continue) break;
    cont = j.continue;
  }
  return alias;
}

type Page = { title: string; id?: string; days: Map<string, number>; langs?: number; also: Set<string>; text: string; img?: string; off?: boolean };

/** Everything about these titles: views, other names, one line, a picture. */
async function pages(titles: string[], own = false): Promise<Map<string, Page>> {
  const out = new Map<string, Page>();
  const at = (t: string) => out.get(t) || (out.set(t, { title: t, days: new Map(), also: new Set(), text: "" }), out.get(t)!);
  for (const group of chunks(titles, 50)) {
    await wiki({ prop: "pageviews|redirects|pageimages|pageprops", titles: group.join("|"), ...(own ? {} : { redirects: "1" }), pvipdays: "60", rdlimit: "500", rdnamespace: "0", rdprop: "title", piprop: "thumbnail", pithumbsize: "250", pilimit: "50", ppprop: "disambiguation|wikibase_item" }, (p) => {
      if (p.missing || p.ns) return;
      const o = at(p.title);
      for (const [d, v] of Object.entries(p.pageviews || {})) if (v != null) o.days.set(d, Number(v));
      for (const r of p.redirects || []) o.also.add(r.title);
      if (p.thumbnail?.source) o.img = p.thumbnail.source;
      if (p.pageprops?.disambiguation != null) o.off = true;
      if (p.pageprops?.wikibase_item) o.id = p.pageprops.wikibase_item;
    }).then((moved) => moved.forEach((to, from) => out.get(to)?.also.add(from)));
  }
  return out;
}

async function lines(list: Page[]) {
  const by = new Map(list.map((p) => [p.title, p]));
  for (const group of chunks([...by.keys()], 20))
    await wiki({ prop: "extracts", titles: group.join("|"), exintro: "1", explaintext: "1", exsentences: "3", exlimit: "20", redirects: "1" }, (p) => {
      const o = by.get(p.title);
      if (o && p.extract) o.text = p.extract;
    });
}

/** How many Wikipedias cover each one. */
async function languages(list: Page[]) {
  const by = new Map(list.filter((p) => p.id).map((p) => [p.id!, p]));
  for (const group of chunks([...by.keys()], 300)) {
    const q = `SELECT ?c ?v WHERE { VALUES ?c { ${group.map((x) => `wd:${x}`).join(" ")} } ?c wikibase:sitelinks ?v. }`;
    const j = await fetchJson("https://query.wikidata.org/sparql?format=json", { method: "POST", body: new URLSearchParams({ query: q }), headers: { Accept: "application/sparql-results+json" } });
    for (const r of j.results.bindings) by.get(r.c.value.split("/").pop())!.langs = Number(r.v.value);
  }
}

/** Languages times the root of its views: a page few languages have is niche, however busy its English one is today. */
const fame = (p: Page) => Math.sqrt(Math.max(1, median(p.days)) * Math.max(1, p.langs || 1) ** 2);

const median = (days: Map<string, number>) => {
  const a = [...days.values()].sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : 0;
};

const plain = (title: string) => title.replace(/\s*\([^)]*\)\s*$/, "");

/** "Paccheri (Italian: [...]) is a type of pasta shaped like a large tube, from Campania." to "A type of pasta shaped like a large tube". */
export function oneLine(text: string, name: string, max = 110): string {
  let all = text.replace(/\s+/g, " ").trim();
  for (let i = 0; i < 4; i++) all = all.replace(/\s*[([][^()[\]]*[)\]]/g, "");
  all = all.replace(/\s+([,.;:])/g, "$1").replace(/,{2,}/g, ",");
  // Sentences: a full stop followed by a new one.
  const said = all.split(/(?<=[a-z0-9%"”)]{2}[.!?]|\s\d[.!?])\s+(?=[A-Z"“])/);
  const first = whatItIs(said[0], max);
  if (first.length >= 34 && !/atomic number|species of |^An? (type|kind|form|variety|breed|genus|constellation|game|video game|film|song)( of)? [\w-]+$/i.test(first)) return first;
  // "A type of pasta" says nothing: the next sentence may have the good bit.
  for (const s of said.slice(1)) {
    const t = clip(s.replace(/[.;]\s*$/, ""), max);
    // It has to stand on its own: "The former has a longer blade" doesn't.
    if (t.length >= 30 && (/^(It|Its|Named|Originally|Known)\b/.test(t) || t.startsWith(name.split(" ")[0]))) return t;
  }
  return first;
}

/** Cut at the end of a clause, never mid-thought. Empty if there's no good place. */
function clip(s: string, max: number): string {
  while (s.length > max) {
    const cut = Math.max(...[", ", "; ", " – ", " — ", " which ", " that ", " and ", " where ", " with ", " in ", " from "].map((x) => s.slice(0, max).lastIndexOf(x)));
    if (cut < 25) return "";
    s = s.slice(0, cut);
  }
  s = s.replace(/[,;:\s]+$/, "").replace(/\s+(and|or|of|the|a|an|in|with|from|to|by|for|is|are|was|were|it|its|written|directed|made|used|released|known|headquartered|based|manufactured|founded|developed|located|found|as|on|at|which|that)$/i, "");
  return s.length < 12 ? "" : s[0].toUpperCase() + s.slice(1);
}

function whatItIs(s: string, max: number): string {
  const m = s.match(/\b(?:is|are|was|were|refers to)\s+((?:one of|the|an?|any)\s.+)$/i);
  if (!m || (m.index || 0) > 150) return "";
  return clip(m[1].replace(/[.;]\s*$/, ""), max);
}

// Real answers, but nobody needs them as a tip.
const HUSH = /dog meat|whale meat|shark ?fin|turtle meat|bird's nest|far-right|alt-right|neo-Nazi|white suprem|porn|sex work|extremis/i;

/** Other names worth accepting: short, plain ones that aren't already covered by the main name. */
function otherNames(p: Page, name: string, strip: string[]): string[] {
  const main = squash(name, strip);
  const seen = new Set([main]);
  const out: string[] = [];
  for (const raw of [...p.also].sort((a, b) => a.length - b.length)) {
    const a = plain(raw).trim();
    const k = squash(a, strip);
    if (a.length > 32 || k.length < 2 || seen.has(k) || !/^[\p{Script=Latin}\d .,'’&!?:+#*/-]+$/u.test(a) || /^(History|List|Culture|Geography|Economy|Types?|Uses?|Demographics|Politics|ISO|\.)\b/i.test(a)) continue;
    seen.add(k);
    if (k.length > 4 && typos(k, main, 2) <= (k.length < 9 ? 1 : 2)) continue; // a misspelling: the game forgives those by itself
    out.push(a);
    if (out.length >= 24) break;
  }
  return out;
}

export function toItem(p: Page, strip: string[], name = plain(p.title), safe = false): GymItem {
  const line = oneLine(p.text, name);
  const item: GymItem = { n: name, v: median(p.days), w: Math.round(fame(p)) };
  if (p.title !== name) item.t = p.title;
  const also = otherNames(p, name, strip);
  if (also.length) item.a = also;
  if (line) item.d = line;
  if (p.img) item.i = p.img.replace(/^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\//, "").replace(/\?.*$/, "");
  if (!line || (!safe && (!okay(`${name} ${line}`) || HUSH.test(p.text)))) item.x = 1; // a fair answer, but never one we teach
  return item;
}

/** All of them: most have no Wikipedia article of their own. */
async function species(): Promise<string[]> {
  const j = await fetchJson("https://pokeapi.co/api/v2/pokemon-species?limit=2000");
  return j.results.map((x: any) => String(x.name).replace(/-[fm]$/, "").split("-").map((w: string) => w[0].toUpperCase() + w.slice(1)).join(" "));
}

const NOT_A_THING = /^(Lists? of|MediaWiki:|Index of|Outline of|Glossary of)/;

async function build(l: Source): Promise<GymFile> {
  // "Nelumbo nucifera=Lotus root": the article, and the name people know it by.
  const shown = new Map((l.titles || "").split("|").filter(Boolean).map((x): [string, string] => [x.split("=")[0], x.split("=")[1] || plain(x)]));
  const titles = new Set<string>(shown.keys());
  if (l.wd) for (const t of await wikidata(l.wd, l.min || 1)) titles.add(t);
  for (const c of l.cats || []) await wiki({ list: "categorymembers", cmtitle: `Category:${c}`, cmnamespace: "0", cmlimit: "500" }, (p) => titles.add(p.title));
  const want = [...titles].filter((t) => !l.not?.test(t) && !NOT_A_THING.test(t));
  const got = [...(await pages(want, l.own)).values()].filter((p) => !p.off && !l.not?.test(p.title) && !NOT_A_THING.test(p.title) && median(p.days) > 0);
  await languages(got);
  let kept = got.filter((p) => !l.only || l.only.test(p.title)).sort((a, b) => fame(b) - fame(a)).slice(0, MOST + MORE);
  await lines(l.text || l.must ? kept : kept.slice(0, MOST));
  kept = kept.filter((p) => !l.text?.test(p.text) && (!l.must || l.must.test(p.text)));
  // Two articles with one name (a play and its film): the better-known one keeps it.
  const seen = new Set<string>();
  const known = (p: Page) => shown.get(p.title) || [...p.also].map((a) => shown.get(a)).find(Boolean);
  const items = kept.map((p) => {
    p.also.add(p.title); // its article's name still counts when we show a plainer one
    return toItem(p, l.strip || [], (known(p) || plain(p.title)).replace(l.trim || /^$/, ""), l.safe);
  }).filter((x) => {
    const k = squash(x.n, l.strip);
    return k && !seen.has(k) && seen.add(k);
  });
  // The famous ones have the most nicknames worth knowing.
  for (const x of items.slice(60)) if (x.a) x.a = x.a.slice(0, 10);
  for (const x of items.slice(MOST)) {
    delete x.d;
    delete x.i;
    x.x = 1;
    if (x.a && !(x.a = x.a.slice(0, 3)).length) delete x.a;
  }
  if (l.id === "pokemon")
    for (const n of await species()) {
      const k = squash(n, l.strip);
      if (!seen.has(k)) seen.add(k), items.push({ n, v: 0, w: 1, x: 1 });
    }
  return { id: l.id, items: bump(items, (l.first || "").split("|").filter(Boolean), l.id) };
}

/** The answers people blurt out go first, a little better known than whatever Wikipedia had on top. */
function bump(items: GymItem[], first: string[], id: string): GymItem[] {
  const top = first.flatMap((n) => items.find((x) => x.n === n) || items.find((x) => squash(x.n) === squash(n)) || (console.warn(`  ${id}: no "${n}" to put first`), []));
  const rest = items.filter((x) => !top.includes(x));
  const high = Math.max(...items.map((x) => x.w));
  top.forEach((x, i) => {
    x.w = Math.round(high * (1 + 0.04 * (top.length - i)));
    if (x.d) delete x.x; // picked by hand, so fine to show: the word filter trips on "god of the dead"
  });
  return [...top, ...rest];
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const only = (process.argv[2] || "").split(",").filter(Boolean);
  const todo = LISTS.filter((l) => !only.length || only.includes(l.id));
  const failed: string[] = [];
  const run = async () => {
    while (todo.length) {
      const l = todo.shift()!;
      const t = Date.now();
      try {
        const f = await build(l);
        if (f.items.length < 20) throw new Error(`only ${f.items.length} answers`);
        await writeFile(new URL(`${l.id}.json`, OUT), JSON.stringify(f));
        console.info(`${l.id}: ${f.items.length} in ${Math.round((Date.now() - t) / 1000)}s · ${f.items.slice(0, 8).map((x) => x.n).join(", ")}`);
      } catch (e) {
        failed.push(l.id);
        console.warn(`${l.id}: kept the old list (${(e as Error).message})`);
      }
    }
  };
  await Promise.all([run(), run(), run(), run()]);
  if (!only.length || only.includes("countries")) {
    const got = await pages(COUNTRY_TITLES);
    await Promise.all([lines([...got.values()]), languages([...got.values()])]);
    const f = buildCountries(got, toItem);
    await writeFile(new URL("countries.json", OUT), JSON.stringify(f));
    console.info(`countries: ${f.items.length}, ${f.asks!.length} prompts`);
  }
  const have = new Set(await readdir(OUT));
  const index = LISTS.filter((l) => have.has(`${l.id}.json`)).map(({ id, prompt, icon, color, strip, obv, easy }): GymList => ({ id, prompt, icon, color, strip, obv, easy }));
  await writeFile(new URL("index.json", OUT), JSON.stringify(index));
  if (failed.length) throw new Error(`Not refreshed: ${failed.join(", ")}`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
