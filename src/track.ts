// Free, cookie-free counting with GoatCounter (no consent banner needed).
// Counts at diggsy.goatcounter.com unless VITE_GOATCOUNTER names another endpoint.
// GoatCounter's script skips localhost, so local previews aren't counted.

const ENDPOINT = (import.meta.env.VITE_GOATCOUNTER as string | undefined) || "https://diggsy.goatcounter.com/count";

// Counts asked for before GoatCounter's script has loaded wait here, then go.
const waiting: string[] = [];

export function initTracking() {
  if (!ENDPOINT) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://gc.zgo.at/count.js";
  s.dataset.goatcounter = ENDPOINT;
  s.addEventListener("load", () => waiting.splice(0).forEach(track));
  document.head.append(s);
}

/** Count a named event: dig-start, dig-finish, share-whatsapp, landing-view... */
export function track(name: string) {
  const gc = (window as unknown as { goatcounter?: { count?: (o: object) => void } }).goatcounter;
  if (gc?.count) gc.count({ path: name, title: name, event: true });
  else if (ENDPOINT && waiting.length < 20) waiting.push(name);
}
