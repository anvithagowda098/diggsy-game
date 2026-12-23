// The free AI (Groq), on a short leash.
//
// Groq's free plan allows 100 requests and 200,000 tokens a day for each model. This stops at
// 80 and 150,000, counted over the last 24 hours in data/engine/ai-usage.json (so a second run
// the same day carries on from the first), and it also stops when Groq's own reply says few
// requests are left. Failed and repeated requests count too. When a model's share is used up,
// ask() returns null and the engine carries on with what it has. Nothing here can cost money:
// the free plan refuses requests past its limit, it doesn't bill them.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { sleep, within } from "../lib.mts";

const URL_ = "https://api.groq.com/openai/v1/chat/completions";
const LEDGER = new URL("../../data/engine/ai-usage.json", import.meta.url);

export const LIMIT = { requests: 80, tokens: 150_000, gapMs: 7000, tokensPerMinute: 7000, keepSpare: 10 };
const DAY = 86400e3;

/** Who does what. The checker is always a different model from the writer. */
export const MODELS = {
  writer: "openai/gpt-oss-120b",
  judge: "openai/gpt-oss-20b",
  checker: "qwen/qwen3.8-27b",
};
export type Role = keyof typeof MODELS;

type Entry = [at: number, tokens: number];
type Ledger = Record<string, Entry[]>;
let ledger: Ledger | null = null;
const shut = new Set<string>(); // models that are done for today
const last = new Map<string, number>();

async function open(): Promise<Ledger> {
  if (!ledger) ledger = JSON.parse(await readFile(LEDGER, "utf8").catch(() => "{}")) as Ledger;
  return ledger;
}

/** Everything a model has used in the last 24 hours. */
export function used(l: Ledger, model: string, now = Date.now()): { requests: number; tokens: number; lastMinute: number } {
  const recent = (l[model] || []).filter(([at]) => now - at < DAY);
  l[model] = recent;
  return { requests: recent.length, tokens: recent.reduce((a, [, t]) => a + t, 0), lastMinute: recent.filter(([at]) => now - at < 60_000).reduce((a, [, t]) => a + t, 0) };
}

export const fits = (u: { requests: number; tokens: number }, tokens: number) => u.requests + 1 <= LIMIT.requests && u.tokens + tokens <= LIMIT.tokens;

let saving: Promise<void> = Promise.resolve();
async function note(model: string, tokens: number) {
  const l = await open();
  (l[model] ??= []).push([Date.now(), Math.round(tokens)]);
  // Saved every time, so a build that stops halfway still counts what it used.
  // One at a time: two models may finish at the same moment.
  saving = saving.then(async () => {
    await mkdir(new URL("./", LEDGER), { recursive: true });
    await writeFile(LEDGER, JSON.stringify(l));
  });
  await saving;
}

export const aiReady = () => Boolean(process.env.GROQ_API_KEY);

/** How many more requests a role may make today. */
export async function left(role: Role, model = MODELS[role]): Promise<number> {
  if (!aiReady() || shut.has(model)) return 0;
  return Math.max(0, LIMIT.requests - used(await open(), model).requests);
}

const guess = (s: string) => Math.ceil(s.length / 3.6);

/** One question to one model, answered as JSON in the given shape; null if it can't or mustn't ask. */
export async function ask<T>(role: Role, system: string, user: string, schema: object, maxOut = 1400, model = MODELS[role]): Promise<T | null> {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const cost = guess(system) + guess(user) + maxOut;
  for (let i = 1; i <= 2; i++) {
    const l = await open();
    if (shut.has(model)) return null;
    if (!fits(used(l, model), cost)) {
      console.info(`    ${model}: today's share is used, stopping here`);
      shut.add(model);
      return null;
    }
    // Slow and steady: never more than the per-minute allowance.
    while (used(l, model).lastMinute + cost > LIMIT.tokensPerMinute && used(l, model).lastMinute > 0) await sleep(2000);
    const wait = (last.get(model) || 0) + LIMIT.gapMs - Date.now();
    if (wait > 0) await sleep(wait);
    last.set(model, Date.now());

    const body: Record<string, unknown> = {
      model,
      temperature: role === "writer" ? 0.7 : 0.1,
      max_completion_tokens: maxOut,
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
      response_format: { type: "json_schema", json_schema: { name: "out", strict: true, schema } },
    };
    // Thinking counts towards max_completion_tokens: too little room and the reply is cut off mid-answer.
    if (role === "writer") body.reasoning_effort = "medium";
    else if (model.startsWith("openai/")) body.reasoning_effort = "low";
    let status = 0;
    try {
      const got = await within(60_000, async (signal) => {
        const res = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
        status = res.status;
        const spare = Number(res.headers.get("x-ratelimit-remaining-requests") ?? NaN);
        if (Number.isFinite(spare) && spare <= LIMIT.keepSpare) shut.add(model);
        const said = res.ok ? null : ((await res.json().catch(() => null)) as any)?.error;
        return { retry: Number(res.headers.get("retry-after")) || 0, json: res.ok ? await res.json() : null, said: said ? `${said.code || said.type || ""} ${String(said.message || "").slice(0, 140)}` : "" };
      });
      await note(model, got.json?.usage?.total_tokens ?? (status === 429 ? 0 : cost));
      if (got.json) {
        try {
          return JSON.parse(got.json.choices?.[0]?.message?.content || "null") as T | null;
        } catch {
          return null; // cut off or not JSON: not worth a second request
        }
      }
      if (status === 429) {
        // A long wait means the day's allowance is gone; a short one is the per-minute limit.
        if (got.retry > 90) {
          shut.add(model);
          return null;
        }
        await sleep((got.retry || 10) * 1000 + 500);
        continue;
      }
      console.warn(`    ${model}: ${status} ${got.said}`);
      if (status < 500) return null;
    } catch (e) {
      await note(model, cost);
      console.warn(`    ${model}: ${(e as Error).message}`);
    }
  }
  return null;
}

/** For the build log: what the last 24 hours used, against the free plan's real limits. */
export async function usageLine(): Promise<string> {
  const l = await open();
  return Object.values(MODELS).map((m) => `${m.split("/")[1]} ${used(l, m).requests}/100 requests, ${Math.round(used(l, m).tokens / 1000)}k/200k tokens`).join("; ");
}
