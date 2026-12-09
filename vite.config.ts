import { defineConfig } from "vite";
import { loadDigs, renderPage } from "./scripts/pages.mts";

// BASE_PATH is "/" on a custom domain or Cloudflare Pages, "/<repo>/" on GitHub Pages.
const base = process.env.BASE_PATH || "/";

export default defineConfig({
  base,
  build: { target: "es2020" },
  plugins: [
    {
      // In dev, fill the page with a Dig the same way scripts/pages.mts does after a build:
      // "/" is the latest Dig, "/dig/<n>/" a past one, "/dig/" the list.
      name: "diggsy-dev-pages",
      apply: "serve",
      async transformIndexHtml(html, ctx) {
        const digs = await loadDigs();
        if (!digs.length) throw new Error("No Digs yet. Run `npm run dig` first.");
        const latest = digs[digs.length - 1];
        const path = (ctx.originalUrl || ctx.path).split("?")[0].slice(base.length - 1);
        const m = path.match(/^\/dig\/(\d+)\/?$/);
        const past = m && digs.find((d) => d.n === Number(m[1]));
        if (past) return renderPage(html, { mode: "archive", dig: past, latest: latest.n, base });
        if (/^\/dig\/?$/.test(path)) return renderPage(html, { mode: "list", dig: latest, latest: latest.n, base, all: digs });
        return renderPage(html, { mode: "live", dig: latest, latest: latest.n, base });
      },
    },
  ],
});
