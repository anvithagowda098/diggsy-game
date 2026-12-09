# Diggsy

The daily two-minute dig into what the internet is obsessed with. Five rounds drop around 8 pm IST, the same for everyone, built from real data: what the world read, played, streamed and watched yesterday. Then comes one rabbit hole and a share card that gives nothing away.

No login, no database, no server. It costs ₹0 a month to run.

## How it works

```
GitHub Actions, daily ~8 pm IST           GitHub Pages (or Cloudflare Pages)
  npm run dig    → data/digs/<n>.json  →    /            today's Dig, inline in the HTML
  npm run build  → dist/                    /dig/<n>/    every past Dig, answers in the HTML for search
                                            /dig/        the list
```

- **Round builder** (`scripts/build-dig.mts`): every answer comes from data, never from AI.
- **Page builder** (`scripts/pages.mts`): writes each Dig into its own HTML page. A visit needs no data requests.
- **The game** (`src/`): plain TypeScript, about 8 KB of code and styles after compression. System fonts only.
- **Player data** (streak, shields, Burrow, optional name): stays in the player's browser (`localStorage`).

### The five rounds

| # | Round | Data |
|---|---|---|
| 1 | Higher or lower: which did the internet read more about on Wikipedia yesterday? | Wikipedia's most-read articles, worldwide |
| 2 | Who's behind this song? One chart song, four artists | Apple Music's top 50 (US by default; set `DIGGSY_MUSIC_COUNTRY` to change it) |
| 3 | Real or fake: is this a real Wikipedia article? | Wikipedia's Unusual articles. The fake is written by AI if `GROQ_API_KEY` is set; otherwise two real titles swap a word. |
| 4 | Closest guess: yesterday's peak players for one of Steam's top games | Steam's official API |
| 5 | Higher or lower: which trending anime has more fans? | AniList's public API |

The content is global internet culture, not one country. If a source is down, a Wikipedia round ("Higher or lower" or "What is it?") takes its place. The builder leaves out:

- adult content, tragedies, crime and people who have just died
- politics, religion and current wars
- country-specific film, TV and celebrity news (for example Indian film and TV), which tops Wikipedia's charts but doesn't travel
- Steam tools that aren't games (for example Wallpaper Engine)

### On the player's device

- **Streak:** goes up by one for each day's Dig played on its day. Old Digs don't count.
- **Shields:** one is earned for every 7 days in a row, up to 2. A shield covers one missed day.
- **Burrow:** keeps every rabbit hole the player opened.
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
| `GROQ_API_KEY` | secret | Free tier. Writes better fakes for Real or fake. |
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
| Data (Wikipedia, Apple Music, Steam, AniList) | Free, no keys |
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
