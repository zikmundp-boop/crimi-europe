'use strict';
// Server bez externích knihoven (Node 18+). Stahuje titulky z Google News RSS pro každý kraj ČR.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const REFRESH_MS = 20 * 60 * 1000;     // jak často se zprávy stahují
const MAX_AGE_MS = 48 * 3600 * 1000;   // zprávy starší než 48 h se zahodí
const MAX_ITEMS = 15;                  // max. zpráv na kraj

const CRIME = '(police OR crime OR murder OR robbery OR theft OR arrest OR fraud OR accident)';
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
  const query = `${CRIME} (${REGIONS[code].q}) when:2d`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en&gl=US&ceid=US:en`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (crimi-europe)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const now = Date.now();
  const seen = new Set();
  return parseRss(await res.text())
    .filter((i) => now - new Date(i.publishedAt) < MAX_AGE_MS)
    .filter((i) => !seen.has(i.title) && seen.add(i.title))
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, MAX_ITEMS);
}

let refreshing = false;
async function refreshAll() {
  if (refreshing) return;
  refreshing = true;
  for (const code of Object.keys(REGIONS)) {
    try {
      const items = await fetchRegion(code);
      cache.states[code] = { name: REGIONS[code].name, count: items.length, items, error: null };
    } catch (err) {
      // staré zprávy necháme, jen si poznačíme chybu
      cache.states[code].error = err.message;
      console.error(`[${code}]`, err.message);
    }
    cache.updatedAt = new Date().toISOString();
    await new Promise((r) => setTimeout(r, 700)); // šetrně k Googlu
  }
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
