// The content engine: questions come in from Claude (WEEKLY.md), wait in the bank, and leave five
// at a time. Nothing here calls an AI, so a build never depends on one.

import type { Dig, Quiz } from "../../src/types.ts";
import { rng } from "../lib.mts";
import { absorb, choose, clearInbox, loadBank, published, release, saveBank, spend, stock } from "./bank.mts";
import { learnDigs, loadMemory, saveMemory, type Memory } from "./memory.mts";
import type { Banked } from "./write.mts";

export type Engine = { bank: Banked[]; memory: Memory; today: string };

/** The bank with any new questions taken in, and what was asked before. */
export async function openEngine(today: string, digs: Dig[]): Promise<Engine> {
  const memory = await loadMemory();
  learnDigs(memory, digs);
  const bank = await loadBank();
  await absorb(bank);
  return { bank, memory, today };
}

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
  await clearInbox();
  await saveMemory(e.memory, e.today);
  const s = stock(e.bank, e.today);
  console.info(`  reserve: ${s.online} internet culture, ${s.world} wider world`);
  return published(e.bank, e.today);
}
