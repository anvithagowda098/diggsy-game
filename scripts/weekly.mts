// The tools behind the questions Claude writes. The steps are in scripts/engine/WEEKLY.md.
// This only finds, fetches and checks: no AI is called and no key is needed. Working files go in
// .work, which stays out of git, because they hold other people's text.
//
//   node scripts/weekly.mts stock    how many questions are left, and how many to write now
//   node scripts/weekly.mts leads    what people are into right now, minus what was already asked
//   node scripts/weekly.mts read     both sources for each subject in .work/picks.json
//   node scripts/weekly.mts check    what's wrong with the questions in .work/drafts.json
//   node scripts/weekly.mts blind    the ones that pass, shuffled, without the answers
//   node scripts/weekly.mts save     the ones that pass, into data/engine/new/, for the next daily build
//   node scripts/weekly.mts save test-1    a test: into data/engine/week-test-1.json, which nothing uses

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { POLITICS, SKIP } from "../src/filters.ts";
import type { Format } from "../src/types.ts";
import { INBOX, loadBank, sound, stock, takeIn, waiting, wanted } from "./engine/bank.mts";
import { evidence, isTalk, ownerOf, passage, sells, shows, type Evidence, type Proof } from "./engine/evidence.mts";
import { findAll, group, type Find, type Topic } from "./engine/find.mts";
import { AREAS, shortlist, type Area, type Half, type Judged, type Stage } from "./engine/judge.mts";
import { loadMemory, mayAsk, recall, sameSubject } from "./engine/memory.mts";
import { article, hostOf, pool } from "./engine/net.mts";
import { deal, flaw, pack, quoted, SHAPES, type Banked, type Draft } from "./engine/write.mts";
import { preview } from "./feed.mts";
import { istToday, rng, shuffle } from "./lib.mts";

const WORK = new URL("../.work/", import.meta.url);
const KEPT = new URL("../data/engine/", import.meta.url);
const today = istToday();
const load = async <T,>(f: string): Promise<T> => JSON.parse(await readFile(new URL(f, WORK), "utf8"));
const store = async (f: string, x: unknown) => {
  await mkdir(WORK, { recursive: true });
  await writeFile(new URL(f, WORK), JSON.stringify(x, null, 1));
};

type Lead = { id: number; topic: Omit<Topic, "words"> };
/**
 * `lead` is where the idea came from; `urls` are pages found by hand, used instead of looking for them;
 * `year` is when people last really got into it.
 */
type Pick = { n: number; lead?: number; year: number; subject: string; half: Half; stage: Stage; area: Area; urls?: string[] };
type Source = { pick: Pick; ev: Evidence };
type Written = Draft & { n: number; quote2: string; fun: number };

const PASSAGE = 3600;
/** At most this many of one shape, from one first source, or in one area, for a set of n; and how much of the internet half must be recent. */
const most = (n: number) => ({ shape: Math.max(3, Math.ceil(n * 0.28)), source: Math.max(2, Math.round(n / 12)), area: Math.max(3, Math.round(n / 7)) });
const RECENT = 0.7;
const KINDS: Stage[] = ["breaking", "rising", "established", "niche", "evergreen"];

/** Everything asked before or waiting to be asked. */
async function known(): Promise<{ subject: string; urls: string[] }[]> {
  const [bank, memory, files] = await Promise.all([loadBank(), loadMemory(), readdir(KEPT)]);
  // Tests, questions left out, and ones waiting to be taken in count too.
  const weeks = await Promise.all(files.filter((f) => /^week.*\.json$/.test(f)).map(async (f) => JSON.parse(await readFile(new URL(f, KEPT), "utf8")) as Banked[]));
  return [...bank, ...weeks.flat(), ...(await waiting())].map((b) => ({ subject: b.subject, urls: b.urls })).concat(memory.seen.filter((s) => !mayAsk(s, today, 3).ok).map((s) => ({ subject: s.subject, urls: s.urls })));
}

/** The bank as the next build will see it. */
async function reserve(): Promise<Banked[]> {
  const bank = await loadBank();
  takeIn(bank, await waiting());
  return bank;
}

async function left() {
  const have = stock(await reserve(), today);
  const need = wanted(have);
  const days = Math.floor((have.online + have.world) / 5);
  console.info(`${have.online} internet culture and ${have.world} wider world questions left, about ${days} days.`);
  console.info(need.online + need.world ? `WRITE ${need.online + need.world}: ${need.online} about internet culture, ${need.world} about the wider odd world.` : "ENOUGH: nothing to write today.");
  if (process.argv.includes("--alarm") && days < 5) {
    console.error("Fewer than five days of questions left: the daily Claude task may have stopped. See https://claude.ai/code/routines");
    process.exit(1);
  }
}

async function leads() {
  const r = rng(`weekly:${today}`);
  const finds = await findAll(r);
  const old = await known();
  const open = group(finds).filter((t) => !old.some((o) => sameSubject(o, { subject: t.finds[0].title, urls: t.finds.map((f) => f.url) })));
  const some: Lead[] = shortlist(open, r, 90).map(({ words, ...topic }, id) => ({ id, topic }));
  await store("finds.json", finds);
  await store("leads.json", some);
  console.info(`\nAlready asked or waiting, so leave these alone:\n${[...new Set(old.map((o) => o.subject))].join("; ")}\n`);
  for (const side of ["online", "world", "both"] as const) {
    console.info(`\n== ${side === "online" ? "the internet" : side === "world" ? "the wider world" : "either"}`);
    for (const { id, topic: t } of some.filter((x) => x.topic.side === side)) {
      const f = t.finds[0];
      console.info(`${id}. ${f.title.slice(0, 110)} (${t.hosts.slice(0, 3).join(", ")}${t.newest ? `, ${t.newest.slice(0, 10)}` : ""}) ${f.text.slice(0, 170)}`);
    }
  }
}

async function byHand(p: Pick): Promise<Evidence | string> {
  const got = await Promise.all(p.urls!.slice(0, 2).map(async (url): Promise<Proof | null> => {
    const text = await article(url).catch(() => null);
    return text ? { text: passage(text, p.subject, PASSAGE), url, host: hostOf(url), name: hostOf(url) } : null;
  }));
  if (!got[0] || !got[1]) return `couldn't read ${p.urls!.filter((_, i) => !got[i]).join(" or ") || "a second page"}`;
  if (ownerOf(got[0].host) === ownerOf(got[1].host)) return "both pages belong to the same site";
  if (got.some((g) => isTalk(g!.host) || sells(g!.url))) return "a social post or a shop isn't a source";
  let img: string | undefined;
  for (const url of p.urls!.slice(0, 2)) img ||= await shows((await preview(url).catch(() => null))?.img);
  return { a: got[0], b: got[1], img };
}

async function read() {
  const picks = await load<Pick[]>("picks.json");
  const all = await load<Lead[]>("leads.json");
  const finds = await load<Find[]>("finds.json");
  const have = await load<Source[]>("sources.json").catch(() => []);
  const old = await known();
  // Fetched again only if the subject, the lead or the pages changed; other changes are just noted.
  const pages = (p: Pick) => JSON.stringify([p.subject, p.lead, p.urls]);
  const still = picks.flatMap((p) => have.filter((h) => h.pick.n === p.n && pages(h.pick) === pages(p)).map((h) => ({ ...h, pick: p })));
  const todo = picks.filter((p) => !still.some((h) => h.pick.n === p.n));
  const got = await pool(3, todo, async (p): Promise<Source | string> => {
    if (!(AREAS as readonly string[]).includes(p.area) || !KINDS.includes(p.stage) || !["online", "world"].includes(p.half)) return "half, stage or area isn't one of the allowed words";
    if (!(p.year > 0)) return "no year";
    const topic = all.find((l) => l.id === p.lead)?.topic;
    if (old.some((o) => sameSubject(o, { subject: p.subject, urls: topic?.finds.map((f) => f.url) || [] }))) return "asked before";
    if (p.urls?.length) {
      const ev = await byHand(p);
      if (typeof ev === "string") return ev;
      return { pick: p, ev: { ...ev, img: (await shows(topic?.finds.find((f) => f.img)?.img)) || ev.img } };
    }
    if (!topic) return "no lead with that id, and no urls";
    const j: Judged = { ...topic, words: new Set(), subject: p.subject, half: p.half, stage: p.stage, area: p.area, wow: 4, play: 4, share: 4, before: [] };
    const ev = await Promise.race([evidence(j, finds, PASSAGE).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 60_000).unref())]);
    if (ev && isTalk(ev.a.host)) return `only ${ev.b.url} and a post: find one more real page and give both in urls`;
    return ev ? { pick: p, ev } : "no second source found: look for one yourself and give both pages in urls";
  });
  const good = got.filter((g): g is Source => Boolean(g) && typeof g !== "string");
  await store("sources.json", [...still, ...good]);
  for (const { pick: p, ev } of good) console.info(`\n######## ${p.n}. ${p.subject} (${p.half})\n--- SOURCE A ${ev.a.url}\n${ev.a.text}\n--- SOURCE B ${ev.b.url}\n${ev.b.text}`);
  console.info("\n######## nothing to go on");
  todo.forEach((p, i) => typeof got[i] !== "object" || !got[i] ? console.info(`${p.n}. ${p.subject}: ${got[i] || "failed"}`) : 0);
}

const words = (s: string) => s.trim().split(/\s+/).length;

/** What code can see wrong with one question. */
function wrong(d: Written, s: Source | undefined, finds: Topic["finds"]): string[] {
  if (!s) return ["no sources were read for this number"];
  const out: string[] = [];
  const first = flaw(d, s.ev);
  const banned = `${d.prompt} ${d.answer} ${d.wrong1} ${d.wrong2} ${d.wrong3} ${d.reveal}`;
  if (first) out.push(first === "not for a light game" ? `${first}: "${(banned.match(SKIP) || banned.match(POLITICS))?.[0]}"` : first);
  if (!Object.keys(SHAPES).includes(d.format)) out.push("no such shape");
  if (d.prompt.length > 170) out.push(`question is ${d.prompt.length} characters, 170 is the most`);
  if (d.reveal.length > 220) out.push(`reveal is ${d.reveal.length} characters, 220 is the most`);
  if (!quoted(d.quote2 || "", s.ev.b.text, 5)) out.push("quote2 isn't in source B word for word");
  const opts = [d.answer, d.wrong1, d.wrong2, d.wrong3];
  if (opts.some((o) => words(o) > 9 || words(o) < 2)) out.push("an option isn't 2 to 9 words long");
  const n = opts.map((o) => o.length);
  if (n[0] > Math.max(...n.slice(1)) * 1.25) out.push("the right option is clearly the longest");
  if (/[—–!]|\b(weird|quirky|bizarre|viral|surprising(ly)?)\b/i.test(`${d.prompt} ${opts.join(" ")} ${d.reveal}`)) out.push("dash, exclamation mark, or a word that says it's odd instead of showing it");
  if (!(d.fun >= 1 && d.fun <= 5)) out.push("no mark for fun");
  const age = (Date.parse(today) - Date.parse(finds.map((f) => f.date).filter(Boolean).sort().pop() || "2000-01-01")) / 86400e3;
  if ((s.pick.stage === "breaking" && age > 10) || (s.pick.stage === "rising" && age > 45)) out.push(`called ${s.pick.stage}, but the lead isn't that recent`);
  return out;
}

async function passed(show: boolean): Promise<Banked[]> {
  const drafts = await load<Written[]>("drafts.json");
  const sources = await load<Source[]>("sources.json");
  const all = await load<Lead[]>("leads.json");
  const r = rng(`weekly:deal:${today}`);
  const out: Banked[] = [];
  for (const d of drafts) {
    const s = sources.find((x) => x.pick.n === d.n);
    const finds = all.find((l) => l.id === s?.pick.lead)?.topic.finds || [];
    const bad = wrong(d, s, finds);
    if (s && out.some((b) => sameSubject({ subject: b.subject, urls: [] }, { subject: s.pick.subject, urls: [] }))) bad.push("two questions about one subject");
    if (show && bad.length) console.info(`${d.n}. ${s?.pick.subject || "?"}: ${bad.join("; ")}`);
    if (bad.length || !s) continue;
    const { pick: p, ev } = s;
    const j: Judged = { finds, hosts: [], side: p.half, niche: false, signals: [], words: new Set(), score: 0, subject: p.subject, half: p.half, stage: p.stage, area: p.area, wow: d.fun, play: 4, share: d.fun, before: [] };
    const b = pack(j, d, ev, deal(d, r), d.fun, today);
    out.push({ ...b, urls: [...new Set([ev.a.url, ev.b.url, ...b.urls])].slice(0, 5) });
  }
  return out;
}

const count = (xs: string[]) => xs.reduce<Record<string, number>>((a, x) => ({ ...a, [x]: (a[x] || 0) + 1 }), {});
const tally = (xs: string[]) => Object.entries(count(xs)).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(", ");

async function check(show = true): Promise<Banked[]> {
  const ok = await passed(show);
  const longest = ok.filter((b) => b.q.opts.every((o, i) => i === b.q.answer || o.t.length < b.q.opts[b.q.answer].t.length)).length;
  console.info(`\n${ok.length} pass. ${tally(ok.map((b) => b.half))}\nshapes: ${tally(ok.map((b) => b.q.f as Format))}\nareas: ${tally(ok.map((b) => b.area))}\nstages: ${tally(ok.map((b) => b.stage))}\nfirst sources: ${tally(ok.map((b) => b.hosts[0]))}\nthe right option is the longest in ${longest} of ${ok.length} (chance would be about a quarter)`);
  const over = (what: string, xs: string[], most: number) => {
    for (const [k, n] of Object.entries(count(xs))) if (n > most) console.info(`too many: ${n} ${what} ${k}, ${most} is the most`);
  };
  const at = most(ok.length);
  over("with the shape", ok.map((b) => b.q.f as string), at.shape);
  over("starting from", ok.map((b) => b.hosts[0]), at.source);
  over("about", ok.map((b) => b.area), at.area);
  const picks = (await load<Source[]>("sources.json")).map((s) => s.pick);
  const online = ok.filter((b) => b.half === "online");
  const recent = online.filter((b) => (picks.find((p) => p.subject === b.subject)?.year || 0) >= Number(today.slice(0, 4)) - 1).length;
  console.info(`${recent} of ${online.length} internet questions are about the last two years${recent < online.length * RECENT ? `: too few, at least ${Math.ceil(online.length * RECENT)} should be` : ""}`);
  console.info(`${ok.filter((b) => b.q.img).length} of ${ok.length} have a picture`);
  return ok;
}

async function blind() {
  for (const [i, b] of shuffle(rng(`weekly:blind:${today}`), await passed(false)).entries()) console.info(`\n${i + 1}. ${b.q.clue || b.q.prompt}\n${b.q.opts.map((o, k) => `   ${"ABCD"[k]}. ${o.t}`).join("\n")}`);
}

async function save() {
  const ok = (await check()).filter((b) => sound(b) || console.info(`${b.subject}: the build wouldn't take this one`));
  const name = process.argv[3]?.replace(/[^a-z0-9-]/g, "");
  await mkdir(INBOX, { recursive: true });
  const file = name ? new URL(`week-${name}.json`, KEPT) : new URL(`${today}.json`, INBOX);
  await writeFile(file, JSON.stringify(ok, null, 1));
  console.info(`saved ${ok.length} to ${file.pathname.split("/").slice(-4).join("/")}`);
}

const step = { stock: left, leads, read, check, blind, save }[process.argv[2] as "leads"];
if (!step) {
  console.error("say which step: stock, leads, read, check, blind or save");
  process.exit(1);
}
await step();
process.exit(0);
