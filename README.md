# Diggsy

The daily dig into what the internet is obsessed with: games, music, anime, memes and Wikipedia's weirdest articles. No login, no database, no server. It costs ₹0 a month to run.

Four tabs:

- **Today:** the Daily Dig. Five rounds, the same for everyone, drop around 8 pm IST, then a share card that gives nothing away and one rabbit hole.
- **Clock it:** "Clock the internet", endless lanes with three lives and a personal best per lane: Gamer brain (Steam and Pokémon), On repeat (chart songs and artists' fan counts), Anime arc (shows and characters), Main character (Wikipedia's most read), Meme lore, Real or cap, Side quest (random Wikipedia categories, GitHub repos and books) and Chaos mode (everything mixed). A score link (`/clock/<lane>/?s=12&n=Sam`) dares a friend to beat it.
- **Scroll:** a WikiTok-style feed. Full-screen cards of strange real Wikipedia articles, trending pages, memes, anime, games and songs, with a pop quiz every 3 to 7 cards. Each card is drawn from a random pool, with no weighting. Double-tap or the heart saves a card to the Burrow. When the pools run out, it loads random Wikipedia articles straight from Wikipedia's API.
- **Burrow:** streak, shields, personal bests and saved finds. All of it stays on the device.

The look is "sticker-brutal": cream paper with a dot grid, thick ink outlines, hard shadows, pastel fills and stamp stickers ("Called it", "Cooked"). There are no emojis: every icon is a custom inline SVG in `src/icons.ts`. Nothing on screen names its data source; each card's own link credits it. First-time visitors get one welcome screen with a single Play button. There's a dark mode, and motion follows the device's reduce-motion setting.

## How it works

```
GitHub Actions, daily ~8 pm IST             GitHub Pages (or Cloudflare Pages)
  npm run dig    → data/digs/<n>.json   →     /                 Today (today's Dig inline in the HTML)
                 → public/pools/*.json        /clock/, /clock/<lane>/
  npm run build  → dist/                      /scroll/, /burrow/
                                              /dig/<n>/, /dig/  past Digs, answers in the HTML for search
```

- **Data builder** (`scripts/build-dig.mts`): makes today's Dig and refreshes the twelve pools behind the endless lanes and the feed. Every answer comes from data, never from AI. Each day draws at random from every source, seeded by the date, so no two days follow the same pattern:

  | Pool | Source (all free, no keys) | Random each day |
  |---|---|---|
  | `games` | Steam's most played | |
  | `pokemon` | PokéAPI | 40 of 1,025 |
  | `music` | Apple Music top 100 | 3 countries of 26 (India left out) |
  | `artists` | Deezer fan counts | the artists charting in those countries |
  | `anime`, `characters` | AniList | trending plus random pages |
  | `wiki` | Wikipedia's most read, last 7 days | |
  | `topics` | Wikipedia categories (cryptids, energy drinks, isekai...) | 8 of 61 |
  | `oddities` | Wikipedia's Unusual articles, plus made-up titles | 360 of ~3,500 |
  | `repos` | GitHub search | 3 topics of 30 |
  | `books` | Open Library reader counts | 3 shelves of 22 |
  | `memes` | Wikipedia's "Internet memes introduced in..." | rebuilt weekly |
- **Page builder** (`scripts/pages.mts`): writes every tab as its own HTML page, so links and refreshes work, plus the home-screen ticker.
- **The game** (`src/`): plain TypeScript, no framework, about 17 KB of code and 7 KB of styles after compression, plus the Bricolage Grotesque font (self-hosted). `today.ts`, `clock.ts`, `scroll.ts` and `burrow.ts` are the tabs; `app.ts` routes between them without reloading.
- **Player data** (streak, shields, bests, saved finds, optional name): stays in the player's browser (`localStorage`).

### The five rounds

There's no fixed lineup. The date's seed shuffles fifteen kinds of round and the Dig takes the first five that work, one per source and at most three higher-or-lowers: Wikipedia reads, "What is it?", a song from a random country's chart, real or cap, Steam players (guess or higher-or-lower), anime fans, character fans, artist fans, Pokémon height (guess or higher-or-lower), GitHub stars, book readers, meme views, and a random Wikipedia category. The real-or-cap fake is written by AI if `GROQ_API_KEY` is set; otherwise two real titles swap a word. If a source is down, the Dig simply draws a different round.

The content is global internet culture, not one country. The builder leaves out:

- adult content, tragedies, crime and people who have just died
- politics, religion and current wars
- country-specific film, TV and celebrity news (for example Indian film and TV), which tops Wikipedia's charts but doesn't travel
- Steam tools that aren't games (for example Wallpaper Engine)
- emoji, and text in scripts most players can't read

### On the player's device

- **Streak:** goes up by one for each day's Dig played on its day. Old Digs don't count.
- **Shields:** one is earned for every 7 days in a row, up to 2. A shield covers one missed day.
- **Burrow:** keeps every rabbit hole the player opened and every card they saved from the feed.
- **Personal bests:** one per endless lane.
- **Share link:** `?b=<dig>.<right/wrong bits>.<streak>.<name>`. A friend who opens it sees "Can you beat 4/5?". After they play, they see who won.

## Run it locally

```powershell
npm install
npm run dig        # builds today's Dig into data/digs/
npm run dev        # http://localhost:5173
```

Other commands:

- `npm run dig -- --date 2026-12-09`: build a given day.
- `npm run dig -- --force`: rebuild a day that already exists.
- `npm run dig -- --dry`: print the Dig without saving it.
- `npm run dig -- --pools-only`: refresh the endless-lane and feed pools only.
- `npm run dig -- --fresh-memes`: rebuild the meme pool now instead of weekly.
- `npm run build`: build the site into `dist/`.
- `npm run preview`: serve `dist/` locally.

**Before launch:**

- Delete the test Digs in `data/digs/` so launch day is Dig #1.
- Run `python scripts/assets/make-images.py` once to redraw the icons and the WhatsApp/link preview image (`og.png`).

## Put it online for free (GitHub Pages)

1. Create a **public** repo. Free accounts can only use GitHub Pages on public repos. That is fine here: there are no secrets in the code.
2. Push this folder to the repo's `main` branch.
3. Open the repo's **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Open the **Actions** tab, choose **Daily Dig**, and run it once.

The site is then at `https://<user>.github.io/<repo>/`. From then on it rebuilds by itself every evening.

Optional settings, under **Settings → Secrets and variables → Actions**:

| Name | Kind | What it does |
|---|---|---|
| `DIGGSY_CONTACT` | variable | The site URL or an email for the User-Agent. Wikimedia asks every client for a contact. |
| `GROQ_API_KEY` | secret | Free tier. Writes better fakes for Real or cap. |
| `GOATCOUNTER_URL` | variable | For example `https://diggsy.goatcounter.com/count`. Turns on free, cookie-free counting of plays, shares and link taps. |
| `SITE_URL`, `BASE_PATH` | variables | Set these only with a custom domain: for example `https://diggsy.in` and `/`. |

**Cloudflare Pages instead:**

- It is also free, with unlimited bandwidth, and it works with private repos.
- The site gets a `diggsy.pages.dev` address.
- Set the build command to `npm run build`, the output folder to `dist`, and `BASE_PATH=/`.
- The daily Action still builds and commits the Dig. Cloudflare then rebuilds when the commit lands. Drop the two Pages steps from the workflow.

## What it costs

| Item | Cost |
|---|---|
| Hosting (GitHub Pages or Cloudflare Pages) | Free |
| Daily build (GitHub Actions, about 1 minute a day) | Free |
| Data (Wikipedia, Apple Music, Deezer, Steam, AniList, PokéAPI, GitHub, Open Library) | Free, no keys |
| AI fakes (Groq free tier, 1 call a day) | Free, optional |
| Counting (GoatCounter) | Free, optional |
| Custom domain | Optional. Only cost on this list. |

## Not built yet

These need shared storage, so they are parked while the game stays no-login:

- College League
- friends' scores
- "N played today"
- "Top 12% of players"

When they are needed, a free-tier store (Cloudflare D1/KV or Supabase) can hold anonymous counts without logins.

Also parked:

- **Reddit rounds:** Reddit's official API needs credentials.
- **"Why is it trending?":** cause lines written by AI could be wrong. "What is it?" uses Wikipedia's own descriptions instead.
