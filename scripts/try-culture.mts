// Dev helper: build only the culture half of Scroll and print some of its cards. `node scripts/try-culture.mts [cards per feed]`
import { buildCulture } from "./culture.mts";
import { istToday, rng } from "./lib.mts";
const date = istToday();
const n = Number(process.argv[2]) || 6;
for (const [id, posts] of await buildCulture(date, rng(`diggsy:culture:${date}`))) {
  console.info(`\n=== ${id} (${posts.length})`);
  for (const p of posts.slice(0, n)) console.info(`[${p.k}] ${p.title}${p.img ? "" : " (no pic)"}\n     ${p.text}`);
}
