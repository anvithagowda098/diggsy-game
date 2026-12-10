// Questions for the Daily Dig, the endless lanes and Scroll's pop quizzes.
// Writes public/qs/<genre>.json. Every answer key is computed here from data:
//   bigger  Wikidata quantities (rivers, mountains, countries, islands, moons) and exact arithmetic
//   first   Wikidata dates (games, programming languages, websites, discoveries)
//   link    three pages from one Wikipedia category
//   origin  Wikipedia's lists of English words by source language
//   phobia  Wikipedia's list of phobias
//   spot    a "Did you know" fact next to a copy with one number changed
//   myth    a misconception from Wikipedia's lists, reworded by an LLM and checked
//           by a second one (only when GROQ_API_KEY is set; dropped if anything fails)
// Wikidata answers change slowly, so they are cached in data/wikidata.json for a week.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import type { Estimate, Genre, Quiz, QuizSet } from "../src/types.ts";
import { GENRES } from "../src/types.ts";
import { NOT_LATIN, UA, addDays, cap, within, decode, firstSentences, get, okay, pick, shuffle, sleep, text, wikiLink, type Rand } from "./lib.mts";
import { WORD_LISTS, type FeedData } from "./feed.mts";
import { buildTrending } from "./trends.mts";
import { LOCAL, SPORTY, calm } from "../src/filters.ts";

const QS = new URL("../public/qs/", import.meta.url);
const CACHE = new URL("../data/wikidata.json", import.meta.url);

const nf = (n: number, d = 0) => n.toLocaleString("en-US", { maximumFractionDigits: d });
const yearText = (y: number) => (y < 0 ? `${nf(-y)} BC` : String(y));

// ---------- Wikidata ----------

type Row = { id: string; label: string; v: number; sl: number; desc?: string; s?: string; img?: string };
type Table = { name: string; rows: Row[] };

// English labels without the label service, which drops some under load.
const EN = '?item rdfs:label ?itemLabel. FILTER(LANG(?itemLabel) = "en")';

/** [name, SPARQL]. Each returns ?item ?itemLabel ?v (a number or a date) ?sl (sitelinks: how well known). */
const TABLES: [string, string][] = [
  // Rivers: filter to well-known ones first, or the query nears the service's 60-second limit.
  ["rivers", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q4022; wikibase:sitelinks ?sl. FILTER(?sl > 55) ?item p:P2043/psn:P2043/wikibase:quantityAmount ?v. ${EN} }`],
  ["mountains", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q8502; p:P2044/psn:P2044/wikibase:quantityAmount ?v; wikibase:sitelinks ?sl. FILTER(?sl > 45) ${EN} }`],
  ["area", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q6256; p:P2046/psn:P2046/wikibase:quantityAmount ?v; wikibase:sitelinks ?sl. ${EN} }`],
  ["people", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q6256; wdt:P1082 ?v; wikibase:sitelinks ?sl. ${EN} }`],
  ["islands", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q23442; p:P2046/psn:P2046/wikibase:quantityAmount ?v; wikibase:sitelinks ?sl. FILTER(?sl > 55) ${EN} }`],
  [
    "bodies",
    `SELECT ?item ?itemLabel ?v ?sl WHERE { VALUES ?parent { wd:Q525 wd:Q2 wd:Q111 wd:Q319 wd:Q193 wd:Q324 wd:Q332 wd:Q339 } ?item wdt:P397 ?parent; p:P2120/psn:P2120/wikibase:quantityAmount ?v; wikibase:sitelinks ?sl. FILTER(?sl > 30) ${EN} }`,
  ],
  ["videogames", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q7889; wdt:P577 ?v; wikibase:sitelinks ?sl. FILTER(?sl > 40) ${EN} }`],
  ["languages", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31/wdt:P279* wd:Q9143; wdt:P571 ?v; wikibase:sitelinks ?sl. FILTER(?sl > 35) ${EN} }`],
  ["websites", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q35127; wdt:P571 ?v; wikibase:sitelinks ?sl. FILTER(?sl > 50) ${EN} }`],
  ["companies", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q4830453; wdt:P571 ?v; wikibase:sitelinks ?sl. FILTER(?sl > 60) ${EN} }`],
  // Elements up to uranium; densities in kg/m³ (Wikidata normalises the units).
  ["density", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q11344; wdt:P1086 ?z; p:P2054/psn:P2054/wikibase:quantityAmount ?v; wikibase:sitelinks ?sl. FILTER(?z <= 92) ${EN} }`],
  ["books", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q7725634; wdt:P577 ?v; wikibase:sitelinks ?sl. FILTER(?sl > 55) ${EN} }`],
  ["films", `SELECT ?item ?itemLabel ?v ?sl WHERE { ?item wdt:P31 wd:Q11424; wdt:P577 ?v; wikibase:sitelinks ?sl. FILTER(?sl > 80) ${EN} }`],
];

// Facts as words, not numbers: ?s is the answer (a flag file, a capital, a studio). Items with
// more than one answer (Bolivia's two capitals, games with two studios) are left out.
const NOW = "FILTER NOT EXISTS { ?item wdt:P576 [] }"; // still a country
const TEXT_TABLES: [string, string][] = [
  ["flag", `SELECT ?item ?itemLabel ?s ?sl WHERE { ?item wdt:P31 wd:Q3624078; wikibase:sitelinks ?sl. ${NOW} ?item wdt:P41 ?s. ${EN} }`],
  ["capital", `SELECT ?item ?itemLabel ?s ?sl WHERE { ?item wdt:P31 wd:Q3624078; wikibase:sitelinks ?sl. ${NOW} ?item wdt:P36 ?c. ?c rdfs:label ?s. FILTER(LANG(?s) = "en") ${EN} }`],
  ["currency", `SELECT ?item ?itemLabel ?s ?sl WHERE { ?item wdt:P31 wd:Q3624078; wikibase:sitelinks ?sl. ${NOW} ?item wdt:P38 ?c. ?c rdfs:label ?s. FILTER(LANG(?s) = "en") ${EN} }`],
  [
    "landmark",
    `SELECT ?item ?itemLabel ?s ?img ?sl WHERE { VALUES ?type { wd:Q570116 wd:Q4989906 wd:Q839954 wd:Q12518 wd:Q2319498 wd:Q23413 wd:Q16560 wd:Q44539 wd:Q12280 } ?item wdt:P31 ?type; wikibase:sitelinks ?sl. FILTER(?sl > 45) ?item wdt:P18 ?img; wdt:P17 ?c. ?c rdfs:label ?s. FILTER(LANG(?s) = "en") ${EN} }`,
  ],
  ["maker", `SELECT ?item ?itemLabel ?s ?sl WHERE { ?item wdt:P31 wd:Q7889; wikibase:sitelinks ?sl. FILTER(?sl > 35) ?item wdt:P178 ?d. ?d rdfs:label ?s. FILTER(LANG(?s) = "en") ${EN} }`],
];

/** One row per item with exactly one answer. */
function textRows(bindings: any[]): Row[] {
  const by = new Map<string, Row & { all: Set<string> }>();
  for (const b of bindings) {
    const id = String(b.item?.value || "");
    const label = String(b.itemLabel?.value || "");
    const s = String(b.s?.value || "");
    if (!id || !label || !s || /^Q\d+$/.test(label) || /^Q\d+$/.test(s)) continue;
    const old = by.get(id);
    if (old) old.all.add(s);
    else by.set(id, { id, label, v: 0, sl: Number(b.sl?.value || 0), s, img: b.img?.value, all: new Set([s]) });
  }
  return [...by.values()].filter((x) => x.all.size === 1).map(({ all, ...x }) => x);
}

// Left out of every dated question: things whose "first" date is argued over, and books and films that don't belong in a light game.
const NOPE = /Mein Kampf|Manifesto|Capital: A Critique|Bible|Quran|Torah|Anne Frank|Schindler|Holocaust|Guinness World Records|East India Company/i;

async function sparql(q: string): Promise<any[]> {
  for (let i = 1; i <= 3; i++) {
    try {
      const got = await within(65_000, async (signal) => {
        const res = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(q)}`, { headers: { "User-Agent": UA, Accept: "application/sparql-results+json" }, signal });
        if (res.ok) return (await res.json()).results.bindings as any[];
        return res.status !== 429 && res.status < 500 ? [] : null;
      });
      if (got) return got;
    } catch {}
    await sleep(4000 * i);
  }
  return [];
}

/** One row per item. Numbers keep the largest value (rivers measured several ways); dates keep the earliest year. */
function rows(bindings: any[]): Row[] {
  const by = new Map<string, Row>();
  for (const b of bindings) {
    const id = String(b.item?.value || "").split("/").pop() || "";
    const label = String(b.itemLabel?.value || "");
    if (!id || !label || /^Q\d+$/.test(label) || NOT_LATIN.test(label)) continue;
    const raw = String(b.v?.value || "");
    const isDate = b.v?.datatype?.endsWith("dateTime");
    const v = isDate ? Number(raw.match(/^(-?\d+)/)?.[1]) : Number(raw);
    if (!Number.isFinite(v)) continue;
    const old = by.get(id);
    const sl = Number(b.sl?.value || 0);
    if (!old) by.set(id, { id, label, v, sl });
    else old.v = isDate ? Math.min(old.v, v) : Math.max(old.v, v);
  }
  return [...by.values()];
}

/**
 * Wikidata answers, refreshed once a week. A table that comes back empty (the query
 * service times out now and then) keeps last week's rows, and is asked again next run.
 */
async function wikidata(date: string): Promise<Table[]> {
  let old: Table[] = [];
  let builtAt = "";
  try {
    const c = JSON.parse(await readFile(CACHE, "utf8")) as { builtAt: string; tables: Table[] };
    old = c.tables;
    builtAt = c.builtAt;
  } catch {}
  const age = builtAt ? (Date.parse(`${date}T12:00:00Z`) - Date.parse(builtAt)) / 86400e3 : Infinity;
  const fresh = age < 7;
  const tables: Table[] = [];
  let asked = 0;
  for (const [name, q, kind] of [...TABLES.map(([n, x]) => [n, x, "num"]), ...TEXT_TABLES.map(([n, x]) => [n, x, "text"])]) {
    const was = old.find((t) => t.name === name);
    if (fresh && was?.rows.length) {
      tables.push(was);
      continue;
    }
    asked += 1;
    const got = kind === "text" ? textRows(await sparql(q)) : rows(await sparql(q));
    console.info(`    wikidata ${name}: ${got.length}${!got.length && was?.rows.length ? ` (kept last week's ${was.rows.length})` : ""}`);
    tables.push({ name, rows: got.length ? got : was?.rows || [] });
  }
  if (!asked) console.info(`  wikidata: cached (${age.toFixed(1)} days old)`);
  else await writeFile(CACHE, JSON.stringify({ builtAt: fresh ? builtAt : new Date().toISOString(), tables }));
  return tables;
}

// ---------- bigger and first ----------

type Spec = {
  table: string | string[];
  g: Genre;
  f: "bigger" | "first";
  prompt: string;
  show: (v: number) => string;
  min?: number; // ignore tiny values (a 2 km "river")
  scale?: number; // display unit: m² to km², m to km
  ratio?: [number, number]; // how close the two numbers may be
  gap?: number; // dates: at least this many years apart
  only?: RegExp; // just these labels
};

// Elements people have heard of that are solid at room temperature, with one agreed density
// (carbon, boron and gallium have several forms; gases are measured all sorts of ways).
const FAMILIAR_SOLIDS = /^(aluminium|copper|gold|silver|iron|lead|platinum|titanium|nickel|zinc|tin|tungsten|uranium|osmium|iridium|lithium|sodium|potassium|magnesium|calcium|chromium|cobalt|silicon|sulfur|iodine|bismuth|palladium|cadmium|mercury|manganese|molybdenum|cerium|caesium|barium|beryllium)$/i;

const SPECS: Spec[] = [
  { table: "rivers", g: "maps", f: "bigger", prompt: "Which river is longer?", scale: 1000, min: 200, ratio: [1.08, 1.8], show: (v) => `${nf(v)} km` },
  { table: "mountains", g: "maps", f: "bigger", prompt: "Which mountain is taller?", min: 500, ratio: [1.04, 1.5], show: (v) => `${nf(v)} m` },
  { table: "area", g: "maps", f: "bigger", prompt: "Which country is bigger?", scale: 1e6, min: 1, ratio: [1.05, 1.7], show: (v) => `${nf(v)} km²` },
  { table: "people", g: "maps", f: "bigger", prompt: "Which country has more people?", min: 50000, ratio: [1.05, 1.6], show: (v) => (v < 1e6 ? nf(Math.round(v / 1000) * 1000) : `${nf(v / 1e6, v < 1e7 ? 2 : 1)} million`) },
  { table: "islands", g: "maps", f: "bigger", prompt: "Which island is bigger?", scale: 1e6, min: 100, ratio: [1.05, 1.9], show: (v) => `${nf(v)} km²` },
  { table: "bodies", g: "space", f: "bigger", prompt: "Which is bigger?", scale: 1000, min: 50, ratio: [1.03, 1.8], show: (v) => `${nf(v * 2)} km across` },
  { table: "density", g: "physics", f: "bigger", prompt: "Which is denser?", only: FAMILIAR_SOLIDS, ratio: [1.12, 4], show: (v) => `${nf(v / 1000, 1)} g/cm³` },
  { table: ["companies", "books", "films"], g: "history", f: "first", prompt: "Which came first?", gap: 8, show: yearText },
  { table: "books", g: "history", f: "first", prompt: "Which book came out first?", gap: 5, show: yearText },
  { table: "videogames", g: "games", f: "first", prompt: "Which game came out first?", gap: 2, show: yearText },
  { table: "languages", g: "tech", f: "first", prompt: "Which programming language is older?", gap: 3, show: yearText },
  { table: "websites", g: "tech", f: "first", prompt: "Which website launched first?", gap: 2, min: 1991, show: yearText },
  { table: "companies", g: "tech", f: "first", prompt: "Which company is older?", gap: 5, show: yearText },
];

function pairQuestions(r: Rand, spec: Spec, list: Row[], howMany: number): Quiz[] {
  const items = list.map((x) => ({ ...x, v: spec.scale ? x.v / spec.scale : x.v })).filter((x) => x.v >= (spec.min ?? -1e9) && (!spec.only || spec.only.test(x.label)) && !NOPE.test(x.label) && okay(x.label));
  const out: Quiz[] = [];
  const used = new Set<string>();
  // Well-known things first: each question pairs two of the better-known half when it can.
  const known = items.sort((a, b) => b.sl - a.sl).slice(0, Math.max(30, Math.ceil(items.length * 0.6)));
  for (let t = 0; t < howMany * 40 && out.length < howMany; t++) {
    const a = pick(r, known);
    const b = pick(r, known);
    if (a.id === b.id || used.has(a.id) || used.has(b.id) || a.label === b.label) continue;
    if (spec.f === "bigger") {
      const [lo, hi] = spec.ratio || [1.05, 2];
      const k = Math.max(a.v, b.v) / Math.min(a.v, b.v);
      if (k < lo || k > hi || spec.show(a.v) === spec.show(b.v)) continue;
    } else if (Math.abs(a.v - b.v) < (spec.gap || 1) || a.v > 2030 || b.v > 2030) continue;
    used.add(a.id).add(b.id);
    const win = spec.f === "bigger" ? (a.v > b.v ? 0 : 1) : a.v < b.v ? 0 : 1;
    const w = win ? b : a;
    const l = win ? a : b;
    const why = `${cap(w.label)}: ${spec.show(w.v)}. ${cap(l.label)}: ${spec.show(l.v)}.`;
    out.push({
      f: spec.f,
      g: spec.g,
      prompt: spec.prompt,
      opts: [a, b].map((x) => ({ t: cap(x.label), v: spec.show(x.v) })),
      answer: win,
      why,
      link: wikiLink(w.label),
    });
  }
  return out;
}

/** Years to guess, for the Daily Dig's closest-guess round. */
function estimates(r: Rand, tables: Table[]): Estimate[] {
  const out: Estimate[] = [];
  const add = (name: string, g: Genre, prompt: (l: string) => string) => {
    const t = tables.find((x) => x.name === name);
    for (const row of shuffle(r, (t?.rows || []).filter((x) => x.v >= 1800 && x.v <= 2025 && !NOPE.test(x.label) && okay(x.label))).slice(0, 12))
      out.push({ g, prompt: prompt(row.label), title: cap(row.label), answer: row.v, unit: "", year: true, why: `${cap(row.label)}: ${row.v}.`, link: wikiLink(row.label) });
  };
  add("videogames", "games", () => "What year did it come out?");
  add("languages", "tech", () => "What year was it created?");
  add("books", "history", () => "What year did it come out?");
  add("films", "history", () => "What year did it come out?");
  add("companies", "history", () => "What year was it founded?");
  return out;
}

// ---------- maths, computed exactly ----------

type Expr = { t: string; v: bigint | number; note?: string };

const fact = (n: number) => {
  let x = 1n;
  for (let i = 2n; i <= BigInt(n); i++) x *= i;
  return x;
};
const big = (n: bigint | number) => (typeof n === "bigint" ? n.toLocaleString("en-US") : nf(n, 4));
const sup = (n: number) => String(n).replace(/\d/g, (d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(d)]);

function mathsQuestions(r: Rand, howMany: number): Quiz[] {
  const pool: Expr[] = [];
  for (let a = 2; a <= 12; a++) for (let b = 2; b <= 12; b++) if (a !== b) pool.push({ t: `${a}${sup(b)}`, v: BigInt(a) ** BigInt(b) });
  for (let n = 5; n <= 15; n++) pool.push({ t: `${n}!`, v: fact(n), note: `${n}! means ${Array.from({ length: Math.min(n, 4) }, (_, k) => n - k).join(" × ")} × … × 1` });
  const units: Expr[] = [
    { t: "Seconds in a day", v: 86400n },
    { t: "Seconds in a week", v: 604800n },
    { t: "Seconds in a year", v: 31536000n },
    { t: "Minutes in a year", v: 525600n },
    { t: "Hours in a century", v: 876600n },
    { t: "Days in a lifetime of 80 years", v: 29220n },
    { t: "Heartbeats in a day (at 70 a minute)", v: 100800n },
    { t: "Ways to shuffle 10 cards", v: fact(10) },
    { t: "Grains on a chessboard's last square (1, 2, 4…)", v: 2n ** 63n },
    { t: "Possible chess positions after 3 moves each", v: 119060324n },
    { t: "Words in the Harry Potter series (about 1.08 million)", v: 1084000n },
  ];
  pool.push(...units);
  const out: Quiz[] = [];
  const seen = new Set<string>();
  for (let t = 0; t < howMany * 60 && out.length < howMany; t++) {
    const a = pick(r, pool);
    const b = pick(r, pool);
    if (a.t === b.t || seen.has(a.t + b.t) || seen.has(b.t + a.t)) continue;
    const av = BigInt(a.v);
    const bv = BigInt(b.v);
    if (av === bv) continue;
    const [hi, lo] = av > bv ? [av, bv] : [bv, av];
    // Close calls only: within 3x of each other.
    if (hi > lo * 3n || hi < lo + lo / 50n) continue;
    seen.add(a.t + b.t);
    const win = av > bv ? 0 : 1;
    const why = `${a.t} = ${big(av)}. ${b.t} = ${big(bv)}.${[a, b].find((x) => x.note)?.note ? ` (${[a, b].find((x) => x.note)!.note}.)` : ""}`;
    out.push({ f: "bigger", g: "maths", prompt: "Which is bigger?", opts: [{ t: a.t, v: big(av) }, { t: b.t, v: big(bv) }], answer: win, why, link: wikiLink(/!/.test(a.t + b.t) ? "Factorial" : /[⁰¹²³⁴⁵⁶⁷⁸⁹]/.test(a.t + b.t) ? "Exponentiation" : "Orders of magnitude (time)") });
  }
  // A few famous close calls, worked out with Math.
  const famous: [string, number, string, number, string][] = [
    ["eᵖ (e to the π)", Math.E ** Math.PI, "πᵉ (π to the e)", Math.PI ** Math.E, "Gelfond's constant"],
    ["√2 × √3", Math.SQRT2 * Math.sqrt(3), "π − 0.7", Math.PI - 0.7, "Square root of 6"],
    ["22 ÷ 7", 22 / 7, "π", Math.PI, "Approximations of π"],
    ["0.999… (forever)", 1, "1", 1, "0.999..."],
  ];
  for (const [at, av, bt, bv, page] of shuffle(r, famous).slice(0, 2)) {
    if (av === bv) {
      out.push({ f: "myth", g: "maths", prompt: "Myth or fact?", clue: `${at} is exactly equal to ${bt}.`, opts: [{ t: "Myth" }, { t: "Fact" }], answer: 1, why: "They are the same number: 1/3 = 0.333…, and 3 × 1/3 = 1 = 0.999….", link: wikiLink(page) });
      continue;
    }
    out.push({ f: "bigger", g: "maths", prompt: "Which is bigger?", opts: [{ t: at, v: nf(av, 5) }, { t: bt, v: nf(bv, 5) }], answer: av > bv ? 0 : 1, why: `${at} ≈ ${nf(av, 5)}. ${bt} ≈ ${nf(bv, 5)}.`, link: wikiLink(page) });
  }
  return out;
}

// ---------- What links these? ----------

const LINK_GENRE: Record<string, Genre> = { space: "space", physics: "physics", life: "life", brain: "brain", maths: "maths", tech: "tech", games: "games", words: "words", history: "history", maps: "maps" };

/** Shared word stems: "Volcanoes" and "Volcano tourism" share "volca". */
const stems = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3).map((w) => w.slice(0, Math.max(4, w.length - 3)));

function linkQuestions(r: Rand, data: FeedData): Quiz[] {
  const out: Quiz[] = [];
  for (const c of data.cats) {
    const g = LINK_GENRE[c.genre];
    if (!g) continue;
    const own = stems(c.label);
    // Clues that give the answer away ("Volcano tourism" for Volcanoes) don't count.
    // One clue per first word: "Basidiobolus" and "Basidiobolus omanensis" together give the game away.
    const firsts = new Set<string>();
    const pool = shuffle(r, c.relevant.filter((t) => t.length <= 40 && !own.some((w) => t.toLowerCase().includes(w)))).filter((t) => {
      const w = t.toLowerCase().split(/[^a-z]+/).find((x) => x.length > 3) || t.toLowerCase();
      if (firsts.has(w)) return false;
      firsts.add(w);
      return true;
    });
    // Wrong answers: other categories of the same genre that none of the clues belong to.
    const rivals = Object.entries(data.members).filter(([label]) => label !== c.label && !stems(label).some((w) => own.includes(w)));
    for (let k = 0; k + 3 <= pool.length && k < 12; k += 3) {
      const clues = pool.slice(k, k + 3);
      const free = rivals.filter(([, m]) => !clues.some((t) => m.includes(t)));
      const near = free.filter(([label]) => data.genreOf[label] === c.genre).map(([l]) => l);
      const far = free.filter(([label]) => data.genreOf[label] !== c.genre).map(([l]) => l);
      // No two options that sound alike ("Paradoxes", "Maths paradoxes"): either could pass for right.
      const wrong: string[] = [];
      const taken = new Set(own);
      for (const label of [...shuffle(r, near), ...shuffle(r, far)]) {
        if (wrong.length >= 3) break;
        const st = stems(label);
        if (st.some((w) => taken.has(w))) continue;
        wrong.push(label);
        st.forEach((w) => taken.add(w));
      }
      if (wrong.length < 3) break;
      const opts = shuffle(r, [c.label, ...wrong]);
      out.push({
        f: "link",
        g,
        prompt: "What links these three?",
        clues,
        opts: opts.map((t) => ({ t })),
        answer: opts.indexOf(c.label),
        why: `The link: ${c.label}. ${clues.join(", ")} are all in Wikipedia's “${c.category}” category.`,
        link: `https://en.wikipedia.org/wiki/Category:${encodeURIComponent(c.category.replace(/ /g, "_"))}`,
      });
    }
  }
  return out;
}

// ---------- words and phobias ----------

/** Words people actually use: ones whose Wikipedia article (or redirect) gets read. */
async function familiar(words: string[]): Promise<Set<string>> {
  const ok = new Set<string>();
  for (let i = 0; i < words.length; i += 50) {
    const group = words.slice(i, i + 50);
    const j = await get(
      `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=pageviews&pvipdays=30&titles=${encodeURIComponent(group.map(cap).join("|"))}`,
    ).catch(() => null);
    const back = new Map<string, string>();
    for (const n of j?.query?.normalized || []) back.set(n.to, n.from);
    for (const rd of j?.query?.redirects || []) back.set(rd.to, back.get(rd.from) || rd.from);
    for (const p of j?.query?.pages || []) {
      const views = Object.values(p.pageviews || {}).reduce((a: number, b) => a + (Number(b) || 0), 0);
      if (views >= 2500) ok.add(String(back.get(p.title) || p.title).toLowerCase());
    }
  }
  return ok;
}

async function originQuestions(r: Rand, data: FeedData, howMany: number): Promise<Quiz[]> {
  const langs = [...new Set(Object.values(WORD_LISTS))];
  const sample = shuffle(r, data.words).slice(0, 1200);
  const known = await familiar(sample.map((w) => w.word));
  return sample
    .filter((w) => known.has(w.word))
    .slice(0, howMany)
    .map((w) => {
      const opts = shuffle(r, [w.lang, ...shuffle(r, langs.filter((l) => l !== w.lang)).slice(0, 3)]);
      return {
        f: "origin",
        g: "words",
        prompt: "Which language gave English this word?",
        clue: w.word,
        opts: opts.map((t) => ({ t })),
        answer: opts.indexOf(w.lang),
        why: w.why,
        link: `https://en.wiktionary.org/wiki/${encodeURIComponent(w.word)}#Etymology`,
      } satisfies Quiz;
    });
}

async function phobiaQuestions(r: Rand, howMany: number): Promise<Quiz[]> {
  const j = await get("https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&prop=text&page=List_of_phobias").catch(() => null);
  const html = String(j?.parse?.text || "");
  const list: { name: string; fear: string; link?: string }[] = [];
  for (const m of html.matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>/g)) {
    const name = decode(m[1]).replace(/\[\d+\]/g, "").trim();
    const fear = decode(m[2]).replace(/&#91;.*?&#93;|\[\d+\]/g, "").replace(/\s+/g, " ").trim();
    const f = fear.match(/^fear of (.{3,60}?)(?:[.;,(–-]|$)/i)?.[1]?.trim();
    const a = m[1].match(/href="\/wiki\/([^"#]+)"/)?.[1];
    if (!/^[A-Z][a-z]+phobia$/.test(name) || !f || !okay(`${name} ${fear}`)) continue;
    list.push({ name, fear: f, link: a ? `https://en.wikipedia.org/wiki/${a}` : undefined });
  }
  const fears = [...new Set(list.map((p) => p.fear.toLowerCase()))];
  return shuffle(r, list)
    .slice(0, howMany)
    .flatMap((p) => {
      const wrong = shuffle(r, fears.filter((f) => f !== p.fear.toLowerCase())).slice(0, 3);
      if (wrong.length < 3) return [];
      const opts = shuffle(r, [p.fear, ...wrong]);
      return [{ f: "phobia", g: "brain", prompt: "What is it the fear of?", clue: p.name, opts: opts.map((t) => ({ t: cap(t) })), answer: opts.indexOf(p.fear), why: `${p.name}: fear of ${p.fear}.`, link: p.link || wikiLink("List of phobias") } satisfies Quiz];
    });
}

// ---------- Spot the real one ----------

// A fact's genre, from its article's short description ("Species of moth", "Asteroid").
const GENRE_WORDS: [Genre, RegExp][] = [
  ["life", /\b(species|genus|family|order|subspecies|animals?|birds?|fish|(?<!power )plants?|fung(i|us)|insects?|spiders?|frogs?|snakes?|beetles?|moths?|butterfl(y|ies)|mammals?|reptiles?|sharks?|whales?|bacteri(a|um)|trees?|flowers?|orchids?|lizards?|bees?|ants?|crabs?|snails?|dinosaurs?|organisms?|microb\w*)\b/i],
  ["space", /\b(planets?|stars?|galax(y|ies)|asteroids?|comets?|moons?|spacecraft|telescopes?|astronom\w*|satellites?|nebulae?|exoplanets?|space probes?)\b/i],
  ["games", /\b(video games?|board games?|card games?|chess|puzzles?|role-playing games?)\b/i],
  ["words", /\b(languages?|words?|dictionar(y|ies)|alphabets?|scripts?|dialects?|linguists?|typefaces?|fonts?)\b/i],
  ["maths", /\b(mathematic\w*|theorems?|numbers?|equations?|geometr\w*|conjectures?)\b/i],
  ["physics", /\b(physic\w*|chemi\w*|chemical elements?|particles?|atoms?|molecules?|compounds?|lasers?|minerals?)\b/i],
  ["tech", /\b(software|computers?|programming|internet|websites?|algorithms?|robots?|video game consoles?|operating systems?|apps?)\b/i],
  ["brain", /\b(psycholog\w*|brain|neuro\w*|memory|illusions?|cognitive)\b/i],
  ["maps", /\b(city|cities|towns?|villages?|rivers?|islands?|mountains?|lakes?|bridges?|railways?|stations?|roads?|canals?|county|counties|provinces?|regions?|neighbou?rhoods?|parks?)\b/i],
];

const genreOf = (description: string): Genre => GENRE_WORDS.find(([, re]) => re.test(description))?.[0] || "history";

/** Changes one number in a sentence. Years move by decades, counts by a factor. */
function tweak(r: Rand, s: string): string | null {
  const nums = [...s.matchAll(/\b\d[\d,]*(?:\.\d+)?\b/g)].filter((m) => {
    const at = m.index || 0;
    const before = s.slice(Math.max(0, at - 12), at);
    // Not inside brackets: "38 centimetres (15 in)" would give the fake away.
    if (s.lastIndexOf("(", at) > s.lastIndexOf(")", at)) return false;
    const after = s.charAt(at + m[0].length);
    // Leave parts of names alone: "1,10-decanediol", "B-52", "4K", "Apollo 11".
    if (/[A-Za-z-]$/.test(before) || /[A-Za-z-]/.test(after) || /,\d{1,2}$/.test(m[0]) || /\d,\d{1,2}-/.test(s.slice(at, at + 8))) return false;
    // Leave names alone: "Apollo 11", "Route 66", "No. 5".
    return !/(No\.|#|Apollo|Route|Vol\.|Chapter|Episode|Season|Highway|Interstate|Book|Part)\s*$/i.test(before);
  });
  if (!nums.length) return null;
  const m = pick(r, nums);
  const raw = m[0];
  const n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n) || n === 0) return null;
  let v: number;
  if (Number.isInteger(n) && n >= 1000 && n <= 2026 && !raw.includes(",")) {
    v = n + pick(r, [-1, 1]) * pick(r, [12, 20, 30, 45, 60, 80]);
    if (v > 2026) v = n - pick(r, [20, 40, 60]);
  } else if (Number.isInteger(n) && n < 10) v = n + pick(r, [2, 3, 4]);
  else v = Math.round(n * pick(r, [0.25, 0.4, 2.5, 3, 4]));
  if (v === n || v <= 0) return null;
  const out = raw.includes(",") ? v.toLocaleString("en-US") : String(v);
  return s.slice(0, m.index) + out + s.slice((m.index || 0) + raw.length);
}

function spotQuestions(r: Rand, data: FeedData, howMany: number): Quiz[] {
  const out: Quiz[] = [];
  const per = new Map<Genre, number>();
  for (const f of shuffle(r, data.facts)) {
    if (out.length >= howMany) break;
    if (SPORTY.test(`${f.description} ${f.hook}`)) continue;
    const g = genreOf(f.description);
    if ((per.get(g) || 0) >= 25) continue;
    const fake = tweak(r, f.hook);
    if (!fake || fake.length > 200) continue;
    per.set(g, (per.get(g) || 0) + 1);
    const realFirst = r() < 0.5;
    const opts = realFirst ? [f.hook, fake] : [fake, f.hook];
    out.push({
      f: "spot",
      g,
      prompt: "One of these is true. Which?",
      opts: opts.map((t) => ({ t })),
      answer: realFirst ? 0 : 1,
      why: f.extract,
      link: f.link,
      img: f.img,
    });
  }
  return out;
}

// ---------- Myth or fact (Groq, optional) ----------

const GROQ = "https://api.groq.com/openai/v1/chat/completions";
const WRITERS = [process.env.GROQ_MODEL || "openai/gpt-oss-120b", "openai/gpt-oss-20b"];
const CHECKERS = ["qwen/qwen3.8-27b", "openai/gpt-oss-20b"];

async function groq(models: string[], system: string, user: string, schema: object): Promise<any | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  for (const model of models) {
    for (let i = 1; i <= 2; i++) {
      try {
        const got = await within(45_000, async (signal) => {
          const res = await fetch(GROQ, {
            method: "POST",
            headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
            body: JSON.stringify({ model, temperature: 0.2, messages: [{ role: "system", content: system }, { role: "user", content: user }], response_format: { type: "json_schema", json_schema: { name: "out", strict: true, schema } } }),
            signal,
          });
          if (res.status === 429) return { wait: Math.min(Number(res.headers.get("retry-after")) || 8, 30) };
          if (!res.ok) return { next: true };
          const j = await res.json();
          return { out: JSON.parse(j.choices?.[0]?.message?.content || "null") };
        });
        if ("wait" in got) {
          await sleep((got.wait || 8) * 1000);
          continue;
        }
        if ("next" in got) break; // try the next model
        return got.out;
      } catch {
        await sleep(2000);
      }
    }
  }
  return null;
}

const MYTH_SYSTEM = `You turn one correction from Wikipedia's list of common misconceptions into the popular false belief it corrects.
Write "belief" as one short, confident sentence (under 25 words) that many people would say is true, but that the correction shows is false.
No hedging words ("some say", "it is believed"). Do not add facts that are not in the text.
Copy into "evidence" a phrase of 5 to 20 words, word for word, from the correction that shows the belief is false.`;

const CHECK_SYSTEM = `You check quiz statements against a source text. Answer only from the source.
Reply "false" if the source shows the statement is false, "true" if the source shows it is true, "unclear" otherwise.`;

async function mythQuestions(r: Rand, data: FeedData, howMany: number): Promise<Quiz[]> {
  if (!process.env.GROQ_API_KEY) {
    console.info("  myths: no GROQ_API_KEY, skipped");
    return [];
  }
  const out: Quiz[] = [];
  const tried = shuffle(r, data.myths).slice(0, howMany * 2);
  for (const m of tried) {
    if (out.length >= howMany) break;
    const source = `${m.claim} ${m.rest}`.trim();
    const made = await groq(WRITERS, MYTH_SYSTEM, source, {
      type: "object",
      additionalProperties: false,
      required: ["belief", "evidence"],
      properties: { belief: { type: "string" }, evidence: { type: "string" } },
    });
    const belief = String(made?.belief || "").trim();
    const evidence = String(made?.evidence || "").trim();
    // The quote must really be in the source, and the belief must read as a plain claim.
    if (!belief || belief.length > 180 || !evidence || !source.includes(evidence) || /\b(not|never|myth|misconception)\b/i.test(belief) || !okay(belief)) continue;
    const check = await groq(CHECKERS, CHECK_SYSTEM, `Source: ${source}\n\nStatement: ${belief}`, {
      type: "object",
      additionalProperties: false,
      required: ["verdict"],
      properties: { verdict: { type: "string", enum: ["true", "false", "unclear"] } },
    });
    if (check?.verdict !== "false") continue;
    out.push({ f: "myth", g: genreOf(`${m.linkTitle} ${m.claim}`), prompt: "Myth or fact?", clue: belief, opts: [{ t: "Myth" }, { t: "Fact" }], answer: 0, why: firstSentences(source, 300), link: m.link });
  }
  // Facts too, so "Fact" is sometimes the answer: Did-you-know hooks, which Wikipedia editors check.
  for (const f of shuffle(r, data.facts).slice(0, out.length)) {
    if (SPORTY.test(f.hook)) continue;
    out.push({ f: "myth", g: genreOf(f.description), prompt: "Myth or fact?", clue: f.hook, opts: [{ t: "Myth" }, { t: "Fact" }], answer: 1, why: f.extract, link: f.link, img: f.img });
  }
  console.info(`  myths: ${out.length} (from ${tried.length} tried)`);
  return out;
}

// ---------- putting it together ----------

// ---------- maps, games and history beyond "which is bigger" ----------

const table = (tables: Table[], name: string) => tables.find((t) => t.name === name)?.rows || [];
/** Well-known first: the top `keep` share by sitelinks, so nobody gets Nauru's currency on day one. */
const known = (rows: Row[], keep = 0.7) => [...rows].sort((a, b) => b.sl - a.sl).slice(0, Math.max(20, Math.ceil(rows.length * keep)));
const file = (u: string, width: number) => `${u.replace(/^http:/, "https:")}?width=${width}`;

/** "Vietnamese đồng" → "đồng": the country's own adjective would give it away. */
const moneyName = (s: string) => {
  const words = s.split(" ");
  let k = 0;
  while (k < words.length - 1 && /^[A-Z]/.test(words[k])) k++;
  return words.slice(k).join(" ");
};

/** "the United States", "the Philippines": country names that take "the" in a sentence. */
const the = (c: string) => (/^(United|Czech|Dominican|Central African|Democratic Republic|Republic of|Kingdom of)|(Islands|lands|ines|amas|ives|elles|oros)$/.test(c) ? `the ${c}` : c);

function placeQuestions(r: Rand, tables: Table[]): Quiz[] {
  const out: Quiz[] = [];
  const countries = known(table(tables, "flag"), 0.85);
  for (const c of shuffle(r, countries).slice(0, 40)) {
    const wrong = shuffle(r, countries.filter((x) => x.id !== c.id)).slice(0, 3).map((x) => x.label);
    const opts = shuffle(r, [c.label, ...wrong]);
    out.push({ f: "flag", g: "maps", prompt: "Whose flag is this?", pic: file(c.s!, 320), opts: opts.map((t) => ({ t })), answer: opts.indexOf(c.label), why: `The flag of ${the(c.label)}.`, link: wikiLink(`Flag of ${the(c.label)}`) });
  }
  const caps = known(table(tables, "capital")).filter((c) => !c.label.includes(c.s!) && !c.s!.includes(c.label));
  for (const c of shuffle(r, caps).slice(0, 40)) {
    const flip = r() < 0.5;
    const wrong = shuffle(r, caps.filter((x) => x.id !== c.id)).slice(0, 3);
    const right = flip ? c.label : c.s!;
    const opts = shuffle(r, [right, ...wrong.map((x) => (flip ? x.label : x.s!))]);
    out.push({
      f: "capital",
      g: "maps",
      prompt: flip ? "Which country's capital is this?" : `What's the capital of ${the(c.label)}?`,
      clue: flip ? c.s : undefined,
      opts: opts.map((t) => ({ t })),
      answer: opts.indexOf(right),
      why: `${c.s} is the capital of ${the(c.label)}.`,
      link: wikiLink(c.s!),
    });
  }
  const money = known(table(tables, "currency")).map((c) => ({ ...c, m: moneyName(c.s!) })).filter((c) => c.m.length > 2);
  for (const c of shuffle(r, money).slice(0, 30)) {
    // Wrong answers: currencies with a different name that this country doesn't use.
    const names = [...new Set(money.map((x) => x.m))].filter((m) => m.toLowerCase() !== c.m.toLowerCase());
    const opts = shuffle(r, [c.m, ...shuffle(r, names).slice(0, 3)]);
    out.push({ f: "currency", g: "maps", prompt: `What money do they use in ${the(c.label)}?`, opts: opts.map((t) => ({ t: cap(t) })), answer: opts.indexOf(c.m), why: `${cap(the(c.label))} uses the ${c.s}.`, link: wikiLink(c.s!) });
  }
  const sights = table(tables, "landmark").filter((x) => x.img && okay(x.label));
  const where = [...new Set(sights.map((x) => x.s!))];
  const seen = new Set<string>();
  for (const l of shuffle(r, sights)) {
    if (seen.has(l.label) || out.filter((q) => q.f === "landmark").length >= 40) continue;
    seen.add(l.label);
    const opts = shuffle(r, [l.s!, ...shuffle(r, where.filter((c) => c !== l.s)).slice(0, 3)]);
    out.push({ f: "landmark", g: "maps", prompt: "Which country is this in?", pic: file(l.img!, 640), opts: opts.map((t) => ({ t })), answer: opts.indexOf(l.s!), why: `${l.label}, ${l.s}.`, link: wikiLink(l.label), img: file(l.img!, 640) });
  }
  return out;
}

function makerQuestions(r: Rand, tables: Table[]): Quiz[] {
  const games = table(tables, "maker").filter((x) => okay(x.label) && !x.label.toLowerCase().includes(x.s!.toLowerCase().split(" ")[0]));
  const studios = [...new Set(games.map((x) => x.s!))];
  return shuffle(r, games)
    .slice(0, 40)
    .map((x) => {
      const opts = shuffle(r, [x.s!, ...shuffle(r, studios.filter((s) => s !== x.s)).slice(0, 3)]);
      return { f: "maker", g: "games", prompt: `Who made ${x.label}?`, opts: opts.map((t) => ({ t })), answer: opts.indexOf(x.s!), why: `${x.label} was made by ${x.s}.`, link: wikiLink(x.label) } satisfies Quiz;
    });
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** When did it happen? Today's date in history, with four years to pick from. */
async function whenQuestions(r: Rand, date: string): Promise<Quiz[]> {
  const out: Quiz[] = [];
  const thisYear = Number(date.slice(0, 4));
  for (let k = 0; k < 3; k++) {
    const [, mm, dd] = addDays(date, k).split("-");
    const j = await get(`https://api.wikimedia.org/feed/v1/wikipedia/en/onthisday/events/${mm}/${dd}`).catch(() => null);
    for (const e of (j?.events || []) as any[]) {
      const t = decode(String(e.text || ""));
      const y = Number(e.year);
      const page = (e.pages || [])[0];
      if (!page || !y || y < 1000 || t.length < 40 || t.length > 200 || /\b(1\d|20)\d\d\b/.test(t) || !okay(t) || !calm(t) || LOCAL.test(t)) continue;
      // Wrong years far enough apart to tell, close enough to make you think.
      const gaps = shuffle(r, [4, 7, 11, 16, 23, 31, 45, 60, 85]);
      const years = new Set([y]);
      for (const g of gaps) {
        if (years.size >= 4) break;
        const c = r() < 0.5 ? y - g : y + g;
        if (c <= thisYear && c > 0 && [...years].every((x) => Math.abs(x - c) >= 3)) years.add(c);
      }
      if (years.size < 4) continue;
      const opts = [...years].sort((a, b) => a - b).map(String);
      out.push({ f: "when", g: "history", prompt: "When did this happen?", clue: cap(t), opts: opts.map((t) => ({ t })), answer: opts.indexOf(String(y)), why: `${MONTH_NAMES[Number(mm) - 1]} ${Number(dd)}, ${y}: ${cap(t)}`, link: String(page.content_urls?.desktop?.page || wikiLink(page.title)), img: page.thumbnail?.source });
    }
  }
  return shuffle(r, out).slice(0, 40);
}

export type Questions = { sets: Map<Genre, Quiz[]>; estimates: Estimate[] };

export async function buildQuestions(date: string, r: Rand, data: FeedData, write = true): Promise<Questions> {
  await mkdir(QS, { recursive: true });
  const tables = await wikidata(date);
  const all: Quiz[] = [];
  for (const spec of SPECS) {
    const names = Array.isArray(spec.table) ? spec.table : [spec.table];
    const list = tables.filter((x) => names.includes(x.name)).flatMap((x) => x.rows);
    if (list.length >= 6) all.push(...pairQuestions(r, spec, list, 10));
  }
  all.push(...mathsQuestions(r, 40));
  all.push(...linkQuestions(r, data));
  all.push(...(await originQuestions(r, data, 60).catch(() => [])));
  all.push(...(await phobiaQuestions(r, 40).catch(() => [])));
  all.push(...spotQuestions(r, data, 160));
  all.push(...(await mythQuestions(r, data, 24).catch(() => [])));
  all.push(...placeQuestions(r, tables));
  all.push(...makerQuestions(r, tables));
  all.push(...(await whenQuestions(r, date).catch(() => [])));
  all.push(...(await buildTrending(date, r).catch((e) => (console.warn(`  trending failed: ${e.message}`), []))));

  const sets = new Map<Genre, Quiz[]>(GENRES.map((g) => [g, []]));
  for (const q of all) if (okay(`${q.clue || ""} ${q.opts.map((o) => o.t).join(" ")}`)) sets.get(q.g)!.push(q);
  if (write)
    for (const [g, qs] of sets) {
      if (qs.length < 8) {
        console.warn(`  qs ${g}: only ${qs.length}, keeping the old file`);
        continue;
      }
      const set: QuizSet = { id: g, builtAt: new Date().toISOString(), qs: shuffle(r, qs) };
      await writeFile(new URL(`${g}.json`, QS), JSON.stringify(set));
      const kinds = [...new Set(qs.map((q) => q.f))].map((f) => `${f} ${qs.filter((q) => q.f === f).length}`).join(", ");
      console.info(`  qs ${g}: ${qs.length} (${kinds})`);
    }
  return { sets, estimates: estimates(r, tables) };
}

export { text };
