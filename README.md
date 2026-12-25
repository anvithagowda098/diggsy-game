# Diggsy

**You were going to scroll anyway. Brain rot, reversed.**

An endless, WikiTok-random feed of the whole internet: space, physics, weird life, brains, maths, online lore, games, music, stories, words, history, maps, art, plus what the internet is talking about today. Every card explains itself in a few lines and links out. A pop quiz drops in every few swipes. No login, no database, no server. It costs ₹0 a month to run.

Four tabs:

- **Scroll** (home, `/`): full-screen cards, half internet culture and half random: of every two cards, one is what the internet is into now and one is a random find, in either order. Within its half, each card picks a source at random, with no ranking. Each card has a kicker (what it is), a title, a short explanation and link chips. A pop quiz drops in every 3 to 7 cards, half of them about this week online. Double-tap or the heart saves a card to the Burrow. When the day's cards run out, it loads random Wikipedia articles live.
- **Daily** (`/daily/`): the Daily Dig. Five questions, the same for everyone: three about internet culture and two about the stranger parts of the wider world one day, two and three the next. They come from the content engine below. Then a share card that gives nothing away.
- **Train** (`/train/`): typed practice for daily trivia games. Five prompts, 30 seconds each: *Empty the room* (rare answers win), *Pack the room* (obvious ones win) and *Lost on the map* (countries). Answers and their rarity come from Wikipedia (`npm run gym` rebuilds the lists in `public/gym`). Two endless quizzes with three lives sit below them: This week online, and Chaos mode, which draws from every genre. Each question picks a format at random first (never the same one twice running). A score link dares a friend to beat it. The old Endless page and lane addresses still open.
- **Burrow:** streak, personal bests and saved finds. All of it stays on the device.

The look is "sticker-brutal": cream paper with a dot grid, thick ink outlines, hard shadows, pastel fills and stamp stickers. There are no emojis: every icon is a custom inline SVG in `src/icons.ts`. First-time visitors get one welcome screen with a single button. There's a dark mode, and motion follows the device's reduce-motion setting.

## How it works

```
GitHub Actions, twice a day                 Cloudflare Pages (diggsy.pages.dev)
  npm run dig    → public/feed/*.json   →     /                 Scroll
                 → public/qs/*.json           /daily/           the Daily Dig (inline in the HTML)
                 → public/pools/*.json        /clock/, /clock/<lane>/
                 → data/digs/<n>.json         /burrow/, /scroll/ (old links)
  npm run build  → dist/                      /dig/<n>/, /dig/  past Digs, answers in the HTML for search
```

### The feed (`scripts/feed.mts`)

All sources are official, free and keyless. Each day draws from them at random, seeded by the date.

| Feed | Source |
|---|---|
| `trends` | After School's Gen Z briefing (each blurb links the original story), Bluesky's entertainment trends, and Google searches about films, music, games and creators (sports, weather and local news left out) |
| `pulse` | Where trends get written up: Garbage Day, Embedded, Links I Would Gchat You, User Mag, Etymology Nerd, Dazed, Nylon, Mashable, Tubefilter, Kotaku, Polygon, Pitchfork and more |
| `tiktok` | Dexerto and Mashable's TikTok stories, Wikipedia's lists of TikTok trends and viral videos |
| `newmemes` | Know Your Meme's feeds, Wikipedia's memes of this year and last |
| `booktok` | Novels trending on Open Library this week, Book Riot, Reactor, Electric Literature |
| `youtube` | Channels about the internet, fandom and pop culture (Know Your Meme, Defunctland, Mina Le, Drew Gooden...) |
| `aesthetics`, `slang`, `lore` | Wikipedia's internet aesthetics and microgenres, Gen Z and internet slang, internet mysteries and fads |
| `rituals` | What people do at this time of year (twelve grapes, lemon pigs, first-footing), luck, superstitions, food trends |
| `nicheart`, `webfinds` | Colossal, It's Nice That, Creative Boom, designboom and outsider art; Laughing Squid, Neatorama, Waxy, Messy Nessy, Kottke |
| `reads` | ~40 science, ideas and history feeds: Quanta, Nautilus, Atlas Obscura, Public Domain Review, Aeon, Psyche, The Pudding, Our World in Data, Construction Physics, Works in Progress, xkcd... (26 a day) |
| `hn` | Hacker News front page, with each link's own description |
| `watch` | YouTube channel feeds of ~35 explainers: Veritasium, Kurzgesagt, 3Blue1Brown, Tom Scott, Technology Connections, Adam Neely, NativLang... (22 a day) |
| `facts` | Wikipedia's "Did you know" hooks: today's and two random archive months |
| `myths` | Wikipedia's lists of common misconceptions |
| `today` | On this day (Wikimedia feed) |
| `words` | Wikipedia's lists of English words by origin, plus word categories |
| `art` | Cleveland Museum of Art open access (CC0): random works with their "did you know" notes |
| `space` ... `weird` | 12 genres of Wikipedia categories (black holes, extremophiles, cognitive biases, esoteric programming languages, phantom islands, cryptids...), 3 to 5 random categories each a day |

The rows from `trends` to `webfinds` are the culture half (`scripts/culture.mts`); `node scripts/try-culture.mts` builds just those and prints some cards. Wikipedia's lists are ranked by how much people read each page this month. TikTok, Reddit, X and Instagram have no free open feed, so their trends arrive through the sites and newsletters that cover them. The culture pools in `public/pools/` (Steam, AniList, Apple Music charts from 3 random countries, GitHub, memes, Wikipedia's most read and Unusual articles) are mixed into the feed too.

### The questions (`scripts/quiz.mts`)

Every answer key is computed from data, never written by AI:

| Format | Data |
|---|---|
| Which is bigger | Wikidata (rivers, mountains, countries' area and population, islands, moons and planets, the density of well-known metals); exact arithmetic for maths (2¹⁰ vs 10³, 10! vs 2²²...) |
| Which came first | Wikidata release and founding dates (games, programming languages, websites, companies, books, films) |
| What links these three | three pages from one Wikipedia category; wrong answers are categories none of the three belong to |
| Word origins | Wikipedia's word-origin lists (words on more than one list are left out; only words people actually read about) |
| Phobias | Wikipedia's list of phobias |
| Spot the real one | a "Did you know" fact next to a copy with one number changed |
| Myth or fact | a misconception from Wikipedia's lists, reworded by `openai/gpt-oss-120b` and checked blind by `qwen/qwen3.8-27b`; anything that fails is dropped. Only runs when `GROQ_API_KEY` is set |
| Whose flag, Capitals, Money talk | Wikidata: current sovereign states' flags, capitals and currencies (countries with two capitals or two currencies are left out) |
| Where in the world | Wikidata landmarks (castles, temples, bridges, towers, waterfalls...) with a photo; pick the country |
| Who made it | Wikidata video games and their one developer |
| When did this happen | Wikipedia's On this day events, with four years to pick from |
| Guess the year | Wikidata dates (Daily Dig only, when trends run thin) |

Wikidata answers are cached in `data/wikidata.json` for a week; a query that times out keeps last week's rows. Disputed dates (when an element was "discovered", when the bicycle was "invented") are left out on purpose.

### The content engine (`scripts/engine/`)

Keeps the Daily Dig in good questions without anybody having to review them. A cloud Claude task runs every morning, follows [`scripts/engine/WEEKLY.md`](scripts/engine/WEEKLY.md) and stops at once if there are enough. (Free AI models were tried first. Their questions weren't good enough.)

1. **Discovery** (`find.mts`, `sources.mts`): 77 open feeds, Lemmy, Google Trends and Bluesky. There is no list of topics. The same story in several places counts as one subject, and `judge.mts` counts places and dates to get hundreds of finds down to a list worth reading. Claude also searches the web itself.
2. **Memory** (`memory.mts`): `data/engine/memory.json` remembers what was asked; a used subject stays away for 180 days.
3. **Proof** (`evidence.mts`): every question needs two separate sites telling the same story. Social posts can start a question but never settle one. Pages are only read where `robots.txt` allows it.
4. **Writing** (`voice.mts`, `write.mts`): Claude writes from the two sources and quotes both word for word. Code checks the quotes, the lengths, the wording and the mix.
5. **The inbox** (`data/engine/new/`): the task adds one file and touches nothing else. The next daily build checks each question again, takes the good ones into the reserve and removes the file.
6. **Choosing** (`bank.mts`): questions wait in `data/engine/bank.json`, up to 80 of them. Each day takes five, trends first, keeping the balance over the last seven Digs and mixing areas, shapes and sources. Two days later they join Scroll and Endless.

`node scripts/weekly.mts stock` says how many are left. When it's under five days' worth, the daily build's last job fails on purpose, so GitHub sends an email.

Digs are built a day or two early and appear at 8 pm IST by the visitor's clock, so a late or failed run doesn't matter. If the reserve ever runs dry, Digs come from the week's trends.

`ai.mts` is only used to reword myths for "Myth or fact". It keeps a ledger of every AI request and stops at 80 requests and 150,000 tokens per model in any 24 hours, below Groq's free limits of 100 and 200,000. `npm test` checks this and the other promises above.

### This week online (`scripts/trends.mts`)

The "This week online" lane, and what the Daily falls back on. All sources are free and keyless:

- Wikipedia's "Internet memes introduced in" this year and last (6-7, aura farming, Italian brainrot, Clanker...), ranked by how much they were read in the last 30 days
- Wikipedia's most read articles of the last 7 days: who and what everyone looked up
- Google Trends daily searches (6 English-speaking countries) with the news story behind each, Bluesky's trending topics with their summaries
- Know Your Meme, Dexerto and Tubefilter headlines

| Format | Answer comes from |
|---|---|
| What it means | the meme's own Wikipedia definition; wrong answers are other memes' definitions |
| Where it blew up | the platform the meme's article names first (TikTok, Roblox, Twitch...); wrong answers are platforms the article never mentions |
| Name the meme | the meme's picture |
| Who's this | a photo of someone everyone looked up this week; wrong answers are other trending people in the same line of work |
| What is it | the Wikipedia short description of a trending film, show, game or song |
| Why it's trending | the news story Google or Bluesky attached to the trend; wrong answers are other trends' stories with their names hidden |
| Fill the headline | a Know Your Meme, Dexerto or Tubefilter headline with a trending name blanked out |

TikTok, Instagram and X have no open feed; their trends arrive through these outlets.

The builder leaves out adult content, tragedies, crime, politics, religion, current wars, sports results, country-specific celebrity news, emoji, and text in scripts most players can't read.

### On the player's device

- **Streak:** goes up by one for each day's Dig played on its day. Old Digs don't count.
- **Shields:** one is earned for every 7 days in a row, up to 2. A shield covers one missed day. They work quietly: the player only hears about one when it saves their streak.
- **Burrow:** keeps every card they saved from the feed.
- **Personal bests:** one per Train round and endless quiz.
- **Share link:** `/daily/?b=<dig>.<right/wrong bits>.<streak>.<name>`. A friend who opens it sees "Can you beat 4/5?". After they play, they see who won.

## Run it locally

```powershell
npm install
npm run dig        # builds the feed, questions, pools and today's Dig (about 8 minutes)
npm run dev        # http://localhost:5173
```

Other commands:

- `npm run dig -- --date 2026-12-09`: build a given day.
- `npm run dig -- --force`: rebuild a day that already exists.
- `npm run dig -- --dry`: print the Dig without saving it.
- `npm run dig -- --pools-only`: refresh the feed, questions and pools; leave the Dig alone.
- `node scripts/try-feed.mts`: build only the feed and the questions.
- `npm run dig -- --fresh-memes`: rebuild the meme pool now instead of weekly.
- `npm run build`: build the site into `dist/`.
- `npm run preview`: serve `dist/` locally.

**Before launch:**

- Delete the test Digs in `data/digs/` so launch day is Dig #1.
- The link preview (`public/og.png`) and the home-screen icons are drawn from `scripts/assets/og.html` and `scripts/assets/icon.html`. To redraw one, screenshot it with Chrome or Edge in headless mode at its size, for example `msedge --headless=new --window-size=1200,630 --screenshot=public/og.png scripts/assets/og.html`. Headless browsers won't open a window under about 500px, so draw `icon-512.png` and shrink it to make `apple-touch-icon.png` (180×180).

## Where it lives

The site is at **https://diggsy.pages.dev**, on Cloudflare Pages (free). Cloudflare builds it with `npm run build` into `dist` on every push to `main`, including the evening commit with the new Dig. During those builds Cloudflare sets `CF_PAGES`, and the build then uses `https://diggsy.pages.dev` as the site address. Node 24 comes from `.node-version`.

The GitHub Pages copy at `anvithagowda098.github.io/diggsy-game` still builds every evening, but only to send people on. A script at the top of every page moves visitors to the same page on diggsy.pages.dev. Their streak and saved finds travel in the link's `#fragment`, which never reaches a server, and the new address keeps them only if it has nothing saved yet.

Visits are counted, cookie-free, at `diggsy.goatcounter.com`. To see whether people come back, the app also sends plain event names, worked out on the player's own device from what it already stores, with no ID or anything about the person: `visit-day-1` for someone new, `visit-day-2`/`3`/`5`/`7`/`14`/`30`… on their nth different day, `back-next-day`, `back-within-a-week` or `back-after-a-week` once per day they return, and `streak-2`/`3`/`5`/`7`… when a Daily streak reaches that length.

## Put a copy online for free (GitHub Pages)

1. Create a **public** repo. Free accounts can only use GitHub Pages on public repos. That is fine here: there are no secrets in the code.
2. Push this folder to the repo's `main` branch.
3. Open the repo's **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Open the **Actions** tab, choose **Daily Dig**, and run it once.

The site is then at `https://<user>.github.io/<repo>/`. From then on it rebuilds by itself every evening.

Optional settings, under **Settings → Secrets and variables → Actions**:

| Name | Kind | What it does |
|---|---|---|
| `DIGGSY_CONTACT` | variable | The site URL or an email for the User-Agent. Wikimedia asks every client for a contact. |
| `GROQ_API_KEY` | secret | Optional, free tier. Rewords myths for "Myth or fact". Without it there are just none of those. |
| `GOATCOUNTER_URL` | variable | Where visits are counted. Defaults to `https://diggsy.goatcounter.com/count`. |
| `SITE_URL`, `BASE_PATH` | variables | The home address. Defaults to `https://diggsy.pages.dev`; change both for a custom domain, for example `https://diggsy.app` and `/`. |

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
