// The typed rounds: does it read answers kindly, never wrongly, and score them sensibly?
// Runs on the real lists in public/gym/, so a bad rebuild shows up here.

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, it } from "node:test";
import { find, indexOf, rarity, squash, typos } from "../../src/match.ts";
import type { GymFile, GymList } from "../../src/types.ts";

const dir = new URL("../../public/gym/", import.meta.url);
const load = <T,>(id: string): T => JSON.parse(readFileSync(new URL(`${id}.json`, dir), "utf8"));
const index = load<GymList[]>("index");
const lists = new Map(index.map((l) => [l.id, { l, f: load<GymFile>(l.id) }]));
const countries = load<GymFile>("countries");
const read = (id: string) => {
  const { l, f } = lists.get(id)!;
  const ix = indexOf(f.items, l.strip);
  return (typed: string) => f.items[find(typed, ix).at]?.n ?? null;
};

describe("reading an answer", () => {
  it("ignores case, accents, spaces, punctuation and small words", () => {
    assert.equal(squash("  The Côte d’Ivoire "), "cotedivoire");
    assert.equal(squash("Mount Fuji"), squash("mt. fuji"));
    assert.equal(squash("Lake Baikal", ["lake"]), "baikal");
    assert.equal(squash("Lake", ["lake"]), "lake");
    assert.notEqual(squash("C++"), squash("C#"));
  });
  it("counts a swap as one slip", () => {
    assert.equal(typos("spagehtti", "spaghetti", 2), 1);
    assert.equal(typos("abc", "xyz", 1), 2);
  });
  it("takes what people really type", () => {
    const tries: [string, string, string][] = [
      ["pasta", "spagetti", "Spaghetti"], ["pasta", "orechiette", "Orecchiette"], ["pasta", "Farfale", "Farfalle"],
      ["cheese", "mozarella", "Mozzarella"], ["cheese", "gouda", "Gouda cheese"], ["cheese", "cheddar cheese", "Cheddar"],
      ["fruit", "kiwi fruit", "Kiwi"], ["fruit", "strawberries", "Strawberry"], ["fruit", "dragonfruit", "Dragon fruit"], ["fruit", "passionfruit", "Passion fruit"],
      ["veg", "aubergine", "Eggplant"], ["veg", "courgette", "Zucchini"], ["veg", "brocolli", "Broccoli"], ["veg", "carrots", "Carrot"],
      ["spice", "tumeric", "Turmeric"], ["spice", "cilantro", "Coriander"], ["dog", "german shepard", "German Shepherd"], ["dog", "sausage dog", "Dachshund"], ["dog", "corgi", "Welsh Corgi"],
      ["element", "aluminum", "Aluminium"], ["element", "sulphur", "Sulfur"], ["element", "tungsten", "Tungsten"], ["gem", "lapis", "Lapis lazuli"],
      ["river", "amazon", "Amazon River"], ["river", "the nile", "Nile"], ["river", "mississipi river", "Mississippi River"], ["lake", "lake victoria", "Lake Victoria"], ["lake", "titicaca", "Lake Titicaca"],
      ["volcano", "mount fuji", "Mount Fuji"], ["volcano", "vesuvius", "Mount Vesuvius"], ["capital", "washington dc", "Washington, D.C."], ["capital", "Reykjavik", "Reykjavík"], ["capital", "kiev", "Kyiv"],
      ["myth", "zues", "Zeus"], ["myth", "aphrodite", "Aphrodite"], ["president", "obama", "Barack Obama"], ["president", "jfk", "John F. Kennedy"],
      ["shakespeare", "romeo and juliet", "Romeo and Juliet"], ["shakespeare", "midsummer nights dream", "A Midsummer Night's Dream"], ["pokemon", "pikachu", "Pikachu"], ["videogame", "gta v", "Grand Theft Auto V"], ["videogame", "botw", "The Legend of Zelda: Breath of the Wild"],
      ["code", "c++", "C++"], ["code", "c#", "C#"], ["code", "c sharp", "C#"], ["social", "whatsapp", "WhatsApp"], ["martial", "kung fu", "Kung fu"], ["pokemon", "zubat", "Zubat"], ["marvel", "deadpool", "Deadpool"], ["language", "french", "French"], ["island", "madagascar", "Madagascar"], ["horror", "nightmare on elm street", "A Nightmare on Elm Street"], ["code", "python", "Python"], ["instrument", "ukelele", "Ukulele"], ["sport", "soccer", "Football"], ["sport", "ping pong", "Table tennis"],
      ["social", "twitter", "X"], ["currency", "yen", "Japanese yen"], ["currency", "us dollar", "United States dollar"], ["language", "mandarin", "Mandarin Chinese"], ["anime", "aot", "Attack on Titan"], ["marvel", "endgame", "Avengers: Endgame"],
    ];
    const wrong = tries.flatMap(([id, typed, want]) => (read(id)(typed) === want ? [] : [`${id}: "${typed}" read as ${read(id)(typed)}, not ${want}`]));
    assert.deepEqual(wrong, []);
  });
  it("doesn't take one thing for another", () => {
    const pixar = read("pixar");
    assert.equal(pixar("Toy Story 2"), "Toy Story 2");
    assert.equal(pixar("Toy Story 9"), null);
    for (const [id, typed] of [["fruit", "chair"], ["dog", "siamese"], ["river", "asdfgh"], ["element", "kryptonite"], ["cheese", "table"], ["moon", "x"], ["myth", "krishna"], ["swift", "last christmas"], ["horror", "the terminator"], ["pokemon", "agumon"], ["pasta", ""], ["pasta", "!!"]] as const) assert.equal(read(id)(typed), null, `${id}: ${typed}`);
  });
  it("finds every answer by its own name", () => {
    for (const { l, f } of lists.values()) {
      const ix = indexOf(f.items, l.strip);
      f.items.forEach((x, i) => assert.equal(find(x.n, ix).at, i, `${l.id}: ${x.n}`));
    }
  });
});

describe("countries", () => {
  const all = indexOf(countries.items);
  const say = (t: string) => countries.items[find(t, all).at]?.n ?? null;
  const fits = (k: string) => countries.asks!.find((a) => a.k === k)!.m.map((i) => countries.items[i].n);
  it("knows them by the names people use", () => {
    for (const [t, want] of [["usa", "United States"], ["UK", "United Kingdom"], ["holland", "Netherlands"], ["DRC", "DR Congo"], ["Congo Brazzaville", "Republic of the Congo"], ["uae", "United Arab Emirates"], ["burma", "Myanmar"], ["kazakstan", "Kazakhstan"], ["kyrgystan", "Kyrgyzstan"], ["lichtenstein", "Liechtenstein"], ["philipines", "Philippines"], ["niger", "Niger"], ["nigeria", "Nigeria"], ["iran", "Iran"], ["iraq", "Iraq"], ["sao tome", "São Tomé and Príncipe"], ["st lucia", "Saint Lucia"], ["Austria", "Austria"], ["Australia", "Australia"], ["the gambia", "Gambia"], ["guinea bissau", "Guinea-Bissau"], ["czechia", "Czech Republic"], ["swaziland", "Eswatini"]]) assert.equal(say(t), want, t);
  });
  it("sorts them into the right prompts", () => {
    assert.equal(countries.items.length, 197);
    assert.deepEqual(fits("inafrica").length, 54);
    assert.equal(fits("insouthamerica").length, 12);
    assert.deepEqual(fits("thatendsinstan").sort(), ["Afghanistan", "Kazakhstan", "Kyrgyzstan", "Pakistan", "Tajikistan", "Turkmenistan", "Uzbekistan"]);
    assert.deepEqual(fits("withalandborderwithgermany").sort(), ["Austria", "Belgium", "Czech Republic", "Denmark", "France", "Luxembourg", "Netherlands", "Poland", "Switzerland"]);
    for (const n of ["Nepal", "Chad", "Bolivia"]) assert.ok(fits("withnocoastline").includes(n));
    for (const n of ["Japan", "India", "Australia"]) assert.ok(fits("thatdrivesontheleft").includes(n));
    assert.ok(!fits("thatdrivesontheleft").includes("France"));
  });
});

describe("rarity", () => {
  it("runs from 0 (everyone) to 100 (nobody) without going back", () => {
    for (const { l, f } of [...lists.values(), { l: { id: "countries" }, f: countries }]) {
      const r = rarity(f.items.map((x) => x.w));
      assert.equal(r[0], 0, l.id);
      assert.equal(r.at(-1), 100, l.id);
      assert.ok(r.every((v, i) => !i || v >= r[i - 1]), l.id);
    }
  });
  it("puts household names near the front", () => {
    for (const [id, name] of [["pasta", "Spaghetti"], ["fruit", "Apple"], ["dog", "Labrador Retriever"], ["myth", "Zeus"], ["capital", "London"], ["river", "Nile"], ["videogame", "Minecraft"], ["instrument", "Guitar"]] as const) {
      const { f } = lists.get(id)!;
      const at = f.items.findIndex((x) => x.n === name);
      assert.ok(at >= 0 && rarity(f.items.map((x) => x.w))[at] <= 25, `${id}: ${name} at ${at}`);
    }
  });
});

describe("the lists", () => {
  it("are all there, big enough to be fair, with plenty to teach", () => {
    assert.ok(index.length >= 50);
    assert.equal(readdirSync(dir).length, index.length + 2);
    for (const { l, f } of lists.values()) {
      assert.ok(f.items.length >= 22, `${l.id}: ${f.items.length}`);
      assert.ok(f.items.filter((x) => !x.x).length >= 12, `${l.id} teaches too few`);
      assert.ok(f.items.every((x) => x.n && x.v >= 0 && x.w > 0), l.id);
      assert.ok(f.items.every((x) => x.x || x.d), `${l.id}: everything we teach has a line`);
      assert.ok(!JSON.stringify(f).includes("utm_"), `${l.id}: picture links`);
    }
    assert.ok(index.filter((l) => l.easy).length >= 25);
    // "Our guess at the top five" shows these five, so each must be something we'd happily show.
    const poor = [...lists.values()].filter(({ l }) => l.obv).flatMap(({ l, f }) => f.items.slice(0, 5).filter((x) => x.x && x.d).map((x) => `${l.id}: ${x.n}`));
    assert.deepEqual(poor, []);
  });
});
