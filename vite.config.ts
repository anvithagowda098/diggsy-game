import { defineConfig } from "vite";
import { loadDigs, loadTicker, renderPage, routeOf, splitDigs } from "./scripts/pages.mts";

// BASE_PATH is "/" on a custom domain or Cloudflare Pages, "/<repo>/" on GitHub Pages.
const base = process.env.BASE_PATH || "/";

export default defineConfig({
  base,
  build: { target: "es2020" },
  plugins: [
    {
      // In dev, fill each page the same way scripts/pages.mts does after a build.
      name: "diggsy-dev-pages",
      apply: "serve",
      async transformIndexHtml(html, ctx) {
        const { out: digs, next } = splitDigs(await loadDigs());
        if (!digs.length) throw new Error("No Digs yet. Run `npm run dig` first.");
        const path = (ctx.originalUrl || ctx.path).split("?")[0];
        const r = routeOf(path, base, digs);
        return renderPage(html, { ...r, today: digs[digs.length - 1], next, base, ticker: await loadTicker(), all: digs });
      },
    },
  ],
});
