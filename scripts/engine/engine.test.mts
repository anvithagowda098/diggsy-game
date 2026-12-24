// `npm test`: the promises the engine makes, checked without the internet or a real AI.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import type { Dig, Quiz } from "../../src/types.ts";
import { rng } from "../lib.mts";
import { buildDig, daysToBuild, dropOf } from "../dig.mts";
import { splitDigs } from "../pages.mts";
import { LIMIT, ask, fits, left } from "./ai.mts";
import { choose, onlineShare, published, release, RESERVE, sound, spend, stock, takeIn, wanted } from "./bank.mts";
import { group, type Find } from "./find.mts";
import { learnDigs, mayAsk, notice, recall, sameSubject, type Memory } from "./memory.mts";
import { parseRobots, permits, outbound } from "./net.mts";
import { GOOD } from "./voice.mts";
import { flaw, quoted, type Banked, type Draft } from "./write.mts";
import { likeliest, near, ownerOf, passage, plainName, sameStory, sells, type Evidence } from "./evidence.mts";

// The real allowance file is put back afterwards.
const LEDGER = new URL("../../data/engine/ai-usage.json", import.meta.url);
let kept: string | null = null;
const realFetch = globalThis.fetch;
const realKey = process.env.GROQ_API_KEY;
before(async () => {
  kept = existsSync(LEDGER) ? await readFile(LEDGER, "utf8") : null;
  if (kept !== null) await rm(LEDGER);
});
after(async () => {
  globalThis.fetch = realFetch;
  if (realKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = realKey;
  if (kept !== null) await writeFile(LEDGER, kept);
  else await rm(LEDGER, { force: true });
});

test("the AI is never asked more than the cap, whatever happens", async () => {
  process.env.GROQ_API_KEY = "test";
  Object.assign(LIMIT, { gapMs: 0, tokensPerMinute: Infinity });
  const calls: Record<string, number> = {};
  const reply = (status: number, headers: Record<string, string> = {}) => new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }], usage: { total_tokens: 1000 } }), { status, headers });
  let mode = "fine";
  globalThis.fetch = (async (_: string, init: { body: string }) => {
    const model = JSON.parse(init.body).model;
    calls[model] = (calls[model] || 0) + 1;
    if (mode === "broken") return reply(500);
    if (mode === "nearly out") return reply(200, { "x-ratelimit-remaining-requests": "5" });
    return reply(200);
  }) as unknown as typeof fetch;

  for (let i = 0; i < 200; i++) await ask("writer", "s", "u", {}, 100);
  assert.equal(calls["openai/gpt-oss-120b"], LIMIT.requests);
  assert.ok(LIMIT.requests < 100 && LIMIT.tokens < 200_000);
  assert.equal(await left("writer"), 0);

  // Failed requests use the allowance too, so they count too.
  mode = "broken";
  for (let i = 0; i < 100; i++) await ask("judge", "s", "u", {}, 100);
  assert.ok(calls["openai/gpt-oss-20b"] <= LIMIT.requests);

  // Groq says it's nearly out (another project used it): stop at once.
  mode = "nearly out";
  for (let i = 0; i < 10; i++) await ask("checker", "s", "u", {}, 100);
  assert.equal(calls["qwen/qwen3.8-27b"], 1);
});

test("the token cap holds as well", () => {
  assert.ok(!fits({ requests: 3, tokens: LIMIT.tokens - 100 }, 200));
  assert.ok(fits({ requests: 3, tokens: 100 }, 200));
});

test("robots.txt decides which article pages may be read", () => {
  const r = parseRobots("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /private\nDisallow: /*?s=\nAllow: /private/open");
  assert.ok(permits(r, "/story"));
  assert.ok(!permits(r, "/private/x"));
  assert.ok(permits(r, "/private/open/x"));
  assert.ok(!permits(r, "/find?s=1"));
  assert.ok(!permits(parseRobots("User-agent: a\nUser-agent: *\nDisallow: /"), "/story"));
});

const ev: Evidence = {
  a: { text: "On New Year's Eve in Spain, people eat twelve grapes, one with each chime of the clock, for a year of luck.", url: "https://a.com/1", host: "a.com", name: "A" },
  b: { text: "The custom of eating a grape at each stroke of midnight is said to bring good luck for each month ahead.", url: "https://b.org/1", host: "b.org", name: "B" },
};
const good: Draft = { format: "scene", prompt: "It's midnight in Madrid and everyone is stuffing their face in time with a bell. What are they after?", answer: "Good luck for each month ahead", wrong1: "A cure for the hangover to come", wrong2: "First pick of the cake", wrong3: "A record for the fastest snack", reveal: "One grape goes down with each chime, twelve in all, and choking with laughter is part of the fun.", quote: "eat twelve grapes, one with each chime of the clock" };

test("quotes have to be in the source, word for word", () => {
  assert.ok(quoted("“eat twelve grapes, one with each chime”", ev.a.text));
  assert.ok(!quoted("eat thirteen grapes, one with each chime", ev.a.text));
  assert.equal(flaw(good, ev), null);
  assert.equal(flaw({ ...good, quote: "they eat a dozen grapes for luck every year" }, ev), "quote not in source");
});

test("a quote may differ in commas and quote marks, never in words", () => {
  assert.ok(quoted("the game — first made for a projector — was free", "People forget that the game, first made for a projector, was free for years."));
  assert.ok(!quoted("the game first made for a phone was free", "People forget that the game, first made for a projector, was free for years."));
  assert.ok(!quoted("one word", "one word is not enough"));
});

test("an article's own links lead to the second source", () => {
  const html = `<header><a href="https://ads.example.com/buy-now">x</a></header><article><p>As <a href="https://www.atlasobscura.com/places/lemon-pig-farm">Atlas Obscura</a> reported, see <a href="/about">us</a>, <a href="https://www.instagram.com/p/abc">a post</a>, <a href="https://amzn.to/3xyz">buy</a> or <a href="https://other.org/">home</a>. <a href="https://news.example.org/story/123">More</a>.</p></article>`;
  assert.deepEqual(outbound(html, "https://blog.example.net/pigs"), ["https://www.atlasobscura.com/places/lemon-pig-farm", "https://www.instagram.com/p/abc", "https://news.example.org/story/123"]);
  assert.deepEqual(likeliest(["https://a.com/x", "https://a.com/lemon-pig", "https://b.org/2024/why-lemon-pigs"], "lemon pig", 5), ["https://a.com/lemon-pig", "https://b.org/2024/why-lemon-pigs"]);
});

test("two addresses of one site are one voice, and shops don't count", () => {
  assert.equal(ownerOf("trending.knowyourmeme.com"), ownerOf("knowyourmeme.com"));
  assert.notEqual(ownerOf("bbc.co.uk"), ownerOf("guardian.co.uk"));
  assert.ok(sells("https://example.com/products/rolex-1601") && sells("https://shop.example.com/x"));
  assert.ok(!sells("https://example.com/2024/why-people-buy-lemon-pigs"));
});

test("exam questions and giveaways are turned down", () => {
  assert.equal(flaw({ ...good, prompt: "What year did people in Spain start eating grapes at midnight?" }, ev), "exam question");
  assert.equal(flaw({ ...good, answer: "1909", wrong1: "1890", wrong2: "1950", wrong3: "1975" }, ev), "number question");
  assert.equal(flaw({ ...good, wrong1: "good luck for each month ahead" }, ev), "options repeat");
  assert.equal(flaw({ ...good, prompt: "Why do people swallow grapes with every chime of the clock at midnight?", answer: "Swallowing grapes on each chime brings luck" }, ev), "answer in the question");
});

test("an example can't be handed back as a new question", () => {
  assert.equal(flaw({ ...good, answer: GOOD[0].right }, ev), "copied an example");
});

test("only whole, harmless, new questions get in", async () => {
  // The real bank is the best sample there is of questions that should be let in. (The first 30 were
  // written by hand, before both pages were kept.)
  const real = (JSON.parse(await readFile(new URL("../../data/engine/bank.json", import.meta.url), "utf8")) as Banked[]).filter((b) => b.urls.length > 1).map(({ used, for: _, ...b }) => b as Banked);
  assert.ok(real.length >= 20);
  assert.deepEqual(real.filter((b) => !sound(b)).map((b) => b.subject), []);
  const b = real[0];
  const bad: unknown[] = [null, {}, { ...b, q: undefined }, { ...b, half: "both" }, { ...b, used: "2026-12-24" }, { ...b, urls: [b.urls[0]] }, { ...b, urls: ["javascript:alert(1)", b.urls[0]] }];
  const q = (x: object) => bad.push({ ...b, q: { ...b.q, ...x } });
  q({ answer: 4 }), q({ opts: b.q.opts.slice(1) }), q({ opts: b.q.opts.map(() => ({ t: "the same" })) }), q({ link: "http://a.com" }), q({ img: "data:image/png;base64,x" }), q({ why: "" }), q({ tag: "Buy now" }), q({ prompt: "x".repeat(400) });
  for (const [i, x] of bad.entries()) assert.equal(sound(x as Banked), false, `bad question ${i} got in`);
  const bank = real.slice(0, 3);
  assert.equal(takeIn(bank, [real[1], real[5], bad[7] as Banked, real[5]]), 1);
  assert.equal(bank.length, 4);
});

test("new questions are asked for in good time, and never too many at once", () => {
  assert.deepEqual(wanted({ online: 40, world: 40 }), { online: 0, world: 0 });
  assert.deepEqual(wanted({ online: 34, world: 33 }), { online: 0, world: 0 });
  assert.deepEqual(wanted({ online: 33, world: 33 }), { online: 7, world: 7 });
  assert.deepEqual(wanted({ online: 50, world: 20 }), { online: 0, world: 20 });
  assert.deepEqual(wanted({ online: 0, world: 0 }), { online: 18, world: 18 });
  // Five go a day. Even if the writer only manages every third day, there's always more than a week left.
  const have = { online: RESERVE / 2, world: RESERVE / 2 };
  for (let day = 1; day <= 60; day++) {
    have.online -= day % 2 ? 3 : 2;
    have.world -= day % 2 ? 2 : 3;
    const w = day % 3 ? { online: 0, world: 0 } : wanted(have);
    have.online += w.online;
    have.world += w.world;
    assert.ok(have.online + have.world >= 40, `day ${day}`);
  }
});

test("rewording isn't a new subject", () => {
  assert.ok(sameSubject({ subject: "Italian brainrot", urls: [] }, { subject: "Italian brainrot characters", urls: [] }));
  assert.ok(sameSubject({ subject: "x", urls: ["https://www.a.com/p?utm=1"] }, { subject: "y", urls: ["http://a.com/p/"] }));
  // Pages that differ only after the "?" are different pages.
  assert.equal(sameSubject({ subject: "Chop-O-Matic", urls: ["https://99percentinvisible.org/?p=48742"] }, { subject: "Brannock Device", urls: ["https://99percentinvisible.org/?p=48280"] }), false);
  assert.equal(sameSubject({ subject: "frog hats", urls: ["https://www.youtube.com/watch?v=aaa"] }, { subject: "marble runs", urls: ["https://www.youtube.com/watch?v=bbb"] }), false);
  assert.ok(sameSubject({ subject: "x", urls: ["https://www.youtube.com/watch?v=aaa&utm_source=feed"] }, { subject: "y", urls: ["https://youtube.com/watch?v=aaa"] }));
  assert.ok(!sameSubject({ subject: "competitive tickling", urls: [] }, { subject: "competitive ironing", urls: [] }));
  assert.ok(!sameSubject({ subject: "Aura", urls: [] }, { subject: "Aura farming", urls: [] }));
});

test("a used subject stays away, unless it really comes back", () => {
  const m: Memory = { seen: [] };
  const k = notice(m, { subject: "aura farming", urls: [] }, "2026-10-01", 2);
  assert.ok(mayAsk(k, "2026-10-02", 1).ok);
  k.used = [{ on: "2026-10-02", asked: "q" }];
  assert.ok(!mayAsk(k, "2026-11-01", 9).ok);
  assert.ok(!mayAsk(k, "2026-12-20", 1).ok);
  k.heat = [["2026-12-10", 1], ["2026-12-20", 5]];
  assert.ok(mayAsk(k, "2026-12-20", 5).ok);
});

const AREAS = ["food", "fashion", "music", "games", "books", "art", "places", "history", "language", "habits"] as const;
const FORMS = ["scene", "reason", "backstory", "crowd", "finish"] as const;
const bankOf = (n: number, made = "2026-12-20"): Banked[] =>
  Array.from({ length: n }, (_, i) => {
    const half = i % 2 ? "online" : "world";
    const q: Quiz = { f: FORMS[i % 5], g: half === "online" ? "trending" : "world", tag: "Niche corner", about: `subject${i} thing${i}`, prompt: `Question ${i}?`, opts: [{ t: "a" }, { t: "b" }], answer: 0, why: "", link: `https://site${i % 13}.com/${i}` };
    return { q, subject: q.about!, half, stage: i % 3 ? "niche" : "evergreen", area: AREAS[i % 10], hosts: [`site${i % 13}.com`, "b.org"], urls: [q.link], made, score: 15 + (i % 7) } as Banked;
  });
const data = { facts: [], myths: [] } as unknown as Parameters<typeof buildDig>[2];
const none = { sets: new Map(), estimates: [] } as Parameters<typeof buildDig>[3];

test("two weeks of Digs: half and half, varied, and nothing twice", () => {
  const bank = bankOf(90);
  const memory: Memory = { seen: [] };
  const digs: Dig[] = [];
  for (let d = 0; d < 14; d++) {
    const on = new Date(Date.UTC(2026, 11, 21 + d)).toISOString().slice(0, 10);
    const five = choose(bank, memory, digs, on, rng(on));
    assert.equal(five.length, 5);
    spend(five, memory, on);
    digs.push(buildDig(on, d + 1, data, none, on, five.map((b) => b.q), memory));
    assert.ok(new Set(five.map((b) => b.area)).size >= 4, "areas");
    assert.ok(new Set(five.map((b) => b.q.f)).size >= 4, "shapes");
    assert.equal(new Set(five.map((b) => b.hosts[0])).size, 5, "sites");
  }
  const all = digs.flatMap((d) => d.rounds.flatMap((r) => (r.kind === "quiz" ? [r.q] : [])));
  assert.equal(new Set(all.map((q) => q.about)).size, 70);
  const online = all.filter((q) => q.g === "trending").length / 70;
  assert.ok(Math.abs(online - 0.5) <= 0.03, `online share ${online}`);
  assert.ok([2, 3].includes(onlineShare(digs)));
});

test("old Digs are remembered, and only finished or released questions reach Scroll", () => {
  const memory: Memory = { seen: [] };
  const q: Quiz = { f: "means", g: "trending", prompt: "What does “6-7” mean?", opts: [{ t: "a" }], answer: 0, why: "", link: "https://en.wikipedia.org/wiki/6-7" };
  learnDigs(memory, [{ n: 1, date: "2026-12-20", dataDate: "", rounds: [{ kind: "quiz", q }], hole: { title: "", extract: "", link: "" }, builtAt: "" }]);
  assert.ok(recall(memory, { subject: "x", urls: [q.link] })?.used?.length);
  const bank = bankOf(40);
  bank[0].used = "2026-12-24";
  bank[1].used = "2026-12-20";
  release(bank, "2026-12-23");
  const out = published(bank, "2026-12-23").map((x) => x.prompt);
  assert.ok(!out.includes("Question 0?"), "a Dig that isn't over must not leak");
  assert.ok(out.includes("Question 1?"));
  assert.deepEqual(stock(bank, "2026-12-23"), { online: 19, world: 19 });
  // A trend that has gone stale isn't used in a Daily.
  const old = bankOf(10, "2026-12-01").map((b) => ({ ...b, stage: "breaking" as const }));
  assert.equal(choose(old, { seen: [] }, [], "2026-12-23", rng("x")).length, 0);
  // It goes to Scroll instead, without the sticker that says it's new.
  release(old, "2026-12-23");
  const lore = published(old, "2026-12-23");
  assert.equal(lore.length, 10);
  assert.ok(lore.filter((x) => x.g === "trending").every((x) => x.tag === "Internet lore"));
});

test("a Dig is always waiting, even when the job runs a day late", () => {
  assert.deepEqual(daysToBuild(new Date("2026-12-23T13:23:00Z"), ["2026-12-23"]), ["2026-12-24"]);
  assert.deepEqual(daysToBuild(new Date("2026-12-23T18:00:00Z"), ["2026-12-22"]), ["2026-12-23", "2026-12-24"]);
  assert.deepEqual(daysToBuild(new Date("2026-12-23T18:00:00Z"), ["2026-12-24"]), []);
  // Runs up to 21 hours late, twice a day: is there ever a drop with nothing behind it?
  const r = rng("late");
  for (let trial = 0; trial < 200; trial++) {
    const runs: number[] = [];
    for (let d = 0; d < 20; d++) for (const h of [1.4, 13.4]) runs.push(Date.UTC(2027, 0, 1 + d) + (h + r() * 21) * 3600e3);
    const have = ["2027-01-02"];
    const ready = new Map<string, number>();
    for (const t of runs.sort((a, b) => a - b)) for (const d of daysToBuild(new Date(t), have)) (have.push(d), ready.set(d, t));
    for (const [d, t] of ready) if (d > "2027-01-03" && d < "2027-01-18") assert.ok(t < Date.parse(dropOf(d)), `${d} was late`);
  }
});

test("a waiting Dig stays off the site until its time", () => {
  const d = (n: number, drop?: string) => ({ n, drop }) as Dig;
  const { out, next } = splitDigs([d(1), d(2, "2026-12-23T14:30:00Z"), d(3, "2026-12-24T14:30:00Z")], Date.parse("2026-12-23T15:00:00Z"));
  assert.deepEqual([out.map((x) => x.n), next.map((x) => x.n)], [[1, 2], [3]]);
});

test("the same thing in two places is one subject", () => {
  const f = (title: string, host: string): Find => ({ title, text: `${title}. People everywhere are doing it this week.`, url: `https://${host}/${title.length}`, host, source: host, side: "online" });
  // Rare words only mean something in a crowd, so there is one.
  const crowd = Array.from({ length: 80 }, (_, i) => f(`Tale ${"abcdefghij"[i % 10]}${i}lum of the ${"klmnopqrst"[(i * 7) % 10]}${i}vok`, `x${i}.com`));
  const topics = group([...crowd, f("Why everyone is making butter boards again", "a.com"), f("Butter boards are back and nobody knows why", "b.com"), f("The quiet joy of competitive duck herding", "c.com"), f("A museum of lost umbrellas opens its doors", "d.com")]);
  assert.equal(topics.length, 83);
  assert.equal(Math.max(...topics.map((t) => t.hosts.length)), 2);
});

test("a second source has to tell the same story, not just share the name", () => {
  const meme = "Jupiter Incident 2011 is a series of memes about a fictional, disastrous trip to Jupiter undertaken by several streamers, including Caseoh and IShowSpeed. It is recounted through fake black box audio clips, in which the streamers are attacked by alien keys. The memes were popularized on TikTok.";
  const game = "Nexus: The Jupiter Incident is a science fiction themed tactics computer game developed by the Hungary-based Mithis Entertainment. The player is Marcus Cromwell, a famed spacecraft captain, whose father captained a colony ship through several wormholes before a black hole swallowed the fleet.";
  assert.equal(sameStory(meme, game, "Jupiter Incident", "https://en.wikipedia.org/wiki/Nexus%3A_The_Jupiter_Incident"), false);
  const men = "Zhong carries fidget toys in his trousers: little metal objects that spin, slide or click, some made from titanium and costing thousands of yuan. He began collecting in Shenzhen, and lined up for hours at an exhibition in Beijing with other collectors who trade the toys online.";
  const balls = "NeeDoh is a line of sensory fidget toys, small squeezable items filled with a dough-like compound. The line began in 2017 with a stress ball and became a viral sensation on TikTok, causing stock shortages, and collecting them became popular with children across the United States.";
  assert.equal(sameStory(men, balls, "fidget toys collecting", "https://en.wikipedia.org/wiki/NeeDoh"), false);

  const essay = "In the Middle Ages, rumours spread across Europe of a strange creature, half-animal, half-plant, known as the Vegetable Lamb of Tartary. A hoax based on fern rhizomes, or a medieval misapprehension of cotton? Henry Lee traced the roots of this fabled zoophyte, which fed on grass.";
  const page = "The Vegetable Lamb of Tartary is a legendary zoophyte of Central Asia, once believed to grow sheep as its fruit. Henry Lee describes the legendary lamb as both a true animal and a living plant. The cord could flex downward, allowing the lamb to feed on the grass surrounding it.";
  assert.equal(sameStory(essay, page, "Vegetable Lamb of Tartary", "https://en.wikipedia.org/wiki/Vegetable_Lamb_of_Tartary"), true);
  const song = "Subways of Your Mind is a single by German band Fex. A cassette recording from a radio broadcast was uploaded and the song remained unidentified for years, earning the nickname The Most Mysterious Song on the Internet.";
  const meme2 = "The Most Mysterious Song is a nickname given to a song recorded from a German radio station in the 1980s. Redditors identified it as Subways of Your Mind after the cassette was uploaded. For years the artist was unidentified and the broadcast unknown.";
  assert.equal(sameStory(song, meme2, "Subways of Your Mind", "https://knowyourmeme.com/memes/the-most-mysterious-song-on-the-internet"), true);

  // A page named after half of the subject counts, as long as it tells the same story.
  const wall = "Wildstyle graffiti looks unreadable on purpose. Letters interlock with arrows and spikes until only other writers can decode the piece, and learning to read one is part of the pleasure.";
  assert.equal(sameStory(wall, "Wildstyle is a complicated form of graffiti with interlocking letters, arrows and spikes. It is hard for outsiders to decode, and writers treat a finished piece as a puzzle.", "wildstyle graffiti", "https://en.wikipedia.org/wiki/Wildstyle"), true);
  assert.equal(sameStory("Swan nails are this winter's manicure: pearls, feathers and tiny painted necks in glossy white.", "The mute swan is a large bird native to Europe. Its feet are black, and nails at the bill's tip help it graze. A swan nails its landing on open water.", "swan nails", "https://en.wikipedia.org/wiki/Mute_swan"), false);
  assert.equal(plainName("huss slang"), "huss");
  assert.equal(plainName("the ick"), "ick");
  assert.equal(plainName("Vegetable Lamb of Tartary"), "Vegetable Lamb of Tartary");

  assert.equal(near("Swan soap is still sold in most of the shops around here. My nails are painted red.", "swan nails"), false);
  assert.equal(near("Everybody at the salon wants swan nails this month.", "swan nails"), true);
});

test("the closing rabbit hole is strange, has a picture and never repeats", () => {
  const post = (title: string, over: object = {}) => ({ k: "x", title, text: `${title} is a very odd thing that somebody built by hand over thirty years, and people still travel a long way to see it today.`, links: [{ t: "w", u: `https://en.wikipedia.org/wiki/${title.replace(/ /g, "_")}` }], img: "https://a.com/i.jpg", ...over });
  const culture = new Map([["nicheart", [post("Shell Grotto"), post("Bottle Village"), post("No Picture Palace", { img: undefined }), post("Big Burger", { text: "Big Burger is a hamburger sold by a fast food restaurant chain, and it was intended as a large, high-calorie addition to the menu in every country." })]], ["rituals", [post("Onion Market")]]]) as any;
  const data = { facts: [{ title: "British expedition", hook: "h", extract: "e", link: "https://en.wikipedia.org/wiki/B", img: "https://a.com/b.jpg" }] } as any;
  const memory: Memory = { seen: [] };
  const words = ["walrus", "teapot", "lantern", "cactus", "trombone"];
  const got = [1, 2, 3, 4].map((d) => {
    const five = words.map((w) => ({ f: "scene", g: "world", prompt: `${w} ${d}?`, about: `${w} number ${"abcd"[d]}zz`, opts: [], answer: 0, why: "", link: `https://a.com/${w}${d}` })) as any;
    return buildDig(`2027-01-0${d}`, d, data, { sets: new Map() } as any, "", five, memory, culture).hole.title;
  });
  assert.deepEqual([...got.slice(0, 3)].sort(), ["Bottle Village", "Onion Market", "Shell Grotto"]);
  assert.equal(got[3], "British expedition"); // only once the good ones have run out
});

test("a passage opens the way the article does, word for word", () => {
  const lede = "Celebrity Number Six was the nickname of a face printed on a curtain that nobody could name. ".repeat(14).trim();
  const text = [lede, "Nothing to do with it at all, this one.", "Celebrity Number Six was found after years of searching.", "x ".repeat(900)].join("\n");
  const p = passage(text, "Celebrity Number Six", 1700);
  assert.ok(p.startsWith("Celebrity Number Six was the nickname of a face printed on a curtain"));
  assert.ok(p.includes("found after years of searching"));
  assert.ok(p.length <= 1900);
  assert.ok(p.split("\n").every((line) => text.includes(line)));
  assert.equal(passage("", "anything"), "");
  // One huge paragraph is cut at its sentences, and the ones about the subject make it in.
  const wall = `${"The weather was mild and the shops were open that day. ".repeat(40)}The spite house was five feet wide. ${"Nobody minded the rain much either. ".repeat(40)}`;
  const q = passage(`A short start about streets.\n${wall}`, "spite house", 1700);
  assert.ok(q.includes("The spite house was five feet wide.") && q.length <= 1900 && q.split("\n").every((line) => wall.includes(line) || line.startsWith("A short start")));
});
