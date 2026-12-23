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
const DRAFTS = 44;
const PER_HALF = 48; // subjects per half that go to the judge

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
  const judged = await judge(shortlist(topics, r, PER_HALF), e.memory, e.today);
  const why: Record<string, number> = {};
  const say = (s: string) => void (why[s] = (why[s] || 0) + 1);
  let tried = 0;
  let made = 0;
  for (const j of lineUp(judged, stock(e.bank, e.today))) {
    if (tried >= DRAFTS || !(await left("writer")) || !(await left("checker"))) break;
    if (e.bank.some((b) => sameAsAny(b, j))) {
      say("already in the bank");
      continue;
    }
    // One slow site mustn't hold up the rest.
    const ev = await Promise.race([evidence(j, finds).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 75_000).unref())]);
    if (!ev) {
      say("no second source");
      continue;
    }
    tried += 1;
    const d = await draft(j, ev, tried);
    if (typeof d === "string") {
      say(d);
      continue;
    }
    const q = await check(j, d, ev, r, e.today);
    if (typeof q === "string") {
      say(q);
      continue;
    }
    e.bank.push(q);
    made += 1;
    await saveBank(e.bank, e.today); // a run that stops halfway keeps what it made
  }
  console.info(`  wrote ${tried}, kept ${made}; not used: ${Object.entries(why).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${v} ${k}`).join(", ") || "none"}`);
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
