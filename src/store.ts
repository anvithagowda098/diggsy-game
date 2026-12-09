// Everything a player has lives on their own device: no login, no server.
// One key in localStorage; if storage is blocked (private mode), we keep it in memory.

export type Play = {
  picks: (number | null)[]; // what they chose in each round (guess: the number)
  right: boolean[];
  points: number[];
  done: boolean;
};

export type State = {
  v: 1;
  plays: Record<string, Play>;
  streak: number;
  best: number;
  lastN: number; // the last live Dig they finished
  shields: number; // each one covers a single missed day
  name: string; // optional, only for the share card
  burrow: { n: number; title: string; link: string }[]; // rabbit holes they opened
};

const KEY = "diggsy:v1";
const MAX_SHIELDS = 2;
const fresh = (): State => ({ v: 1, plays: {}, streak: 0, best: 0, lastN: 0, shields: 0, name: "", burrow: [] });

export function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s?.v === 1) return { ...fresh(), ...s };
  } catch {}
  return fresh();
}

export function save(s: State) {
  // Keep it small: the last 60 plays are plenty.
  const ns = Object.keys(s.plays).map(Number).sort((a, b) => b - a);
  for (const n of ns.slice(60)) delete s.plays[n];
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

/** Call once when a Dig is finished. Only live Digs (today's) move the streak. */
export function finish(s: State, n: number, live: boolean): { usedShield: boolean; newShield: boolean } {
  const out = { usedShield: false, newShield: false };
  s.plays[n].done = true;
  if (!live || n <= s.lastN) return out;
  if (n === s.lastN + 1) s.streak += 1;
  else if (n === s.lastN + 2 && s.shields > 0) {
    s.shields -= 1;
    s.streak += 1;
    out.usedShield = true;
  } else s.streak = 1;
  s.lastN = n;
  if (s.streak % 7 === 0 && s.shields < MAX_SHIELDS) {
    s.shields += 1;
    out.newShield = true;
  }
  s.best = Math.max(s.best, s.streak);
  return out;
}

/** The streak as it stands today: it ends if they missed a day with no shield to cover it. */
export function currentStreak(s: State, latest: number) {
  if (s.lastN >= latest - 1) return s.streak;
  if (s.lastN === latest - 2 && s.shields > 0) return s.streak;
  return 0;
}
