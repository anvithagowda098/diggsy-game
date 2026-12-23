// Shared by the daily build scripts: polite fetching, seeded randomness and text clean-up.

import { calm, okay } from "../src/filters.ts";
export { calm, okay };

// Wikimedia asks every client for a descriptive User-Agent with a contact.
export const CONTACT =
  process.env.DIGGSY_CONTACT ||
  (process.env.GITHUB_REPOSITORY ? `${process.env.GITHUB_SERVER_URL || "https://github.com"}/${process.env.GITHUB_REPOSITORY}` : "https://github.com/anvithagowda098/diggsy-game");
export const UA = `DiggsyGame/0.5 (daily curiosity game; ${CONTACT})`;


// ---------- small helpers ----------

export const istToday = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const addDays = (date: string, k: number) => new Date(Date.parse(`${date}T00:00:00Z`) + k * 86400e3).toISOString().slice(0, 10);
// "Dr.", "c. 1900", "i.e.", "J. K.": a full stop that doesn't end a sentence.
const NOT_AN_END = /(?:^|[\s(“"])(?:Mr|Mrs|Ms|Dr|St|Jr|Sr|Prof|Gen|Sgt|Mt|vs|etc|approx|No|Vol|Inc|Ltd|Co|ca|c|i\.e|e\.g|a\.k\.a|U\.S|U\.K|[A-Z])\.$/;
export const firstSentences = (s: string, max = 220) => {
  // Split after . ! ? only when a new sentence starts, so "K3.1" and "3.5 billion" stay whole.
  const parts: string[] = [];
  for (const p of s.trim().split(/(?<=[.!?…]["”’)]?)\s+(?=["“‘(]?[A-Z0-9])/)) {
    if (parts.length && NOT_AN_END.test(parts[parts.length - 1])) parts[parts.length - 1] += ` ${p}`;
    else parts.push(p);
  }
  let out = "";
  for (const p of parts) {
    if ((out + " " + p).length > max && out) break;
    out = out ? `${out} ${p}` : p;
  }
  if (out.length <= max + 60) return out;
  // One very long sentence: stop where a clause ends, not mid-thought.
  const head = out.slice(0, max);
  const at = Math.max(...[", ", "; ", " — ", " – ", " ("].map((x) => head.lastIndexOf(x)));
  return at > max * 0.45 ? `${head.slice(0, at)}.` : `${head.replace(/\s+\S*$/, "")}…`;
};
export const shortTitle = (t: string) => t.replace(/\s*\([^)]*\)\s*$/, "");
// Leaves eBay and iPhone alone.
export const cap = (s: string) => (/^[a-z][A-Z]/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1));
export const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&[lr]squo;/g, "'")
    .replace(/&[lr]dquo;/g, '"')
    .replace(/&hellip;/g, "…")
    .replace(/&[mn]dash;/g, "–")
    .replace(/\s+/g, " ")
    .replace(/\[\s*(\d+|[a-z]|note \d+|nb \d+|citation needed)\s*\]/gi, "") // Wikipedia footnote marks
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:!?)])/g, "$1")
    .replace(/(\w) (['’]s?)(?=\s|$|[,.;:!?])/g, "$1$2") // "ADR 's" (a link's end) to "ADR's"
    .replace(/\(\s+/g, "(")
    .trim();
// Players get clean text: no emoji, no :shortcodes:, and no scripts most of them can't read.
export const noEmoji = (s: string) => s.replace(/:[a-z0-9_+-]+:/g, "").replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();
export const NOT_LATIN = /[Ѐ-ӿ֐-ۿऀ-෿฀-໿぀-ヿ㐀-鿿가-힯]/;
export const wikiLink = (title: string) => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;

export function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353), (h = (h << 13) | (h >>> 19));
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
export type Rand = ReturnType<typeof rng>;
export const pick = <T,>(r: Rand, a: T[]) => a[Math.floor(r() * a.length)];
export const shuffle = <T,>(r: Rand, a: T[]) => {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
export const between = (r: Rand, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
export const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

/**
 * Runs a fetch and reads its body within `ms`, or rejects. A plain timer, not AbortSignal.timeout:
 * on Windows that one was seen never firing, leaving a stalled socket waiting for an hour.
 */
export function within<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => {
      stop.abort();
      no(new Error(`timed out after ${ms / 1000}s`));
    }, ms);
  });
  return Promise.race([run(stop.signal), late]).finally(() => clearTimeout(timer));
}

// Rate limits dislike bursts: space calls out, honour Retry-After.
let lastCall = 0;
export const GAP_MS = 200;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function request(url: string, init: RequestInit = {}, tries = 5): Promise<any> {
  for (let i = 1; ; i++) {
    const wait = lastCall + GAP_MS - Date.now();
    lastCall = Math.max(Date.now(), lastCall + GAP_MS);
    if (wait > 0) await sleep(wait);
    try {
      const out = await within(25_000, async (signal) => {
        const res = await fetch(url, { ...init, headers: { "User-Agent": UA, "Api-User-Agent": UA, ...(init.headers || {}) }, signal });
        if (res.status === 404) return { done: true, v: null };
        if ((res.status === 429 || res.status >= 500) && i < tries) return { done: false, wait: Number(res.headers.get("retry-after")) || 2 * i };
        if (!res.ok) throw new Error(`${res.status} ${url}`);
        return { done: true, v: await res.json() };
      });
      if (out.done) return out.v;
      await sleep(Math.min(out.wait || 2, 30) * 1000 + 250);
      continue;
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(1000 * i);
    }
  }
}
// Some things are asked for twice; fetch each URL once.
export const memo = new Map<string, Promise<any>>();
export const get = (url: string) => {
  if (!memo.has(url)) memo.set(url, request(url));
  return memo.get(url)!;
};

/** Wikipedia's Action API, following `continue` until done and merging each page's parts. */
export async function query(params: Record<string, string>, maxCalls = 40): Promise<any[]> {
  const pages = new Map<string, any>();
  let cont: Record<string, string> = {};
  for (let calls = 0; calls < maxCalls; calls++) {
    const qs = new URLSearchParams({ action: "query", format: "json", formatversion: "2", redirects: "1", ...params, ...cont });
    const j = await get(`https://en.wikipedia.org/w/api.php?${qs}`);
    for (const p of j?.query?.pages || []) {
      const o = pages.get(p.title) || {};
      pages.set(p.title, { ...o, ...p, pageviews: { ...(o.pageviews || {}), ...(p.pageviews || {}) } });
    }
    if (!j?.continue) break;
    cont = j.continue;
  }
  return [...pages.values()];
}

export async function attempt<T>(name: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    console.warn(`  ${name} unavailable: ${(e as Error).message}`);
    return null;
  }
}

/** Plain text (RSS, HTML pages), with the same politeness as request(). */
export async function text(url: string, init: RequestInit = {}, ms = 20_000): Promise<string | null> {
  try {
    return await within(ms, async (signal) => {
      const res = await fetch(url, { ...init, headers: { "User-Agent": UA, Accept: "*/*", ...(init.headers || {}) }, signal, redirect: "follow" });
      return res.ok ? await res.text() : null;
    });
  } catch {
    return null;
  }
}

// ---------- Wikipedia pages ----------
export type Wiki = { title: string; description: string; extract: string; link: string; views: number; img?: string; group?: string };

export const fromPage = (p: any): Wiki => ({
  title: String(p.title),
  description: String(p.description || ""),
  extract: String(p.extract || ""),
  link: wikiLink(String(p.title)),
  views: Object.values(p.pageviews || {}).reduce((a: number, b) => a + (Number(b) || 0), 0),
  img: p.thumbnail?.source,
});

export async function wikiDetails(titles: string[]): Promise<Wiki[]> {
  const out: Wiki[] = [];
  for (const group of chunks(titles, 20)) {
    const pages = await query(
      { prop: "extracts|pageimages|description", exintro: "1", explaintext: "1", exsentences: "3", exlimit: "20", piprop: "thumbnail", pithumbsize: "500", titles: group.join("|") },
      4,
    ).catch(() => []);
    for (const p of pages) if (!p.missing && p.extract) out.push(fromPage(p));
  }
  return out;
}

export const viewsParams = { prop: "pageviews|pageimages|description|extracts", pvipdays: "30", piprop: "thumbnail", pithumbsize: "500", exintro: "1", explaintext: "1", exsentences: "2", exlimit: "20" };

