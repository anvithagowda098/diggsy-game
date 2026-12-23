// Dev helper: build the Scroll feed and the question sets, and print a trial Dig (nothing saved for it). `node scripts/try-feed.mts [date]`
import { buildFeed } from "./feed.mts";
import { buildQuestions } from "./quiz.mts";
import { writeFile } from "node:fs/promises";
import { buildDig } from "./dig.mts";
import { istToday, rng } from "./lib.mts";
const date = /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2] || "") ? process.argv[2] : istToday();
const t = Date.now();
const d = await buildFeed(date, rng(`diggsy:feed:${date}`));
const q = await buildQuestions(date, rng(`diggsy:qs:${date}`), d);
console.info(`estimates ${q.estimates.length}; all in ${Math.round((Date.now() - t) / 1000)}s`);
// A trial Dig, printed, and saved only if asked (`--dig <file>`), for previewing the Daily page.
const dig = buildDig(date, 0, d, q, date, [], { seen: [] });
const out = process.argv.indexOf("--dig");
if (out > 0) await writeFile(process.argv[out + 1], JSON.stringify(dig, null, 2));
for (const x of dig.rounds) console.info(`  dig: ${x.kind === "quiz" ? `${x.q.g} ${x.q.f}: ${x.q.clue || x.q.clues?.join(", ") || x.q.opts.map((o) => o.t).join(" / ")}` : `${x.kind}: ${"title" in x ? x.title : ""}`}`);
