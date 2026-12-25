// Everything a player has lives on their own device: no login, no server.
// One key in localStorage; if storage is blocked (private mode), we keep it in memory.

export type Play = {
  picks: (number | null)[]; // what they chose in each round (guess: the number)
  right: boolean[];
  points: number[];
  done: boolean;
};

/** Something they kept: a rabbit hole, a card from Scroll. */
export type Find = { title: string; link: string; img?: string; from?: string; n?: number };

export type State = {
  v: 1;
  plays: Record<string, Play>;
  streak: number;
  best: number;
  lastN: number; // the last live Dig they finished
  shields: number; // each one covers a single missed day
  name: string; // optional, only for share cards
  burrow: Find[]; // saved finds, newest first
  bests: Record<string, number>; // best run in each endless lane
  runs: number; // endless runs played
  asked: string[]; // Train prompts they had lately, newest first
  taught: Record<string, string[]>; // answers Train has shown them, by list
  seen: number; // Scroll cards seen
  intro: boolean; // has seen the welcome screen
  days: number; // different days they've opened Diggsy
  lastDay: string; // the last of those days, on their own clock (YYYY-MM-DD)
};

const KEY = "diggsy:v1";
const MAX_SHIELDS = 2;
const fresh = (): State => ({ v: 1, plays: {}, streak: 0, best: 0, lastN: 0, shields: 0, name: "", burrow: [], bests: {}, runs: 0, asked: [], taught: {}, seen: 0, intro: false, days: 0, lastDay: "" });

export function load(): State {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s?.v === 1) return { ...fresh(), ...s };
  } catch {}
  return fresh();
}

export function save(s: State) {
  // Keep it small: the last 60 plays and 300 finds are plenty.
  const ns = Object.keys(s.plays).map(Number).sort((a, b) => b - a);
  for (const n of ns.slice(60)) delete s.plays[n];
  s.burrow = s.burrow.slice(0, 300);
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

export const isSaved = (s: State, link: string) => s.burrow.some((b) => b.link === link);

/** Save or unsave a find. Returns true when it is now saved. */
export function toggleFind(s: State, f: Find): boolean {
  if (isSaved(s, f.link)) {
    s.burrow = s.burrow.filter((b) => b.link !== f.link);
    save(s);
    return false;
  }
  s.burrow.unshift(f);
  save(s);
  return true;
}

/** Call once when a Dig is finished. Only live Digs (today's) move the streak. */
export function finish(s: State, n: number, live: boolean): { usedShield: boolean; newShield: boolean; streakMoved: boolean } {
  const out = { usedShield: false, newShield: false, streakMoved: false };
  s.plays[n].done = true;
  if (!live || n <= s.lastN) return out;
  if (n === s.lastN + 1) s.streak += 1;
  else if (n === s.lastN + 2 && s.shields > 0) {
    s.shields -= 1;
    s.streak += 1;
    out.usedShield = true;
  } else s.streak = 1;
  s.lastN = n;
  out.streakMoved = true;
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

// ---------- do people come back? ----------
// Counted as plain event names (no ID, nothing about the person), so GoatCounter can say how many
// people came back for a 2nd day or reached a 7-day streak, without knowing who.

/** The days worth a count: 2nd day, 3rd day, a week... */
export const MILESTONES = [2, 3, 5, 7, 14, 30, 60, 100];

const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysBetween = (a: string, b: string) => {
  const t = (x: string) => {
    const [y, m, d] = x.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86_400_000);
};

/**
 * Call once each time the app opens. On the first open of a new day it moves the day count on
 * and returns what to count: "visit-day-1" for someone new, "visit-day-7" on their 7th day,
 * and how long they'd been away ("back-next-day", "back-within-a-week", "back-after-a-week").
 * Opening again the same day returns nothing.
 */
export function markVisit(s: State, now = new Date()): string[] {
  const today = dayOf(now);
  if (s.lastDay === today) return [];
  const out: string[] = [];
  // Players from before this was counted: start them at day 1 today, counting nothing yet.
  const existing = !s.days && (s.seen > 0 || s.runs > 0 || Object.keys(s.plays).length > 0);
  if (existing) {
    s.days = 1;
    s.lastDay = today;
    return out;
  }
  if (s.lastDay) {
    const gap = daysBetween(s.lastDay, today);
    if (gap === 1) out.push("back-next-day");
    else if (gap > 1 && gap <= 7) out.push("back-within-a-week");
    else if (gap > 7) out.push("back-after-a-week");
  }
  s.days += 1;
  s.lastDay = today;
  if (s.days === 1) out.push("visit-day-1");
  else if (MILESTONES.includes(s.days)) out.push(`visit-day-${s.days}`);
  return out;
}
