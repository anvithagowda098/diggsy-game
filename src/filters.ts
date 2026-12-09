// What stays out of a light, quick game. Used by the daily build and by the
// Scroll feed, which loads extra random articles in the browser.

// Adult stuff, tragedies and crime.
export const SKIP =
  /\b(xxx\w*|porn\w*|sex\w*|nude\w*|naked|rape\w*|murder\w*|kill\w*|massacre\w*|genocide|terror\w*|suicide\w*|lynch\w*|assassinat\w*|shooting\w*|bomb\w*|stampede|crash\w*|accident\w*|death\w*|dead|died|slur\w*|onlyfans|escort\w*|hentai|erotic\w*|ecchi|incest|nsfw|abuse\w*|attack\w*|riot\w*|holocaust|slave\w*|torture\w*|execution\w*|fraud\w*|convicted|criminal|militant|nazi\w*|hitler|cancer|disease|pandemic|famine|phallic|phallus|penis\w*|genital\w*|testic\w*|nipple\w*|condom\w*|fetish\w*|brothel\w*|prostitut\w*|orgasm\w*|masturbat\w*|drugs?|cartel\w*|narco\w*|cocaine|heroin|incel\w*|hypergam\w*|manosphere|red pill|alt-right|4chan|8chan|warlord\w*|brutal\w*|ruthless\w*|dictator\w*|tyrant\w*|cannibal\w*|kidnap\w*|hostage\w*|corpse\w*|mutilat\w*|war crimes?|prison\w*|imprison\w*|jail\w*|detained|espionage|spying|sentenced)\b/i;

// Politics, religion, crude words, and this year's news wars ("2026 ... conflict"),
// but not Star Wars or the Emu War.
export const POLITICS =
  /\b(israel\w*|palestin\w*|gaza|hamas|zionis\w*|politic\w*|election\w*|senator|congress\w*|parliament\w*|presiden\w*|prime minister|minister|governor|mayor|activist|diplomat|monarch|relig\w*|church\w*|mosque\w*|temple\w*|christ|jesus|allah|muhammad|prophet|islam\w*|muslim\w*|hindu\w*|christianity|jewish|judaism|bible|quran|saints?|blasphem\w*|piss\w*|shit\w*|fuck\w*|social credit)\b|\b(19|20)\d\d\b[^.]*\b(war|invasion|conflict|airstrikes?|protests?|crisis)\b/i;

// Country-coded film, TV and celebrity news doesn't travel; the internet-wide stuff does.
export const LOCAL =
  /\b(India|Indian|Hindi|Tamil|Telugu|Malayalam|Kannada|Marathi|Bengali|Punjabi|Gujarati|Bollywood|Tollywood|Kollywood|Bhojpuri|Pakistan\w*|Bangladesh\w*|Kashmir\w*|Bigg Boss)\b/i;

// What a 20-year-old online actually talks about.
export const POP =
  /\b(video game|game|games|film|movie|series|show|anime|manga|webtoon|comic|superhero|rapper|singer|musician|band|album|song|k-pop|girl group|boy group|youtuber|streamer|influencer|tiktok|content creator|footballer|basketball|tennis|wrestl\w*|formula one|racing driver|esports|athlete|actor|actress|model|comedian|company|app|software|chatbot|artificial intelligence|social media|website|smartphone|console|telescope|spacecraft|rocket|meme|internet|cryptocurrency|top-level domain|festival|tournament|championship|league|cup|marvel|dc comics|pok[eé]mon|nintendo|playstation|xbox)\b/i;

/** True when a title and its text are fine for the game. */
export const okay = (text: string) => !SKIP.test(text) && !POLITICS.test(text);
