// Diggsy's own icons: thick round strokes to match the sticker outlines.
// `a` parts take the accent colour (--accent), `k` parts are solid ink.
// The markup is fixed strings, never user data.

const P = {
  // tabs and chrome
  home: `<path d="M3.5 10.5 12 4l8.5 6.5"/><path d="M5.5 9.5V20h13V9.5"/><path class="a" d="M10 20v-5.5h4V20"/>`,
  clock: `<circle class="a" cx="12" cy="13.5" r="7"/><path d="M12 13.5V10M10 2.5h4M12 2.5v4M18.3 6.7l1.4-1.4"/>`,
  feed: `<rect class="a" x="6" y="2.5" width="12" height="19" rx="3"/><path d="M9.3 11 12 8.3l2.7 2.7M12 8.3v7.4"/>`,
  hole: `<ellipse class="a" cx="12" cy="16.5" rx="8.5" ry="3.8"/><ellipse class="k" cx="12" cy="16.9" rx="5.2" ry="1.9"/><path d="M12 3.5v4M7.2 5.8l1.6 2.3M16.8 5.8l-1.6 2.3"/>`,
  spade: `<path class="a" d="M12 21.5c-3.3 0-5.3-2.1-5.3-4.9v-4.8h10.6v4.8c0 2.8-2 4.9-5.3 4.9Z"/><path d="M12 11.8V3.2M9.3 3.2h5.4"/>`,
  // actions
  play: `<path class="k" d="M8 5.2v13.6l10.8-6.8L8 5.2Z"/>`,
  right: `<path d="M4.5 12h15M13.5 6l6 6-6 6"/>`,
  up: `<path d="M12 19.5v-15M6 10.5l6-6 6 6"/>`,
  down: `<path d="M12 4.5v15M6 13.5l6 6 6-6"/>`,
  chevron: `<path d="M6 15l6-6 6 6"/>`,
  open: `<path d="M7 17 17 7M9 7h8v8"/>`,
  x: `<path d="M6 6l12 12M18 6 6 18"/>`,
  check: `<path d="M4.5 12.5 9.5 17.5 19.5 6.5"/>`,
  share: `<path d="M12 14.5V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12"/>`,
  chat: `<path class="a" d="M20 11.5c0 4.1-3.6 7.5-8 7.5a8.6 8.6 0 0 1-3.7-.8L4 19.5l1.2-3.7A7.2 7.2 0 0 1 4 11.5C4 7.4 7.6 4 12 4s8 3.4 8 7.5Z"/>`,
  refresh: `<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.8 4.2v4.3h-4.3"/>`,
  // status
  flame: `<path class="a" d="M12 21.5c3.6 0 6-2.5 6-6 0-4.2-3.6-6.2-4.2-10.3-2.6 1.6-4 4.3-3.8 6.6-1-.6-1.7-1.6-1.9-2.9C6.8 10.4 6 12.5 6 15.5c0 3.5 2.4 6 6 6Z"/>`,
  shield: `<path class="a" d="M12 3 19 5.5v5.8c0 4.6-3 8-7 9.7-4-1.7-7-5.1-7-9.7V5.5L12 3Z"/><path d="M9 12l2 2 4-4.5"/>`,
  heart: `<path class="a" d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z"/>`,
  bolt: `<path class="a" d="M13 2.5 5.5 13.5H12l-1 8 7.5-11H12l1-8Z"/>`,
  trophy: `<path class="a" d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5.2a3 3 0 0 0 2.9 4M16 6h2.8a3 3 0 0 1-2.9 4M12 13v4M8.5 20.5h7M10 17h4v3.5h-4z"/>`,
  sparkle: `<path class="a" d="M12 2.8c.7 4.6 2.9 6.8 7.5 7.5-4.6.7-6.8 2.9-7.5 7.5-.7-4.6-2.9-6.8-7.5-7.5 4.6-.7 6.8-2.9 7.5-7.5Z"/><path d="M19 16.5v4M17 18.5h4"/>`,
  // lanes and pools
  gamepad: `<path class="a" d="M7 8h10a4.5 4.5 0 0 1 4.4 5.4l-.7 3.4a2.4 2.4 0 0 1-4.2 1L15 16H9l-1.5 1.8a2.4 2.4 0 0 1-4.2-1l-.7-3.4A4.5 4.5 0 0 1 7 8Z"/><path d="M8 10.8v3.4M6.3 12.5h3.4"/><circle class="k" cx="15.4" cy="11.4" r="1.05"/><circle class="k" cx="17.4" cy="13.5" r="1.05"/>`,
  vinyl: `<circle cx="12" cy="12" r="9"/><circle class="a" cx="12" cy="12" r="3.4"/><circle class="k" cx="12" cy="12" r=".9"/><path d="M12 5.8a6.2 6.2 0 0 0-6.2 6.2"/>`,
  onigiri: `<path class="a" d="M12 3.8c1.3 0 2.2.7 3 1.9l4.8 8.2c1.4 2.5-.3 5.6-3.2 5.6H7.4c-2.9 0-4.6-3.1-3.2-5.6L9 5.7c.8-1.2 1.7-1.9 3-1.9Z"/><rect class="k" x="8.6" y="13.8" width="6.8" height="5.7" rx=".8"/>`,
  crown: `<path class="a" d="M4 17.5h16l1.2-10-5.2 4.2L12 4.5l-4 7.2-5.2-4.2L4 17.5Z"/><path d="M4.5 21h15"/>`,
  shades: `<circle class="a" cx="12" cy="12" r="9"/><path d="M4.5 10.2h15"/><rect class="k" x="6" y="9.7" width="5" height="3.4" rx=".8"/><rect class="k" x="13" y="9.7" width="5" height="3.4" rx=".8"/><path d="M9.3 16.3c1.7 1.1 3.7 1.1 5.4 0"/>`,
  cap: `<path class="a" d="M3.8 15.2C3.8 9.6 7.4 6 12 6s8.2 3.6 8.2 9.2H3.8Z"/><path d="M12 15.2h9.2c-.5 1.8-2.3 2.8-5 2.8H12"/><path d="M12 6V4.2M9 7.2c-.8 2.2-1 5-1 8"/>`,
  map: `<path class="a" d="M3.8 5.8 9 4l6 2 5.2-1.8v14L15 20l-6-2-5.2 1.8v-14Z"/><path d="M6.8 14.6c1.4-1.9 2.8-.4 4.2-2.2" stroke-dasharray="1.6 2.2"/><path d="M13.8 8.6l3.4 3.4M17.2 8.6l-3.4 3.4"/>`,
  dice: `<rect class="a" x="3.8" y="3.8" width="16.4" height="16.4" rx="4"/><circle class="k" cx="8.6" cy="8.6" r="1.4"/><circle class="k" cx="15.4" cy="8.6" r="1.4"/><circle class="k" cx="12" cy="12" r="1.4"/><circle class="k" cx="8.6" cy="15.4" r="1.4"/><circle class="k" cx="15.4" cy="15.4" r="1.4"/>`,
  star: `<path class="a" d="M12 3.3l2.7 5.4 6 .9-4.4 4.2 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.3 9.6l6-.9L12 3.3Z"/>`,
  mic: `<rect class="a" x="8.8" y="2.8" width="6.4" height="11.4" rx="3.2"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3.5M8.8 21h6.4"/>`,
  ruler: `<rect class="a" x="7.3" y="2.5" width="9.4" height="19" rx="1.6"/><path d="M7.3 6.5h3.2M7.3 10h4.8M7.3 13.5h3.2M7.3 17h4.8"/>`,
  branch: `<circle class="a" cx="6.5" cy="5.5" r="2.3"/><circle class="a" cx="6.5" cy="18.5" r="2.3"/><circle class="a" cx="17.5" cy="7.5" r="2.3"/><path d="M6.5 7.8v8.4M17.5 9.8c0 4.3-5.4 3.1-10 6.5"/>`,
  book: `<path class="a" d="M4.5 5.5c2.5-1.3 5-1.3 7.5 0v14c-2.5-1.3-5-1.3-7.5 0v-14Z"/><path d="M12 5.5c2.5-1.3 5-1.3 7.5 0v14c-2.5-1.3-5-1.3-7.5 0"/>`,
  compass: `<circle cx="12" cy="12" r="9"/><path class="a" d="M16 8 13.4 13.4 8 16l2.6-5.4L16 8Z"/>`,
  // genres
  planet: `<circle class="a" cx="12" cy="12" r="5.6"/><path d="M6.1 13.9C3.4 15.6 2 17.2 2.6 18.1c.9 1.5 6.2-.3 11.6-4.1s9-8.2 8.1-9.7c-.5-.9-2.6-.6-5.3.6"/>`,
  atom: `<ellipse cx="12" cy="12" rx="9.6" ry="3.7"/><ellipse cx="12" cy="12" rx="9.6" ry="3.7" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.6" ry="3.7" transform="rotate(-60 12 12)"/><circle class="a" cx="12" cy="12" r="2.3"/>`,
  leaf: `<path class="a" d="M4.5 19.5C4.5 10 10 4.5 19.5 4.5 19.5 14 14 19.5 4.5 19.5Z"/><path d="M4.5 19.5 13.5 10.5M9.5 14.5h3.6M12.4 11.6V8.2"/>`,
  brain: `<path class="a" d="M12 5.4a3.4 3.4 0 0 0-6.3 1.2 3.4 3.4 0 0 0-1.8 5.9 3.5 3.5 0 0 0 3.3 5.4A3 3 0 0 0 12 19.6Z"/><path class="a" d="M12 5.4a3.4 3.4 0 0 1 6.3 1.2 3.4 3.4 0 0 1 1.8 5.9 3.5 3.5 0 0 1-3.3 5.4A3 3 0 0 1 12 19.6Z"/><path d="M8.2 10.4c1.1.3 1.9 1.1 2.3 2.2M15.8 10.4c-1.1.3-1.9 1.1-2.3 2.2"/>`,
  sigma: `<rect class="a" x="3.5" y="3.5" width="17" height="17" rx="4.2"/><path d="M16 7.6H8.6l4.4 4.4-4.4 4.4H16"/>`,
  chip: `<rect class="a" x="6.5" y="6.5" width="11" height="11" rx="2.2"/><rect class="k" x="10" y="10" width="4" height="4" rx=".7"/><path d="M9.5 3v3.5M14.5 3v3.5M9.5 17.5V21M14.5 17.5V21M3 9.5h3.5M3 14.5h3.5M17.5 9.5H21M17.5 14.5H21"/>`,
  hourglass: `<path class="a" d="M7.2 3.5h9.6c0 4.4-2.9 6-4.8 8.5 1.9 2.5 4.8 4.1 4.8 8.5H7.2c0-4.4 2.9-6 4.8-8.5-1.9-2.5-4.8-4.1-4.8-8.5Z"/><path d="M5.5 3.5h13M5.5 20.5h13"/>`,
  link: `<path d="M10.2 13.8a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.1 1.1"/><path d="M13.8 10.2a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.1-1.1"/>`,
  eye: `<path class="a" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle class="k" cx="12" cy="12" r="3"/>`,
} as const;

export type IconName = keyof typeof P;

/** An inline SVG icon. Decorative unless the caller labels its parent. */
export function icon(name: IconName, cls = ""): SVGSVGElement {
  const t = document.createElement("template");
  t.innerHTML = `<svg class="ico i-${name} ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${P[name]}</svg>`;
  return t.content.firstElementChild as SVGSVGElement;
}

/** A round sticker with an icon in it: lane tiles, empty pictures, the welcome screen. */
export function badge(name: IconName, cls = ""): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = `badge ${cls}`.trim();
  el.setAttribute("aria-hidden", "true");
  el.append(icon(name));
  return el;
}
