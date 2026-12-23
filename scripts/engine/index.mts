// The content engine, start to finish: find, judge, prove, write, check, choose.
// It runs by itself once or twice a day and needs nobody. When the AI's daily share is used up,
// or there's no key, it stops writing and the Daily comes from the reserve.

import type { Dig, Quiz } from "../../src/types.ts";
import { rng, type Rand } from "../lib.mts";
import { aiReady, left, usageLine } from "./ai.mts";
import { choose, loadBank, published, release, saveBank, spend, stock, RESERVE } from "./bank.mts";
import { evidence } from "./evidence.mts";
import { findAll, group } from "./find.mts";
import { judge, shortlist, worth, type Judged } from "./judge.mts";
import { learnDigs, loadMemory, sameAsAny, saveMemory, type Memory } from "./memory.mts";
import { check, draft, type Banked } from "./write.mts";

/** At most this many drafts a run, however much of the day's allowance is left. */
const DRAFTS = 26;
const PER_HALF = 36; // subjects per half that go to the judge each round
const ROUNDS = 5;
/** A Dig needs five a day; this fills it and builds the reserve without spending the whole allowance. */
const WANT = 12;
const MINUTES = 40;

export type Engine = { bank: Banked[]; memory: Memory; today: string };

export async function openEngine(today: string, digs: Dig[]): Promise<Engine> {
  const memory = await loadMemory();
  learnDigs(memory, digs);
  return { bank: await loadBank(), memory, today };
}

/** The best subjects first, taking turns between the halves and leaning to whichever the reserve lacks. */
export function lineUp(judged: Judged[], have: { online: number; world: number }): Judged[] {
  const good = judged.filter((j) => j.wow >= 3 && j.play >= 3 && j.wow + j.play + j.share >= 10).sort((a, b) => worth(b) - worth(a));
  const side = { online: good.filter((j) => j.half === "online"), world: good.filter((j) => j.half === "world") };
  const count = { ...have };
  const out: Judged[] = [];
  while (side.online.length || side.world.length) {
    const half = !side.world.length || (side.online.length && count.online <= count.world) ? "online" : "world";
    out.push(side[half].shift()!);
    count[half] += 1;
  }
  return out;
}

/** Find new subjects and turn the best of them into checked questions. */
export async function restock(e: Engine): Promise<void> {
  const r: Rand = rng(`diggsy:engine:${e.today}:${e.bank.length}`);
  console.info("Finding what people are into");
  const finds = await findAll(r);
  const topics = group(finds);
  console.info(`  ${topics.length} subjects, ${topics.filter((t) => t.hosts.length > 1).length} of them seen in more than one place`);
  if (!aiReady()) {
    console.info("  no GROQ_API_KEY: nothing new gets written, the reserve carries on");
    return;
  }
  const why: Record<string, number> = {};
  const say = (j: Judged, s: string) => {
    why[s] = (why[s] || 0) + 1;
    console.info(`    ${j.subject} (${j.finds[0].host}): ${s}`);
  };
  const stop = Date.now() + MINUTES * 60_000;
  let rest = topics;
  let tried = 0;
  let made = 0;
  const go = async () => made < WANT && tried < DRAFTS && Date.now() < stop && (await left("writer")) > 0 && (await left("checker")) > 0;
  // Round by round: judge some, write what's good, and look at more only if that wasn't enough.
  for (let round = 1; round <= ROUNDS && rest.length && (await go()) && (await left("judge")); round++) {
    const some = shortlist(rest, r, PER_HALF);
    rest = rest.filter((t) => !some.includes(t));
    const line = lineUp(await judge(some, e.memory, e.today), stock(e.bank, e.today)).filter((j) => !e.bank.some((b) => sameAsAny(b, j)) || say(j, "already in the bank"));
    // The sources for the next subject are looked up while the AI works on this one.
    // One slow site mustn't hold up the rest.
    const look = (j?: Judged) => (j ? Promise.race([evidence(j, finds).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 75_000).unref())]) : Promise.resolve(null));
    let next = look(line[0]);
    for (const [i, j] of line.entries()) {
      if (!(await go())) break;
      const ev = await next;
      next = look(line[i + 1]);
      if (!ev) {
        say(j, "no second source");
        continue;
      }
      tried += 1;
      const d = await draft(j, ev, tried);
      if (typeof d === "string") {
        say(j, d);
        continue;
      }
      // Both goes are checked; the one the checker would rather retell is the one that's kept.
      let q: Banked | null = null;
      for (const { d: take, bad } of d.takes) {
        const got = bad || (await check(j, take, ev, r, e.today));
        if (typeof got === "string") say(j, `${got} | ${take.prompt} [${take.answer}]`);
        else if (!q || got.score > q.score) q = got;
      }
      if (!q) continue;
      e.bank.push(q);
      made += 1;
      console.info(`  + ${j.subject}: ${q.q.clue || q.q.prompt} [${q.q.opts[q.q.answer].t}]`);
      await saveBank(e.bank, e.today); // a run that stops halfway keeps what it made
    }
  }
  const tally: Record<string, number> = {};
  for (const [k, n] of Object.entries(why)) tally[k.split(" | ")[0]] = (tally[k.split(" | ")[0]] || 0) + n;
  console.info(`  wrote ${tried}, kept ${made}; not used: ${Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`).join(", ") || "none"}`);
  console.info(`  AI in the last 24 hours: ${await usageLine()}`);
}

/** Is there enough put by, or is it worth looking for more today? */
export const lowOn = (e: Engine) => {
  const s = stock(e.bank, e.today);
  return Math.min(s.online, s.world) < RESERVE / 2;
};

/** Up to five questions for a day, marked as asked. */
export function questionsFor(e: Engine, digs: Dig[], on: string): Quiz[] {
  const picked = choose(e.bank, e.memory, digs, on, rng(`diggsy:choose:${on}`));
  spend(picked, e.memory, on);
  return picked.map((b) => b.q);
}

/** Save everything, and hand Scroll and Endless what they may use. */
export async function closeEngine(e: Engine): Promise<Quiz[]> {
  release(e.bank, e.today);
  await saveBank(e.bank, e.today);
  await saveMemory(e.memory, e.today);
  const s = stock(e.bank, e.today);
  console.info(`  reserve: ${s.online} internet culture, ${s.world} wider world`);
  return published(e.bank, e.today);
}
