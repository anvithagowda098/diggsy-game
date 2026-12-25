// Countries for the typed rounds: the 193 UN members, the two observers, Kosovo and Taiwan,
// and prompts about them. Who fits what is written out by hand (and was checked against a second
// source): Wikidata counts sea borders as borders and misses official languages.

import type { GymAsk, GymFile, GymItem } from "../src/types.ts";

const BY_CONTINENT: Record<string, string> = {
  Africa: "Algeria|Angola|Benin|Botswana|Burkina Faso|Burundi|Cape Verde|Cameroon|Central African Republic|Chad|Comoros|Democratic Republic of the Congo|Republic of the Congo|Djibouti|Egypt|Equatorial Guinea|Eritrea|Eswatini|Ethiopia|Gabon|The Gambia|Ghana|Guinea|Guinea-Bissau|Ivory Coast|Kenya|Lesotho|Liberia|Libya|Madagascar|Malawi|Mali|Mauritania|Mauritius|Morocco|Mozambique|Namibia|Niger|Nigeria|Rwanda|São Tomé and Príncipe|Senegal|Seychelles|Sierra Leone|Somalia|South Africa|South Sudan|Sudan|Tanzania|Togo|Tunisia|Uganda|Zambia|Zimbabwe",
  Asia: "Afghanistan|Armenia|Azerbaijan|Bahrain|Bangladesh|Bhutan|Brunei|Cambodia|China|Cyprus|Georgia (country)|India|Indonesia|Iran|Iraq|Israel|Japan|Jordan|Kazakhstan|Kuwait|Kyrgyzstan|Laos|Lebanon|Malaysia|Maldives|Mongolia|Myanmar|Nepal|North Korea|Oman|Pakistan|Palestine|Philippines|Qatar|Saudi Arabia|Singapore|South Korea|Sri Lanka|Syria|Taiwan|Tajikistan|Thailand|Timor-Leste|Turkey|Turkmenistan|United Arab Emirates|Uzbekistan|Vietnam|Yemen",
  Europe: "Albania|Andorra|Austria|Belarus|Belgium|Bosnia and Herzegovina|Bulgaria|Croatia|Czech Republic|Denmark|Estonia|Finland|France|Germany|Greece|Hungary|Iceland|Republic of Ireland|Italy|Kosovo|Latvia|Liechtenstein|Lithuania|Luxembourg|Malta|Moldova|Monaco|Montenegro|Netherlands|North Macedonia|Norway|Poland|Portugal|Romania|Russia|San Marino|Serbia|Slovakia|Slovenia|Spain|Sweden|Switzerland|Ukraine|United Kingdom|Vatican City",
  "North America": "Antigua and Barbuda|The Bahamas|Barbados|Belize|Canada|Costa Rica|Cuba|Dominica|Dominican Republic|El Salvador|Grenada|Guatemala|Haiti|Honduras|Jamaica|Mexico|Nicaragua|Panama|Saint Kitts and Nevis|Saint Lucia|Saint Vincent and the Grenadines|Trinidad and Tobago|United States",
  "South America": "Argentina|Bolivia|Brazil|Chile|Colombia|Ecuador|Guyana|Paraguay|Peru|Suriname|Uruguay|Venezuela",
  Oceania: "Australia|Fiji|Kiribati|Marshall Islands|Federated States of Micronesia|Nauru|New Zealand|Palau|Papua New Guinea|Samoa|Solomon Islands|Tonga|Tuvalu|Vanuatu",
};
// Countries people place in either of two continents: a fair answer for both.
const ALSO: Record<string, string> = { Europe: "Turkey|Georgia (country)|Armenia|Azerbaijan|Cyprus|Kazakhstan", Asia: "Russia|Egypt", Oceania: "Timor-Leste|Indonesia" };

export const COUNTRY_TITLES = Object.values(BY_CONTINENT).flatMap((s) => s.split("|"));

const SHOWN: Record<string, string> = { "Republic of Ireland": "Ireland", "Federated States of Micronesia": "Micronesia", "The Bahamas": "Bahamas", "The Gambia": "Gambia", "Democratic Republic of the Congo": "DR Congo" };
const EXTRA: Record<string, string[]> = {
  "Democratic Republic of the Congo": ["Democratic Republic of the Congo", "DRC", "Congo", "Congo Kinshasa", "Zaire"],
  "Republic of the Congo": ["Congo Brazzaville", "Congo Republic"],
  "United Kingdom": ["UK", "Britain", "Great Britain", "England", "Scotland", "Wales", "Northern Ireland"],
  "United States": ["USA", "US", "America", "United States of America"],
  "United Arab Emirates": ["UAE", "Emirates"],
  "Czech Republic": ["Czechia"],
  Netherlands: ["Holland"],
  "Ivory Coast": ["Côte d'Ivoire"],
  Eswatini: ["Swaziland"],
  Myanmar: ["Burma"],
  "Cape Verde": ["Cabo Verde"],
  "Timor-Leste": ["East Timor"],
  Turkey: ["Türkiye"],
  "North Macedonia": ["Macedonia"],
  "Vatican City": ["Vatican", "Holy See"],
  "Bosnia and Herzegovina": ["Bosnia"],
  "Trinidad and Tobago": ["Trinidad"],
  "Antigua and Barbuda": ["Antigua"],
  "Saint Vincent and the Grenadines": ["Saint Vincent"],
  "Saint Kitts and Nevis": ["Saint Kitts"],
  "São Tomé and Príncipe": ["São Tomé"],
  "Central African Republic": ["CAR"],
  "Papua New Guinea": ["PNG"],
  "South Korea": ["Korea"],
  "Sri Lanka": ["Ceylon"],
  Iran: ["Persia"],
  Palestine: ["State of Palestine"],
  Taiwan: ["Republic of China"],
};

const LANDLOCKED = "Afghanistan|Andorra|Armenia|Austria|Azerbaijan|Belarus|Bhutan|Bolivia|Botswana|Burkina Faso|Burundi|Central African Republic|Chad|Czech Republic|Eswatini|Ethiopia|Hungary|Kazakhstan|Kosovo|Kyrgyzstan|Laos|Lesotho|Liechtenstein|Luxembourg|Malawi|Mali|Moldova|Mongolia|Nepal|Niger|North Macedonia|Paraguay|Rwanda|San Marino|Serbia|Slovakia|South Sudan|Switzerland|Tajikistan|Turkmenistan|Uganda|Uzbekistan|Vatican City|Zambia|Zimbabwe";
const ISLANDS = "Antigua and Barbuda|The Bahamas|Bahrain|Barbados|Brunei|Cape Verde|Comoros|Cuba|Cyprus|Dominica|Dominican Republic|Timor-Leste|Federated States of Micronesia|Fiji|Grenada|Haiti|Iceland|Indonesia|Republic of Ireland|Jamaica|Japan|Kiribati|Madagascar|Maldives|Malta|Marshall Islands|Mauritius|Nauru|New Zealand|Palau|Papua New Guinea|Philippines|Saint Kitts and Nevis|Saint Lucia|Saint Vincent and the Grenadines|Samoa|São Tomé and Príncipe|Seychelles|Singapore|Solomon Islands|Sri Lanka|Taiwan|Tonga|Trinidad and Tobago|Tuvalu|United Kingdom|Vanuatu";
// The line itself, or their sea, crosses it.
const EQUATOR = "Ecuador|Colombia|Brazil|São Tomé and Príncipe|Gabon|Republic of the Congo|Democratic Republic of the Congo|Uganda|Kenya|Somalia|Maldives|Indonesia|Kiribati";
// Land borders only. France touches Brazil through French Guiana.
const NEIGHBOURS: Record<string, string> = {
  Russia: "Norway|Finland|Estonia|Latvia|Lithuania|Poland|Belarus|Ukraine|Georgia (country)|Azerbaijan|Kazakhstan|China|Mongolia|North Korea",
  China: "Afghanistan|Bhutan|India|Kazakhstan|North Korea|Kyrgyzstan|Laos|Mongolia|Myanmar|Nepal|Pakistan|Russia|Tajikistan|Vietnam",
  Brazil: "Argentina|Bolivia|Colombia|Guyana|Paraguay|Peru|Suriname|Uruguay|Venezuela|France",
  Germany: "Austria|Belgium|Czech Republic|Denmark|France|Luxembourg|Netherlands|Poland|Switzerland",
  "DR Congo": "Angola|Burundi|Central African Republic|Republic of the Congo|Rwanda|South Sudan|Tanzania|Uganda|Zambia",
  Austria: "Czech Republic|Germany|Hungary|Italy|Liechtenstein|Slovakia|Slovenia|Switzerland",
  Turkey: "Armenia|Azerbaijan|Bulgaria|Georgia (country)|Greece|Iran|Iraq|Syria",
  "Saudi Arabia": "Iraq|Jordan|Kuwait|Oman|Qatar|United Arab Emirates|Yemen",
  Hungary: "Austria|Croatia|Romania|Serbia|Slovakia|Slovenia|Ukraine",
  Mali: "Algeria|Burkina Faso|Guinea|Ivory Coast|Mauritania|Niger|Senegal",
  Niger: "Algeria|Benin|Burkina Faso|Chad|Libya|Mali|Nigeria",
  Zambia: "Angola|Botswana|Democratic Republic of the Congo|Malawi|Mozambique|Namibia|Tanzania|Zimbabwe",
  Sudan: "Central African Republic|Chad|Egypt|Eritrea|Ethiopia|Libya|South Sudan",
};
const SPEAKS: Record<string, string> = {
  French: "Belgium|Benin|Burkina Faso|Burundi|Cameroon|Canada|Central African Republic|Chad|Comoros|Democratic Republic of the Congo|Republic of the Congo|Djibouti|Equatorial Guinea|France|Gabon|Guinea|Haiti|Ivory Coast|Lebanon|Luxembourg|Madagascar|Mali|Mauritius|Monaco|Niger|Rwanda|Senegal|Seychelles|Switzerland|Togo|Vanuatu",
  Spanish: "Argentina|Belize|Bolivia|Chile|Colombia|Costa Rica|Cuba|Dominican Republic|Ecuador|El Salvador|Equatorial Guinea|Guatemala|Honduras|Mexico|Nicaragua|Panama|Paraguay|Peru|Spain|Uruguay|Venezuela",
  Portuguese: "Angola|Brazil|Cape Verde|Equatorial Guinea|Guinea-Bissau|Mozambique|Portugal|São Tomé and Príncipe|Timor-Leste",
  Arabic: "Algeria|Bahrain|Chad|Comoros|Djibouti|Egypt|Eritrea|Iraq|Jordan|Kuwait|Lebanon|Libya|Mauritania|Morocco|Oman|Palestine|Qatar|Saudi Arabia|Somalia|Sudan|Syria|Tunisia|United Arab Emirates|Yemen",
};
const DOLLAR = "Antigua and Barbuda|Australia|The Bahamas|Barbados|Belize|Brunei|Canada|Dominica|Ecuador|El Salvador|Fiji|Grenada|Guyana|Jamaica|Kiribati|Liberia|Marshall Islands|Federated States of Micronesia|Namibia|Nauru|New Zealand|Palau|Panama|Saint Kitts and Nevis|Saint Lucia|Saint Vincent and the Grenadines|Singapore|Solomon Islands|Suriname|Taiwan|Timor-Leste|Trinidad and Tobago|Tuvalu|United States|Zimbabwe";
const FRANC = "Benin|Burkina Faso|Burundi|Cameroon|Central African Republic|Chad|Comoros|Republic of the Congo|Democratic Republic of the Congo|Djibouti|Equatorial Guinea|Gabon|Guinea|Guinea-Bissau|Ivory Coast|Liechtenstein|Mali|Niger|Rwanda|Senegal|Switzerland|Togo";
const LEFT = "Antigua and Barbuda|Australia|The Bahamas|Bangladesh|Barbados|Bhutan|Botswana|Brunei|Cyprus|Dominica|Eswatini|Fiji|Grenada|Guyana|India|Indonesia|Republic of Ireland|Jamaica|Japan|Kenya|Kiribati|Lesotho|Malawi|Malaysia|Maldives|Malta|Mauritius|Mozambique|Namibia|Nauru|Nepal|New Zealand|Pakistan|Papua New Guinea|Saint Kitts and Nevis|Saint Lucia|Saint Vincent and the Grenadines|Samoa|Seychelles|Singapore|Solomon Islands|South Africa|Sri Lanka|Suriname|Tanzania|Thailand|Timor-Leste|Tonga|Trinidad and Tobago|Tuvalu|Uganda|United Kingdom|Zambia|Zimbabwe";
const FEW_PEOPLE = "Andorra|Antigua and Barbuda|The Bahamas|Barbados|Belize|Bhutan|Brunei|Cape Verde|Comoros|Dominica|Fiji|Grenada|Guyana|Iceland|Kiribati|Liechtenstein|Luxembourg|Maldives|Malta|Marshall Islands|Federated States of Micronesia|Monaco|Montenegro|Nauru|Palau|Saint Kitts and Nevis|Saint Lucia|Saint Vincent and the Grenadines|Samoa|San Marino|São Tomé and Príncipe|Seychelles|Solomon Islands|Suriname|Tonga|Tuvalu|Vanuatu|Vatican City";
const SMALL = "Andorra|Antigua and Barbuda|Bahrain|Barbados|Brunei|Cape Verde|Comoros|Dominica|Grenada|Kiribati|Liechtenstein|Luxembourg|Maldives|Malta|Marshall Islands|Mauritius|Federated States of Micronesia|Monaco|Nauru|Palau|Palestine|Saint Kitts and Nevis|Saint Lucia|Saint Vincent and the Grenadines|Samoa|San Marino|São Tomé and Príncipe|Seychelles|Singapore|Tonga|Trinidad and Tobago|Tuvalu|Vatican City"; // than Cyprus

export function buildCountries<P>(got: Map<string, P>, toItem: (p: P, strip: string[], name?: string) => GymItem): GymFile {
  const all = COUNTRY_TITLES.map((t) => {
    const p = got.get(t);
    if (!p) throw new Error(`No article for ${t}`);
    const item = toItem(p, [], SHOWN[t] || t.replace(/\s*\([^)]*\)$/, ""));
    item.a = [...new Set([...(EXTRA[t] || []), ...(item.a || [])])];
    delete item.x;
    return { t, item };
  }).sort((a, b) => b.item.w - a.item.w);
  const at = new Map(all.map((x, i) => [x.t, i]));
  const from = (s: string) =>
    s.split("|").map((t) => {
      if (!at.has(t)) throw new Error(`${t} isn't in the list of countries`);
      return at.get(t)!;
    });
  type C = (typeof all)[number];
  const where = (fits: (c: C) => boolean) => all.flatMap((c, i) => (fits(c) ? [i] : []));
  const name = (c: C) => c.item.n;

  const asks: { p: string; m: number[] }[] = [
    ...Object.keys(BY_CONTINENT).map((c) => ({ p: `Name a country in ${c}`, m: from([BY_CONTINENT[c], ALSO[c] || ""].filter(Boolean).join("|")) })),
    { p: "Name a country with no coastline", m: from(LANDLOCKED) },
    { p: "Name a country that's an island or islands", m: from(ISLANDS) },
    { p: "Name a country the equator crosses", m: from(EQUATOR) },
    ...[..."ABCGKLMNPST"].map((x) => ({ p: `Name a country that starts with ${x}`, m: where((c) => name(c).normalize("NFD")[0] === x) })),
    { p: "Name a country that ends in “land”", m: where((c) => /land$/.test(name(c))) },
    { p: "Name a country that ends in “stan”", m: where((c) => /stan$/.test(name(c))) },
    { p: "Name a country that ends in “ia”", m: where((c) => /ia$/.test(name(c))) },
    { p: "Name a country with 4 or 5 letters", m: where((c) => /^\p{L}{4,5}$/u.test(name(c))) },
    ...Object.entries(NEIGHBOURS).map(([t, who]) => ({ p: `Name a country with a land border with ${t}`, m: from(who) })),
    ...Object.entries(SPEAKS).map(([l, who]) => ({ p: `Name ${/^A/.test(l) ? "an" : "a"} ${l}-speaking country`, m: from(who) })),
    { p: "Name a country that drives on the left", m: from(LEFT) },
    { p: "Name a country that pays in some kind of dollar", m: from(DOLLAR) },
    { p: "Name a country that pays in some kind of franc", m: from(FRANC) },
    { p: "Name a country with fewer than a million people", m: from(FEW_PEOPLE) },
    { p: "Name a country smaller than Cyprus", m: from(SMALL) },
  ];
  // "Name a country in Africa" is "inafrica" in a shared link, wherever it sits in the file.
  const key = (p: string) => p.replace(/^Name an? (country )?/, "").toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  return { id: "countries", items: all.map((x) => x.item), asks: asks.map((a): GymAsk => ({ k: key(a.p), p: a.p, m: [...new Set(a.m)].sort((x, y) => x - y) })) };
}
