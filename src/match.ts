// Reading a typed answer kindly: case, accents, spaces, "the", "mount" and small typos don't matter.
// Shared by the typed rounds (src/train.ts), the list builder (scripts/gym.mts) and the tests.

const ODD: Record<string, string> = { ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ß: "ss", æ: "ae", œ: "oe", ı: "i", ħ: "h", ŋ: "n" };
const SAME: Record<string, string> = { mount: "mt", saint: "st", sainte: "ste", doctor: "dr", number: "no", and: "n", defence: "defense", colour: "color", grey: "gray" };

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[øłđðþßæœıħŋ]/g, (c) => ODD[c])
    .replace(/&/g, " and ")
    .replace(/['’‘ʻʼ`´.]/g, "") // St. = St, O'ahu = Oahu
    .replace(/[^\p{L}\p{N}+#]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((w) => SAME[w] || w);

/** A name boiled down to what has to match. `strip` words ("river", "cheese") go, unless nothing would be left. */
export function squash(s: string, strip: string[] = []): string {
  let w = words(s);
  if (w.length > 1 && /^(the|a|an)$/.test(w[0])) w = w.slice(1);
  if (strip.length && w.length > 1) {
    const drop = new Set(strip.flatMap((x) => words(x)));
    const left = w.filter((x) => !drop.has(x));
    if (left.length) w = left;
  }
  return w.join("");
}

/** Edits between two words, counting a swap of neighbours as one. Stops caring past `max`. */
export function typos(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two: number[] = [];
  let one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let v = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, two[j - 2] + 1);
      row.push(v);
      if (v < least) least = v;
    }
    if (least > max) return max + 1;
    two = one;
    one = row;
  }
  return one[b.length];
}

export type Named = { n: string; a?: string[] };
export type Index = { keys: Map<string, number>; names: Set<string>; strip: string[] };

/** Every way of writing each answer. A thing's own name always beats another thing's nickname. */
export function indexOf(items: Named[], strip: string[] = []): Index {
  const keys = new Map<string, number>();
  const put = (k: string, i: number) => void (k && !keys.has(k) && keys.set(k, i));
  items.forEach((x, i) => put(squash(x.n), i));
  items.forEach((x, i) => put(squash(x.n, strip), i));
  const names = new Set(keys.keys());
  items.forEach((x, i) => (x.a || []).forEach((a) => put(squash(a), i)));
  items.forEach((x, i) => (x.a || []).forEach((a) => put(squash(a, strip), i)));
  return { keys, names, strip };
}

const digits = (s: string) => s.replace(/\D+/g, " ").trim();

/** Which answer they meant, or -1. `loose` is true when it took a typo's worth of guessing. */
export function find(typed: string, index: Index): { at: number; loose: boolean } {
  const tries = [...new Set([squash(typed), squash(typed, index.strip)])].filter(Boolean);
  for (const k of tries) if (index.keys.has(k)) return { at: index.keys.get(k)!, loose: false };
  // One of them, or several.
  for (const k of tries)
    for (const o of [k + "s", k.replace(/es$/, ""), k.replace(/s$/, ""), k.replace(/ies$/, "y")])
      if (o.length > 2 && index.keys.has(o)) return { at: index.keys.get(o)!, loose: false };
  let best = 99;
  let at = -1;
  let tie = false;
  for (const k of tries) {
    const max = k.length < 5 ? 0 : k.length < 9 ? 1 : 2;
    if (!max) continue;
    for (const [o, i] of index.keys) {
      if (o.length < 5 || digits(o) !== digits(k)) continue; // Toy Story 2 isn't a typo of Toy Story 3
      const room = index.names.has(o) ? max : 1; // nicknames get less slack: kryptonite isn't "kryptonium"
      const d = typos(k, o, room);
      if (d > room) continue;
      if (d < best) (best = d), (at = i), (tie = false);
      else if (d === best && i !== at) tie = true;
    }
  }
  return tie || at < 0 ? { at: -1, loose: false } : { at, loose: true };
}

/**
 * How rare each answer is among the ones that fit: 0 is what everyone says, 100 is what nobody does.
 * Half is its place in the list, half is how many times less known it is than the famous ones.
 * `fame` must run from most to least.
 */
export function rarity(fame: number[]): number[] {
  const n = Math.min(fame.length, 400); // past that, nobody would say it
  if (n < 2) return fame.map(() => 0);
  const top = Math.max(2, fame[0]);
  const low = Math.max(1, fame[n - 1]);
  const span = Math.log(top / low) || 1;
  // The curve is kind in the middle: a decent answer should feel like one.
  return fame.map((v, i) => i >= n ? 100 : Math.round(100 * (0.5 * Math.sqrt(i / (n - 1)) + (0.5 * Math.log(top / Math.max(1, v))) / span) ** 0.8));
}
