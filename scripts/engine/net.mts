// Polite fetching for the content engine: a few sites at a time, robots.txt respected for
// article pages, one retry for slow sites, and nothing that pretends to be a browser.

import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { decode, sleep, text } from "../lib.mts";
import { clean } from "../feed.mts";

/** Run `fn` over a list, `n` at a time, keeping the order. One failure never stops the rest. */
export async function pool<T, R>(n: number, items: T[], fn: (x: T, i: number) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array(items.length).fill(null);
  let next = 0;
  const work = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i).catch(() => null);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, work));
  return out;
}

// For development: with DIGGSY_CACHE set to a folder, pages are kept there and read back.
const CACHE = process.env.DIGGSY_CACHE;
export const cacheName = (url: string) => createHash("sha1").update(url).digest("hex");

export async function grab(url: string, tries = 2, ms = 30_000): Promise<string | null> {
  const file = CACHE && `${CACHE}/${cacheName(url)}`;
  if (file) {
    const kept = await readFile(file, "utf8").catch(() => null);
    if (kept !== null) return kept || null;
    if (process.env.DIGGSY_OFFLINE) return null;
  }
  for (let i = 1; i <= tries; i++) {
    const got = await text(url, {}, ms);
    if (got) {
      if (file) await mkdir(CACHE!, { recursive: true }).then(() => writeFile(file, got));
      return got;
    }
    if (i < tries) await sleep(1500);
  }
  return null;
}

export const hostOf = (u: string) => {
  try {
    return new URL(u).host.replace(/^(www|m|amp|en|feeds?|blog)\./, "").toLowerCase();
  } catch {
    return "";
  }
};

// ---------- robots.txt ----------

type Rule = { allow: boolean; path: string };
const rules = new Map<string, Promise<Rule[]>>();

/** The rules a site sets for every robot ("User-agent: *"). */
export function parseRobots(txt: string): Rule[] {
  const out: Rule[] = [];
  let mine = false;
  let inAgents = false;
  for (const raw of txt.split(/\r?\n/)) {
    const m = raw.replace(/#.*/, "").match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === "user-agent") {
      if (!inAgents) mine = false;
      inAgents = true;
      if (m[2] === "*") mine = true;
      continue;
    }
    inAgents = false;
    if (mine && m[2]) out.push({ allow: key === "allow", path: m[2] });
  }
  return out;
}

/** The longest rule that matches decides, as robots.txt works. */
export function permits(list: Rule[], path: string): boolean {
  let best: Rule | null = null;
  for (const r of list) {
    const re = new RegExp(`^${r.path.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$$/, "$$").replace(/\$(?!$)/g, "\\$")}`);
    if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return best ? best.allow : true;
}

export async function allowed(url: string): Promise<boolean> {
  try {
    const u = new URL(url);
    if (!rules.has(u.origin)) rules.set(u.origin, grab(`${u.origin}/robots.txt`, 1, 10_000).then((t) => (t && !/<html/i.test(t) ? parseRobots(t) : [])));
    return permits(await rules.get(u.origin)!, u.pathname + u.search);
  } catch {
    return false;
  }
}

// ---------- an article's own words ----------

const JUNK = /\b(cookies?|subscribe|newsletter|sign up|log in|all rights reserved|advertis\w*|affiliate|commission|privacy policy|terms of (use|service)|getty images|photo(graph)? by|image credit|click here|share this|follow us|read more:)\b|^PROTIP|^Related Explainer/i;

/** The paragraphs of an article, cleaned: no menus, captions, plugs or scripts. */
export function paragraphs(html: string): string[] {
  const body = html.replace(/<(script|style|noscript|svg|form|nav|footer|aside|figure|header)\b[\s\S]*?<\/\1>/gi, " ");
  const main = body.match(/<article\b[\s\S]*<\/article>/i)?.[0] || body.match(/<main\b[\s\S]*<\/main>/i)?.[0] || body;
  const seen = new Set<string>();
  return [...main.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((m) => clean(decode(m[1].replace(/<[^>]+>/g, ""))).replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 60 && !(p.length < 220 && JUNK.test(p)) && !seen.has(p) && seen.add(p));
}

/** The other sites an article links to in its text: where it got the story. */
export function outbound(html: string, from: string): string[] {
  const body = html.replace(/<(script|style|noscript|svg|form|nav|footer|aside|header)\b[\s\S]*?<\/\1>/gi, " ");
  const main = body.match(/<article\b[\s\S]*<\/article>/i)?.[0] || body.match(/<main\b[\s\S]*<\/main>/i)?.[0] || body;
  const seen = new Set<string>();
  return [...main.matchAll(/<a\b[^>]*\bhref=["'](https?:\/\/[^"'#]+)/gi)]
    .map((m) => decode(m[1]))
    .filter((u) => {
      const host = hostOf(u);
      const page = u.replace(/^https?:\/\/[^/]+\/?/, "");
      return host && host !== hostOf(from) && page.length > 3 && !/\.(jpe?g|png|gif|webp|pdf|mp[34])($|\?)/i.test(u) && !/(^|\.)(amazon|amzn|ebay|etsy|apple|spotify|patreon|google|bit|geni|archive|substack|mailchimp|shopify)\.|share|intent\/|affiliate/i.test(`${host}/${page.slice(0, 40)}`) && !seen.has(u) && seen.add(u);
    })
    .slice(0, 40);
}
const cited = new Map<string, string[]>();
/** What a page that was read earlier links to. */
export const citedBy = (url: string) => cited.get(url) || [];

/** An article's text, if the site lets robots read that page. */
export async function article(url: string): Promise<string | null> {
  if (!(await allowed(url))) return null;
  const html = await grab(url, 1, 20_000);
  if (!html) return null;
  cited.set(url, outbound(html, url));
  const text = paragraphs(html).join("\n");
  return text.length >= 200 ? text.slice(0, 20_000) : null;
}
