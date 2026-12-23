// A quick comparison, run by hand: the same few subjects judged and written by different models,
// saved in data/engine/trial.json to be read side by side. Nothing here reaches the app.
import { writeFile } from "node:fs/promises";
import { rng } from "../lib.mts";
import { left, usageLine } from "./ai.mts";
import { evidence } from "./evidence.mts";
import { findAll, group } from "./find.mts";
import { lineUp } from "./index.mts";
import { read, shortlist, type Judged } from "./judge.mts";
import { check, draft } from "./write.mts";

const BIG = "openai/gpt-oss-120b", SMALL = "openai/gpt-oss-20b", QWEN = "qwen/qwen3.8-27b";
const today = new Date().toISOString().slice(0, 10);
const r = rng(`trial:${Date.now()}`);
const finds = await findAll(r);
const some = shortlist(group(finds), r, 14).slice(0, 27);
const out: any = { at: new Date().toISOString(), judged: [], written: [] };
const save = () => writeFile(new URL("../../data/engine/trial.json", import.meta.url), JSON.stringify(out, null, 1));

const batches = [some.slice(0, 9), some.slice(9, 18), some.slice(18, 27)].filter((b) => b.length);
const by = await Promise.all([BIG, QWEN, SMALL].map(async (m) => {
  const got: Awaited<ReturnType<typeof read>> = [];
  for (const b of batches) if (await left("judge", m)) got.push(...(await read(b, m)));
  return got;
}));
const line: Judged[] = [];
for (const [bi, b] of batches.entries()) for (const t of b) {
  const n = by.map((x) => x.find(([y]) => y === t)?.[1]);
  out.judged.push({ batch: bi, title: t.finds[0].title.slice(0, 120), from: t.finds[0].host, big: n[0] && [n[0].rank, n[0].problem, n[0].wow, n[0].subject, n[0].hook], qwen: n[1] && [n[1].rank, n[1].problem, n[1].wow, n[1].subject, n[1].hook], small: n[2] && [n[2].rank, n[2].problem, n[2].wow, n[2].subject, n[2].hook] });
  // Good enough for either of the two bigger models: worth writing about here.
  const best = [n[0], n[1]].filter((x) => x && x.problem === "none" && x.hook.length > 20).sort((a, z) => a!.rank - z!.rank)[0];
  if (best && best.rank <= 5) line.push({ ...t, subject: best.subject, half: best.half, stage: best.kind, area: best.area, wow: Math.max(3, best.wow), play: Math.max(4, best.play), share: Math.max(4, best.share), before: [], hook: best.hook });
}
await save();
console.info(`judged ${out.judged.length}, looking into ${line.length}`);

const todo = lineUp(line, { online: 0, world: 0 }).slice(0, 14);
const seen = await Promise.all([0, 1].map(async (k) => {
  const res: { j: Judged; ev: NonNullable<Awaited<ReturnType<typeof evidence>>> }[] = [];
  for (const j of todo.filter((_, i) => i % 2 === k)) {
    const ev = await Promise.race([evidence(j, finds).catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), 60_000).unref())]);
    if (ev) res.push({ j, ev });
    else out.written.push({ subject: j.subject, hook: j.hook, none: "no second source" });
  }
  return res;
}));
for (const [i, { j, ev }] of seen.flat().slice(0, 8).entries()) {
  const row: any = { subject: j.subject, half: j.half, hook: j.hook, sources: [ev.a.url, ev.b.url] };
  await Promise.all(([["big", BIG, QWEN], ["qwen", QWEN, BIG]] as const).map(async ([name, w, c]) => {
    const d = await draft(j, ev, i, w);
    if (typeof d === "string") return void (row[name] = d);
    row[name] = { hook: d.hook, takes: [] };
    let paid = 0;
    for (const { d: t, bad } of d.takes) {
      // The bigger model's day is nearly used up, so it checks one of each two.
      const got = bad || (c === BIG && paid++ ? "not checked" : await check(j, t, ev, r, today, c));
      row[name].takes.push({ f: t.format, q: t.prompt, a: t.answer, wrong: [t.wrong1, t.wrong2, t.wrong3], reveal: t.reveal, verdict: typeof got === "string" ? got : `passed, score ${got.score}` });
    }
  }));
  out.written.push(row);
  await save();
  console.info(`  ${j.subject}: done`);
}
out.used = await usageLine();
await save();
process.exit(0);
