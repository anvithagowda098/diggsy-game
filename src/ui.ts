// Small UI helpers shared by every screen. Text always goes in as text, never as HTML.

export type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Child[]) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = String(v);
    else if (k === "text") el.textContent = String(v);
    else if (k === "style") el.setAttribute("style", String(v));
    else if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c != null && c !== false) el.append(c);
  return el;
}

export const BASE = import.meta.env.BASE_URL; // always ends with "/"

// Internet-style numbers: 52.7K, 1.1M. `exact` where the digits matter.
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const fmt = (n: number) => (n >= 10000 ? compact.format(n) : n.toLocaleString("en-US"));
export const exact = (n: number) => n.toLocaleString("en-US");
export const nice = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export const linkText = (url: string) =>
  /music\.apple|deezer/.test(url) ? "Play it" : /steampowered/.test(url) ? "See the game" : /github\.com/.test(url) ? "See the repo" : "Read more";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const rand = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
export function shuffle<T>(a: T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// The words on the stamp. Randomness keeps it from getting stale.
export const W_WORDS = ["W", "Ate", "Clocked", "Big brain", "No notes", "Called it", "Slay", "Easy"];
export const L_WORDS = ["L", "Nope", "Not it", "Plot twist", "Oof", "Down bad", "Cooked"];

export const COLORS = ["lime", "pink", "blue", "orange", "lilac", "mint", "yellow"];

/** A picture from a public CDN: lazy, no referrer, one retry (phones drop images on mobile data), then it removes itself. */
export function pic(src: string | undefined, alt = "", cls = ""): HTMLImageElement | null {
  if (!src) return null;
  const el = h("img", { src, alt, class: cls || null, loading: "lazy", decoding: "async", referrerpolicy: "no-referrer" }) as HTMLImageElement;
  let retried = false;
  el.addEventListener("error", () => {
    if (!retried) {
      retried = true;
      setTimeout(() => (el.src = `${src}${src.includes("?") ? "&" : "?"}retry=1`), 1500);
      return;
    }
    const box = el.closest(".pic, .polaroid, .art, .banner, .saved-card, .hole, .quiz-pic");
    el.remove();
    box?.classList.add("noimg");
  });
  return el;
}

/** A short buzz on phones that support it. */
export function buzz(pattern: number | number[] = 12) {
  try {
    // Browsers refuse (and log an error) before the first tap.
    if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === false) return;
    navigator.vibrate?.(pattern);
  } catch {}
}

/** Paper confetti from an element. */
export function boom(from: Element | null) {
  if (!from || calm()) return;
  const r = from.getBoundingClientRect();
  const wrap = h("div", { class: "boom", style: `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px` });
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * 2 * i) / 16 + Math.random() * 0.4;
    const d = 70 + Math.random() * 90;
    wrap.append(
      h("i", {
        style: `--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 40}px;--rot:${Math.random() * 540 - 270}deg;background:var(--${rand(COLORS)})`,
      }),
    );
  }
  document.body.append(wrap);
  setTimeout(() => wrap.remove(), 1000);
}

/** Count a number up into an element, internet-style. */
export function countUp(el: HTMLElement, to: number, format: (n: number) => string = fmt, ms = 700) {
  if (calm() || to < 10) {
    el.textContent = format(to);
    return;
  }
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    const eased = 1 - Math.pow(1 - k, 3);
    el.textContent = format(Math.round(to * eased));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let toastTimer = 0;
/** A sticker-style note near the bottom of the screen. */
export function toast(text: string) {
  let zone = document.querySelector<HTMLElement>(".toast-zone");
  if (!zone) {
    zone = h("div", { class: "toast-zone", role: "status", "aria-live": "polite" });
    document.body.append(zone);
  }
  zone.replaceChildren(h("div", { class: "toast", text }));
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => zone!.replaceChildren(), 2400);
}

const canShare = typeof navigator.share === "function";

/** Native share sheet where there is one, otherwise copy. */
export async function shareOut(text: string, url?: string) {
  if (canShare) {
    try {
      await navigator.share(url ? { text, url } : { text });
      return "shared";
    } catch {
      return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(url ? `${text} ${url}` : text);
    toast("Copied");
    return "copied";
  } catch {
    toast("Couldn't copy that");
    return "failed";
  }
}

export const whatsapp = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
