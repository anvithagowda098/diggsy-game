// Free, cookie-free counting with GoatCounter (no consent banner needed).
// Set VITE_GOATCOUNTER to your endpoint, e.g. https://diggsy.goatcounter.com/count.
// Unset, every call here does nothing.

const ENDPOINT = import.meta.env.VITE_GOATCOUNTER as string | undefined;

export function initTracking() {
  if (!ENDPOINT) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = "https://gc.zgo.at/count.js";
  s.dataset.goatcounter = ENDPOINT;
  document.head.append(s);
}

/** Count a named event: dig-start, dig-finish, share-whatsapp, landing-view... */
export function track(name: string) {
  const gc = (window as unknown as { goatcounter?: { count?: (o: object) => void } }).goatcounter;
  gc?.count?.({ path: name, title: name, event: true });
}
