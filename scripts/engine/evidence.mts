// Two sources for every question: the piece that brought the subject up, and a second, separate
// site that says the same. Social sites can start a question, but they never settle one.

import { preview } from "../feed.mts";
import { UA, get, query, wikiLink } from "../lib.mts";
import { article, citedBy, grab, hostOf } from "./net.mts";
import { wordsOf, type Find } from "./find.mts";
import type { Judged } from "./judge.mts";

export type Proof = { text: string; url: string; host: string; name: string };
export type Evidence = { a: Proof; b: Proof; img?: string };

const TALK = /(^|\.)(lemmy\.\w+|reddit\.com|redd\.it|x\.com|twitter\.com|tiktok\.com|instagram\.com|facebook\.com|threads\.net|pinterest\.\w+|tumblr\.com|quora\.com|medium\.com|youtube\.com|youtu\.be|bsky\.app|discord\.\w+|4chan\.org|fandom\.com)$/;
export const isTalk = (host: string) => TALK.test(host);

/** Who runs it: "trending.knowyourmeme.com" and "knowyourmeme.com" are one voice, not two. */
export const ownerOf = (host: string) => host.split(".").slice(/\.(co|com|org|net|ac|gov|edu)\.\w\w$/.test(host) ? -3 : -2).join(".");
/** A page that's there to sell something doesn't settle anything. */
export const sells = (url: string) => /\/(products?|shop|store|cart|price|prices|pricing|buy|collections|dp)(\/|$|\?)|^https?:\/\/(shop|store)\./i.test(url);

/** Does this text really talk about the subject, not just share a word with it? */
export function speaksOf(text: string, subject: string): boolean {
  const want = [...new Set(wordsOf(subject))];
  if (!want.length) return text.toLowerCase().includes(subject.toLowerCase());
  const has = new Set(wordsOf(text));
  const hits = want.filter((w) => has.has(w)).length;
  return want.length <= 2 ? hits === want.length : hits / want.length >= 0.6;
}

/** Do the subject's words turn up side by side, the way they would if the page were about it? */
export function near(text: string, subject: string, within = 9): boolean {
  const want = new Set(wordsOf(subject));
  if (want.size < 2) return speaksOf(text, subject);
  const need = Math.max(2, Math.ceil(want.size * 0.6));
  const words = text.toLowerCase().split(/\s+/).map((w) => wordsOf(w)[0] || "");
  for (let i = 0; i < words.length; i++) {
    if (!want.has(words[i])) continue;
    if (new Set(words.slice(i, i + within).filter((w) => want.has(w))).size >= need) return true;
  }
  return false;
}

/** Is the page's name made only of the subject's words? One extra ("Nexus: The Jupiter Incident") and it may be something else. */
function namedAfter(url: string, subject: string): boolean {
  const own = new Set(wordsOf(subject));
  const called = wordsOf(decodeURIComponent(url.split(/[?#]/)[0].split("/").filter(Boolean).pop() || "").replace(/\([^)]*\)/g, "").replace(/[_-]+/g, " "));
  return called.length > 0 && called.every((w) => own.has(w));
}

/** "huss slang" is filed under "huss", and "the ick" under "ick" on some sites. */
export const plainName = (subject: string) => subject.replace(/^(the|a|an) /i, "").replace(/ (slang|memes?|trend|aesthetic|challenge|craze|phenomenon|videos?)$/i, "").trim() || subject;

// Words any two pages share, whatever they're about.
const COMMON = new Set(
  wordsOf(
    "about above across actually again almost along already although always among another around asked became because become becoming began begin being believe better between black brought build called cannot certain change children close common company considered continue could country create created creating currently despite different during early either enough especially event every everyone example family final finally first follow following format found friend front general given great group growing having history house however human image include included including inspired instead known large largest later least leave little local longer looking major making many maybe media million modern month more mostly moving music named nearly needed never number often online opening original originally other outside party people perhaps person place platform played point popular possible present probably process produce product project provide provided public published quite rather reach really release released report right second series several short should shown similar simple simply since single small social someone something sometime sometimes special spread stage start started state still stock story style support taken taking tell their there these thing think third those though thought three through together toward tradition turned under united until usual usually using version video want water website week where whether which while white whole within without woman women world would write writing wrote year young",
  ),
);

/** Is this page about the same thing as the first one? A shared name isn't enough; the story has to match. */
export function sameStory(first: string, second: string, subject: string, url = ""): boolean {
  if (/\bmay (also )?refer to\b/i.test(second.slice(0, 300)) || !near(second, subject)) return false;
  const own = new Set(wordsOf(subject));
  const words = (s: string) => new Set(wordsOf(s).filter((w) => w.length >= 5 && !own.has(w) && !COMMON.has(w)));
  // Judged on what the AI will be shown, not on everything two long pages happen to share.
  const a = words(passage(first, subject));
  const b = words(passage(second, subject));
  const both = [...a].filter((w) => b.has(w)).length;
  // A page named after the subject ("Vegetable_Lamb_of_Tartary") needs less to back it up.
  return namedAfter(url, subject) ? both >= (a.size < 40 ? 2 : 3) : both >= Math.max(5, Math.round(a.size * 0.07));
}

/** The part of a long article that's about the subject: its opening plus the paragraphs that name it. */
export function passage(text: string, subject: string, max = 2300): string {
  const want = new Set(wordsOf(subject));
  // A page that is one huge paragraph would never fit whole, so long ones are cut at sentences.
  const parts = text.split(/\n+/).filter(Boolean).flatMap((p, i) => (i && p.length > max * 0.4 ? p.match(new RegExp(`[^]{1,${Math.round(max * 0.3)}}(?:(?<=[.!?]["”’)]?)\\s|$)`, "g")) || [p] : [p]));
  if (!parts.length) return "";
  // The opening says what it is, so it always goes in. A long one is split at a sentence, and
  // its second half has to earn its place like any other paragraph.
  if (parts[0].length > max * 0.5) {
    const head = parts[0].slice(0, max * 0.5).replace(/(?<=[.!?]["”’)]?)\s[^.!?]*$/, "");
    parts.splice(0, 1, head, parts[0].slice(head.length).trim());
  }
  const scored = parts.map((p, i) => ({ p, i, s: wordsOf(p).filter((w) => want.has(w)).length / Math.sqrt(p.length / 200 + 1) + (i === 1 ? 1 : 0) }));
  const take = new Set<number>([0]);
  let size = parts[0].length;
  for (const x of scored.slice(1).sort((a, b) => b.s - a.s)) {
    if (size + x.p.length > max) continue;
    take.add(x.i);
    size += x.p.length;
    if (size >= max * 0.85) break;
  }
  return parts.filter((_, i) => take.has(i)).join("\n").slice(0, max + 200);
}

/** Slang rarely has an encyclopedia page, but Wiktionary often defines it. */
async function wiktionary(subject: string): Promise<Proof | null> {
  if (subject.split(" ").length > 3) return null;
  const word = plainName(subject).toLowerCase();
  const j = await get(`https://en.wiktionary.org/w/api.php?${new URLSearchParams({ action: "query", prop: "extracts", explaintext: "1", exsectionformat: "plain", titles: word, redirects: "1", format: "json", formatversion: "2" })}`).catch(() => null);
  const text = String(j?.query?.pages?.[0]?.extract || "");
  return /\bEnglish\b/.test(text) ? { text: text.slice(0, 5000), url: `https://en.wiktionary.org/wiki/${encodeURIComponent(word.replace(/ /g, "_"))}`, host: "wiktionary.org", name: "Wiktionary" } : null;
}

/** Know Your Meme researches most memes, and allows its pages to be read. */
async function knowYourMeme(subject: string): Promise<Proof | null> {
  const slug = (s: string) => s.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  for (const s of new Set([slug(subject), slug(plainName(subject))])) {
    const p = s ? await read(`https://knowyourmeme.com/memes/${s}`, "Know Your Meme", subject).catch(() => null) : null;
    if (p) return p;
  }
  return null;
}

async function wikipedia(subject: string): Promise<Proof[]> {
  const s = await get(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ action: "query", list: "search", srsearch: subject, srlimit: "3", srprop: "", format: "json", formatversion: "2" })}`).catch(() => null);
  const titles = ((s?.query?.search || []) as any[]).map((x) => String(x.title)).filter((t) => !/^(List of|\d{4} )/.test(t));
  if (!titles.length) return [];
  const out: Proof[] = [];
  for (const t of titles) {
    const [p] = await query({ prop: "extracts", explaintext: "1", exsectionformat: "plain", titles: t }, 1).catch(() => []);
    const text = String(p?.extract || "").slice(0, 12_000);
    if (text.length > 200 && near(`${t}. ${text}`, subject)) out.push({ text, url: wikiLink(t), host: "wikipedia.org", name: "Wikipedia" });
  }
  return out;
}

/** Pages other people linked to about it: two open search engines, neither of them a social feed. */
async function elsewhere(subject: string): Promise<string[]> {
  const q = encodeURIComponent(subject);
  // One quick try each: a search engine that's busy is not worth waiting for.
  const json = async (u: string) => JSON.parse((await grab(u, 1, 9000)) || "{}");
  const [hn, small] = await Promise.all([
    json(`https://hn.algolia.com/api/v1/search?query=${q}&tags=story&hitsPerPage=6`).catch(() => null),
    json(`https://api.marginalia.nu/public/search/${q}?count=6`).catch(() => null),
  ]);
  return [...((hn?.hits || []) as any[]).filter((h) => h.url && speaksOf(String(h.title), subject)).map((h) => String(h.url)), ...((small?.results || []) as any[]).filter((x) => speaksOf(`${x.title} ${x.description}`, subject)).map((x) => String(x.url))].filter((u) => /^https?:/.test(u));
}

/** The pages a Wikipedia article itself relies on. */
async function references(url: string): Promise<string[]> {
  const title = decodeURIComponent(url.split("/wiki/")[1] || "").replace(/_/g, " ");
  if (!title) return [];
  const pages = await query({ prop: "extlinks", ellimit: "60", titles: title }, 1).catch(() => []);
  return ((pages[0]?.extlinks || []) as any[]).map((x) => String(x.url || x["*"] || "")).filter((u) => /^https?:/.test(u) && !/(archive\.(org|is|today)|doi\.org|worldcat|books\.google|jstor\.org|wikidata|\.pdf($|\?))/i.test(u));
}

async function read(url: string, name: string, subject: string): Promise<Proof | null> {
  const text = await article(url);
  return text && near(text, subject) ? { text, url, host: hostOf(url), name } : null;
}

/** Some sites block their pictures on other pages. Ask the way a visitor's browser would, and only keep one that loads. */
export async function shows(img?: string): Promise<string | undefined> {
  if (!img || !/^https:/.test(img)) return undefined;
  const r = await fetch(img, { headers: { "User-Agent": UA, Accept: "image/*" }, referrerPolicy: "no-referrer", signal: AbortSignal.timeout(12_000) }).catch(() => null);
  await r?.body?.cancel().catch(() => {});
  return r?.ok && /^image\//.test(r.headers.get("content-type") || "") ? img : undefined;
}

/** Links whose address names the subject first, one per site. */
export function likeliest(urls: string[], subject: string, max: number): string[] {
  const want = [...new Set(wordsOf(plainName(subject)))];
  const seen = new Set<string>();
  const hits = (u: string) => want.filter((w) => u.toLowerCase().includes(w)).length;
  return urls
    .map((u, i) => ({ u, i, n: hits(u) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.u)
    .filter((u) => !seen.has(hostOf(u)) && seen.add(hostOf(u)))
    .slice(0, max);
}

/** `all` is everything found today: a passing mention elsewhere is often the best second source. */
export async function evidence(j: Judged, all: Find[] = [], max?: number): Promise<Evidence | null> {
  let a: Proof | null = null;
  for (const f of j.finds.slice(0, 3)) {
    const text = f.host === "wikipedia.org" ? (await wikipedia(f.title).catch(() => []))[0]?.text : await article(f.url);
    if (text || f.text.length >= 180) {
      a = { text: text && speaksOf(text, j.subject) ? text : f.text, url: f.url, host: f.host, name: f.source };
      break;
    }
  }
  // A post, a video or a blurb of a sentence or two can't carry a question. If the subject has a
  // page of its own, start from that and check it against the pages it cites.
  if (!a || a.text.length < 500 || isTalk(a.host)) {
    const own = new Set(wordsOf(j.subject));
    const words = new Set(wordsOf(j.finds.map((f) => `${f.title} ${f.text}`).join(" ")).filter((w) => w.length >= 5 && !own.has(w) && !COMMON.has(w)));
    const about = (p: Proof) => wordsOf(p.text).some((w) => words.has(w));
    const page = (await wikipedia(j.subject)).find((p) => namedAfter(p.url, j.subject) && about(p)) || (j.half === "online" ? await knowYourMeme(j.subject) : null);
    if (page && about(page)) a = page;
  }
  if (!a) return null;
  const first = a;
  const second = async (): Promise<Proof | null> => {
    const ok = (host: string) => host && ownerOf(host) !== ownerOf(first.host) && !isTalk(host);
    const same = (p: Proof | null | undefined): p is Proof => Boolean(p && sameStory(first.text, p.text, j.subject, p.url));
    // Another site that brought it up this week.
    const also = all.filter((f) => !j.finds.includes(f) && ok(f.host) && near(`${f.title}. ${f.text}`, j.subject)).slice(0, 3);
    for (const f of [...j.finds, ...also]) if (ok(f.host)) {
      const p = await read(f.url, f.source, j.subject);
      if (same(p)) return p;
    }
    if (j.half === "online" && first.host !== "knowyourmeme.com") {
      const k = await knowYourMeme(j.subject);
      if (same(k)) return k;
    }
    if (first.host !== "wikipedia.org") {
      const w = (await wikipedia(j.subject)).find(same);
      if (w) return w;
      const d = await wiktionary(j.subject);
      if (d && near(first.text, j.subject) && wordsOf(d.text).filter((x) => x.length >= 5 && new Set(wordsOf(first.text)).has(x)).length >= 3) return d;
    }
    // Eight different sites at once; the first in the list that tells the same story wins. First
    // the pages this one links to, then whatever two small search engines know.
    const tryAll = async (urls: string[]) => {
      const got = await Promise.all(likeliest(urls.filter((u) => ok(hostOf(u)) && !sells(u)), j.subject, 8).map((u) => read(u, hostOf(u), j.subject).catch(() => null)));
      return got.find(same) || null;
    };
    return (await tryAll([...(first.host === "wikipedia.org" ? await references(first.url) : citedBy(first.url)), ...j.finds.flatMap((f) => citedBy(f.url))])) || (await tryAll(await elsewhere(j.subject)));
  };
  const b = await second();
  if (!b) return null;
  let img = await shows(j.finds.find((f) => f.img)?.img);
  for (const p of [first, b]) if (!img) img = await shows((await preview(p.url).catch(() => null))?.img);
  return { a: { ...a, text: passage(a.text, j.subject, max) }, b: { ...b, text: passage(b.text, j.subject, max) }, img };
}
