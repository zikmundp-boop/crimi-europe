'use strict';
// Crimi relevance filter 2026-12-29: country assignment by headline evidence.
// Server bez externích knihoven (Node 18+). Stahuje titulky z Google News RSS pro každý kraj ČR.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const REFRESH_MS = 20 * 60 * 1000;     // jak často se zprávy stahují
const MAX_AGE_MS = 48 * 3600 * 1000;   // zprávy starší než 48 h se zahodí
const MAX_ITEMS = 15;                  // max. zpráv na kraj

const CRIME = '(police OR crime OR murder OR killed OR shooting OR stabbing OR robbery OR theft OR stolen OR arrest OR fraud OR scam OR accident OR crash OR drug OR attack OR assault OR explosion OR kidnapping)';
const REGIONS={
  AL: { name: "Albánie", q: "Tirana" },
  AD: { name: "Andorra", q: "Andorra" },
  AM: { name: "Arménie", q: "Yerevan" },
  AT: { name: "Rakousko", q: "Vienna" },
  AZ: { name: "Ázerbájdžán", q: "Baku" },
  BY: { name: "Bělorusko", q: "Minsk" },
  BE: { name: "Belgie", q: "Brussels" },
  BA: { name: "Bosna a Hercegovina", q: "Sarajevo" },
  BG: { name: "Bulharsko", q: "Sofia" },
  HR: { name: "Chorvatsko", q: "Zagreb" },
  CY: { name: "Kypr", q: "Nicosia" },
  CZ: { name: "Česko", q: "Prague" },
  DK: { name: "Dánsko", q: "Copenhagen" },
  EE: { name: "Estonsko", q: "Tallinn" },
  FI: { name: "Finsko", q: "Helsinki" },
  FR: { name: "Francie", q: "Paris" },
  GE: { name: "Gruzie", q: "Tbilisi" },
  DE: { name: "Německo", q: "Berlin" },
  GR: { name: "Řecko", q: "Athens" },
  HU: { name: "Maďarsko", q: "Budapest" },
  IS: { name: "Island", q: "Reykjavik" },
  IE: { name: "Irsko", q: "Dublin" },
  IT: { name: "Itálie", q: "Rome" },
  XK: { name: "Kosovo", q: "Pristina" },
  LV: { name: "Lotyšsko", q: "Riga" },
  LI: { name: "Lichtenštejnsko", q: "Vaduz" },
  LT: { name: "Litva", q: "Vilnius" },
  LU: { name: "Lucembursko", q: "Luxembourg" },
  MT: { name: "Malta", q: "Valletta" },
  MD: { name: "Moldavsko", q: "Chisinau" },
  MC: { name: "Monako", q: "Monaco" },
  ME: { name: "Černá Hora", q: "Podgorica" },
  NL: { name: "Nizozemsko", q: "Amsterdam" },
  MK: { name: "Severní Makedonie", q: "Skopje" },
  NO: { name: "Norsko", q: "Oslo" },
  PL: { name: "Polsko", q: "Warsaw" },
  PT: { name: "Portugalsko", q: "Lisbon" },
  RO: { name: "Rumunsko", q: "Bucharest" },
  RU: { name: "Rusko", q: "Moscow" },
  SM: { name: "San Marino", q: "San Marino" },
  RS: { name: "Srbsko", q: "Belgrade" },
  SK: { name: "Slovensko", q: "Bratislava" },
  SI: { name: "Slovinsko", q: "Ljubljana" },
  ES: { name: "Španělsko", q: "Madrid" },
  SE: { name: "Švédsko", q: "Stockholm" },
  CH: { name: "Švýcarsko", q: "Bern" },
  TR: { name: "Turecko", q: "Istanbul" },
  UA: { name: "Ukrajina", q: "Kyiv" },
  GB: { name: "Velká Británie", q: "London" },
  VA: { name: "Vatikán", q: "Vatican" },
};

const META = {
  AL: { en: 'Albania', dem: 'Albanian', aliases: [] },
  AD: { en: 'Andorra', dem: 'Andorran', aliases: [] },
  AM: { en: 'Armenia', dem: 'Armenian', aliases: [] },
  AT: { en: 'Austria', dem: 'Austrian', aliases: [] },
  AZ: { en: 'Azerbaijan', dem: 'Azerbaijani', aliases: [] },
  BY: { en: 'Belarus', dem: 'Belarusian', aliases: [] },
  BE: { en: 'Belgium', dem: 'Belgian', aliases: [] },
  BA: { en: 'Bosnia', dem: 'Bosnian', aliases: ['Bosnia and Herzegovina', 'Herzegovina'] },
  BG: { en: 'Bulgaria', dem: 'Bulgarian', aliases: [] },
  HR: { en: 'Croatia', dem: 'Croatian', aliases: [] },
  CY: { en: 'Cyprus', dem: 'Cypriot', aliases: [] },
  CZ: { en: 'Czechia', dem: 'Czech', aliases: ['Czech Republic'] },
  DK: { en: 'Denmark', dem: 'Danish', aliases: [] },
  EE: { en: 'Estonia', dem: 'Estonian', aliases: [] },
  FI: { en: 'Finland', dem: 'Finnish', aliases: [] },
  FR: { en: 'France', dem: 'French', aliases: [] },
  GE: { en: 'Georgia', dem: 'Georgian', aliases: [] },
  DE: { en: 'Germany', dem: 'German', aliases: [] },
  GR: { en: 'Greece', dem: 'Greek', aliases: [] },
  HU: { en: 'Hungary', dem: 'Hungarian', aliases: [] },
  IS: { en: 'Iceland', dem: 'Icelandic', aliases: [] },
  IE: { en: 'Ireland', dem: 'Irish', aliases: [] },
  IT: { en: 'Italy', dem: 'Italian', aliases: [] },
  XK: { en: 'Kosovo', dem: 'Kosovar', aliases: [] },
  LV: { en: 'Latvia', dem: 'Latvian', aliases: [] },
  LI: { en: 'Liechtenstein', dem: 'Liechtenstein', aliases: [] },
  LT: { en: 'Lithuania', dem: 'Lithuanian', aliases: [] },
  LU: { en: 'Luxembourg', dem: 'Luxembourg', aliases: [] },
  MT: { en: 'Malta', dem: 'Maltese', aliases: [] },
  MD: { en: 'Moldova', dem: 'Moldovan', aliases: [] },
  MC: { en: 'Monaco', dem: 'Monegasque', aliases: [] },
  ME: { en: 'Montenegro', dem: 'Montenegrin', aliases: [] },
  NL: { en: 'Netherlands', dem: 'Dutch', aliases: ['Holland'] },
  MK: { en: 'North Macedonia', dem: 'Macedonian', aliases: ['Macedonia'] },
  NO: { en: 'Norway', dem: 'Norwegian', aliases: [] },
  PL: { en: 'Poland', dem: 'Polish', aliases: [] },
  PT: { en: 'Portugal', dem: 'Portuguese', aliases: [] },
  RO: { en: 'Romania', dem: 'Romanian', aliases: [] },
  RU: { en: 'Russia', dem: 'Russian', aliases: [] },
  SM: { en: 'San Marino', dem: 'Sammarinese', aliases: [] },
  RS: { en: 'Serbia', dem: 'Serbian', aliases: [] },
  SK: { en: 'Slovakia', dem: 'Slovak', aliases: [] },
  SI: { en: 'Slovenia', dem: 'Slovenian', aliases: [] },
  ES: { en: 'Spain', dem: 'Spanish', aliases: [] },
  SE: { en: 'Sweden', dem: 'Swedish', aliases: [] },
  CH: { en: 'Switzerland', dem: 'Swiss', aliases: [] },
  TR: { en: 'Turkey', dem: 'Turkish', aliases: ['Türkiye'] },
  UA: { en: 'Ukraine', dem: 'Ukrainian', aliases: [] },
  GB: { en: 'United Kingdom', dem: 'British', aliases: ['Britain', 'England', 'Scotland', 'Wales'] },
  VA: { en: 'Vatican', dem: 'Vatican', aliases: ['Vatican City'] },
};

// --- Relevance filter (2026-12-29): a story belongs to a country only if its
// headline carries crime content AND place evidence (country / demonym /
// capital in context). Bare capital names (Paris, Warsaw, Bern, Sofia…)
// also exist in the USA and as person names, so they never suffice alone.
const CRIME_RE = /\b(police|crime|criminal|murder|murdered|killed|killing|homicide|shooting|shot|stabbing|stabbed|robbery|robbed|theft|stolen|stealing|burglary|arrest|arrested|detained|fraud|scam|accident|crash|collision|drugs?|cocaine|heroin|cannabis|trafficking|kidnap\w*|hostage|explosion|bomb|arson|rape|assault|attack|violence|violent|suspect|charged|sentenced|prison|jail|terror\w*|dead|death|dies|died|injured|wounded|smuggling|extradit\w*|manhunt|gunman|gunfire|looting|vandal\w*)\b/i;
const STRONG_CRIME_RE = /\b(murder|murdered|killed|homicide|shooting|stabbing|robbery|arrest|arrested|detained|fraud|scam|kidnap\w*|hostage|explosion|bomb|rape|assault|trafficking|gunman|manhunt|raid|seized|charged)\b/i;
const ENTERTAINMENT_RE = /\b(netflix|film|movie|series|episode|season finale|actor|actress|box office|concert|album|singer|streaming|tv show|documentary|premiere|trailer)\b/i;
const SPORT_RE = /\b(football|soccer|match|league|goal|striker|midfielder|tournament|championship|olympic|tennis)\b/i;
const POLITICS_RE = /\b(summit|leaders meet|talks|cooperation|election|parliament|foreign minister|diplomat|sanctions|trade deal|budget|weather|forecast)\b/i;
const FOREIGN_RE = /\b(texas|tennessee|ohio|indiana|kentucky|illinois|missouri|oklahoma|arkansas|alabama|ontario|manitoba|saskatchewan|new york|los angeles|chicago|houston|australia|canada|canadian|brazil|mexico|mexican|cuba|cuban|india|indian|pakistan|china|chinese|japan|japanese|korea|korean|seoul|tokyo|beijing|delhi|mumbai|sydney|melbourne|toronto|vancouver|florida|california|arizona|nevada|colorado|georgia|north carolina|south carolina|pennsylvania|virginia|maryland|michigan|wisconsin|minnesota|iowa|kansas|nebraska|utah|oregon|new jersey|connecticut|massachusetts|vermont|maine|new hampshire|rhode island|delaware|west virginia|mississippi|louisiana|new mexico|montana|wyoming|idaho|alaska|hawaii|north dakota|south dakota)\b/gi;
// Capitals that also exist abroad or as person names: bare mention is weak.
const AMBIGUOUS_CAPITAL = new Set(['Vienna','Sofia','Nicosia','Prague','Copenhagen','Paris','Berlin','Athens','Budapest','Dublin','Rome','Luxembourg','Monaco','Amsterdam','Warsaw','Lisbon','Moscow','San Marino','Madrid','Stockholm','Bern','Istanbul','London','Andorra','Minsk','Delhi','Jerusalem','Male','Muscat','Colombo']);
// Country names that are also person/common words: need demonym or capital too.
const AMBIGUOUS_COUNTRY = new Set(['Georgia','Jordan','Turkey']);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (s) => new RegExp(`\\b${esc(s)}\\b`, 'i');

function scoreItem(title, code) {
  const meta = META[code];
  if (!meta) return -1;
  const t = title || '';
  if (!CRIME_RE.test(t)) return -1;
  if (ENTERTAINMENT_RE.test(t)) return -1;
  if (SPORT_RE.test(t) && !STRONG_CRIME_RE.test(t)) return -1;
  if (POLITICS_RE.test(t) && !STRONG_CRIME_RE.test(t)) return -1;
  const capital = REGIONS[code].q;
  const names = [meta.en, ...(meta.aliases || [])];
  const hasCountry = names.some((n) => wordRe(n).test(t));
  const hasDem = meta.dem && wordRe(meta.dem).test(t);
  const hasCap = wordRe(capital).test(t);
  const capContext = capital !== 'Male' && (
    new RegExp(`\\b(in|near|outside|at|across)\\s+${esc(capital)}\\b`, 'i').test(t) ||
    new RegExp(`\\b${esc(capital)}\\s+(police|court|mayor|airport|metro|suburb|man|woman|teenager|resident|officials?|authorities|prosecutors?)\\b`, 'i').test(t));
  let score = 2;
  if (hasCountry) score += AMBIGUOUS_COUNTRY.has(meta.en) && !hasDem && !hasCap ? 1 : 6;
  if (hasDem) score += 5;
  if (capContext) score += 5;
  else if (hasCap) score += AMBIGUOUS_CAPITAL.has(capital) ? 1 : 3;
  const own = new Set([...names, meta.dem, capital].filter(Boolean).flatMap((s) => [s.toLowerCase(), ...s.toLowerCase().split(' ')]));
  const foreign = (t.match(FOREIGN_RE) || []).some((m) => !own.has(m.toLowerCase()));
  if (foreign && !hasCountry && !hasDem) return -1;
  if (new RegExp(`\\bnew\\s+${esc(capital)}\\b`, 'i').test(t) && !hasCountry) return -1;
  if (/\bparis hilton\b/i.test(t)) return -1;
  return score;
}
const MIN_SCORE = 5;

function normTitle(title) {
  return (title || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function dedupeSimilar(items) {
  const kept = [];
  for (const item of items) {
    const tokens = new Set(normTitle(item.title).split(' ').filter((w) => w.length > 3));
    const dup = kept.some((k) => {
      const kt = new Set(normTitle(k.title).split(' ').filter((w) => w.length > 3));
      const inter = [...tokens].filter((w) => kt.has(w)).length;
      const union = new Set([...tokens, ...kt]).size;
      return union > 0 && inter / union >= 0.7;
    });
    if (!dup) kept.push(item);
  }
  return kept;
}

const cache = { updatedAt: null, states: {} };
for (const [code, r] of Object.entries(REGIONS)) {
  cache.states[code] = { name: r.name, count: 0, items: [], error: null };
}

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&')
  .replace(/<[^>]+>/g, '').trim();

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : '';
};

function parseRss(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    let title = tag(block, 'title');
    const source = tag(block, 'source');
    const url = tag(block, 'link');
    const date = new Date(tag(block, 'pubDate'));
    if (!title || !/^https?:\/\//i.test(url) || isNaN(date)) continue;
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    items.push({ title, url, source, publishedAt: date.toISOString() });
  }
  return items;
}


async function fetchRegion(code) {
  const capital = REGIONS[code].q;
  // Keep the query in the simple shape Google News RSS reliably answers
  // (crime words + capital). A multi-phrase OR query with quoted country /
  // demonym / "capital, country" returned zero items for every country
  // (2026-12-29). Relevance is enforced by scoreItem on the headline, not
  // by the query.
  const query = `${CRIME} (${capital}) when:2d`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en&gl=US&ceid=US:en`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (crimi-europe)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const now = Date.now();
  const seen = new Set();
  const scored = parseRss(await res.text())
    .filter((i) => now - new Date(i.publishedAt) < MAX_AGE_MS)
    .map((i) => ({ ...i, score: scoreItem(i.title, code) }))
    .filter((i) => !seen.has(normTitle(i.title)) && seen.add(normTitle(i.title)))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const strict = scored.filter((i) => i.score >= MIN_SCORE);
  // Safety net (2026-12-29, live Europe was 2 stories total): Google matches
  // the capital in the article body, so most real headlines never name the
  // capital/country and score only 2. Score 2 still means a crime headline
  // from this capital's query with entertainment / sport / politics /
  // foreign-place stories already rejected by scoreItem (score -1), so
  // Paris, Texas and films stay out while real local stories return.
  return strict.length >= 2 ? strict : scored.filter((i) => i.score >= 2);
}


let refreshing = false;
async function refreshAll() {
  if (refreshing) return;
  refreshing = true;
  const fetched = {};
  for (const code of Object.keys(REGIONS)) {
    try {
      fetched[code] = await fetchRegion(code);
      // Fill the map progressively; final cross-country assignment overwrites.
      const prelim = dedupeSimilar(fetched[code]).slice(0, MAX_ITEMS)
        .map(({ score, ...item }) => item);
      cache.states[code] = { name: REGIONS[code].name, count: prelim.length, items: prelim, error: null };
      cache.updatedAt = new Date().toISOString();
    } catch (err) {
      cache.states[code].error = err.message;
      console.error(`[${code}]`, err.message);
    }
    await new Promise((r) => setTimeout(r, 1500)); // šetrně k Googlu
  }
  // Same story in several countries: keep it only where it scores highest.
  const best = new Map();
  for (const [code, items] of Object.entries(fetched)) {
    for (const item of items) {
      const key = normTitle(item.title);
      const prev = best.get(key);
      if (!prev || item.score > prev.score) best.set(key, { code, score: item.score });
    }
  }
  for (const [code, items] of Object.entries(fetched)) {
    const own = items.filter((i) => best.get(normTitle(i.title)).code === code);
    const final = dedupeSimilar(own).slice(0, MAX_ITEMS)
      .map(({ score, ...item }) => item);
    cache.states[code] = { name: REGIONS[code].name, count: final.length, items: final, error: null };
  }
  cache.updatedAt = new Date().toISOString();
  console.log('Obnoveno', cache.updatedAt);
  refreshing = false;
}

const PAGE = path.join(__dirname, 'public', 'index.html');

http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/api/news') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
    return res.end(JSON.stringify(cache));
  }
  if (url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('ok');
  }
  if (url === '/' || url === '/index.html') {
    return fs.readFile(PAGE, (err, html) => {
      if (err) { res.writeHead(500); return res.end('Chybí public/index.html'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    });
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Nenalezeno');
}).listen(PORT, () => {
  console.log(`Crimi Europe běží na portu ${PORT}`);
  refreshAll();
  setInterval(refreshAll, REFRESH_MS);
});
