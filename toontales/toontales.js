const BASE_URL = 'https://www.toontales.net';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function soraFetch(url, options) {
  const opts = options || {};
  const headers = Object.assign({ 'User-Agent': UA, 'Referer': BASE_URL + '/' }, opts.headers || {});
  try {
    return await fetchv2(url, headers, opts.method || 'GET', opts.body || null);
  } catch (e) {
    try {
      return await fetch(url, { method: opts.method || 'GET', headers, body: opts.body || undefined });
    } catch (err) {
      return null;
    }
  }
}

function absUrl(u) {
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  return BASE_URL + (u.startsWith('/') ? u : '/' + u);
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCards(html) {
  const cards = [];
  const cardRe = /<a\s+class="c"\s+href="(\/short\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = cardRe.exec(html)) !== null) {
    const href = absUrl(m[1]);
    const body = m[2];
    const imgMatch = body.match(/<img[^>]+src="([^"]+)"/i);
    const titleMatch = body.match(/<b>([\s\S]*?)<\/b>/i);
    const title = titleMatch ? decodeHtml(titleMatch[1]) : decodeHtml(m[1].replace(/^\/short\/|\/$/g, '').replace(/-/g, ' '));
    const image = imgMatch ? absUrl(imgMatch[1]) : '';
    if (title && href) {
      cards.push({ title, image, href });
    }
  }
  return cards;
}

async function searchResults(keyword) {
  try {
    const q = String(keyword || '').trim().toLowerCase();
    const res = await soraFetch(`${BASE_URL}/search/`);
    if (!res) return JSON.stringify([]);
    const html = await res.text();

    const dataMatch = html.match(/const\s+DATA\s*=\s*(\{[\s\S]*?\});/);
    let pagesToFetch = [];
    if (dataMatch) {
      try {
        const data = JSON.parse(dataMatch[1]);
        const tokens = q.split(/\s+/).filter(Boolean);
        const pool = [].concat(data.series || [], data.chars || []);
        const scored = pool
          .map(item => {
            const name = String(item.n || '').toLowerCase();
            let score = 0;
            if (q && name === q) score = 100;
            else if (q && name.includes(q)) score = 60;
            else if (tokens.length) {
              for (const t of tokens) {
                if (t.length >= 2 && name.includes(t)) score += 20;
              }
            }
            return { item, score };
          })
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score || (b.item.c || 0) - (a.item.c || 0));

        pagesToFetch = scored.slice(0, 2).map(x => absUrl(x.item.u));
      } catch (e) {
        // fall through to default series
      }
    }

    if (!pagesToFetch.length) {
      // Fallback: check popular series pages and filter shorts by keyword
      pagesToFetch = [
        `${BASE_URL}/series/tom-and-jerry/`,
        `${BASE_URL}/series/looney-tunes/`
      ];
    }

    const seen = new Set();
    const allCards = [];
    for (const pageUrl of pagesToFetch) {
      const pRes = await soraFetch(pageUrl);
      if (!pRes) continue;
      const pHtml = await pRes.text();
      for (const c of parseCards(pHtml)) {
        if (!seen.has(c.href)) {
          seen.add(c.href);
          allCards.push(c);
        }
      }
    }

    // If keyword matches individual short titles directly, put those first
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      const exact = allCards.filter(c => {
        const t = c.title.toLowerCase();
        return t.includes(q) || tokens.every(tok => t.includes(tok));
      });
      if (exact.length > 0) {
        const rest = allCards.filter(c => !exact.includes(c));
        return JSON.stringify(exact.concat(rest).slice(0, 40));
      }
    }

    return JSON.stringify(allCards.slice(0, 40));
  } catch (err) {
    console.log('ToonTales search error: ' + err);
    return JSON.stringify([]);
  }
}

async function extractDetails(url) {
  try {
    const response = await soraFetch(url);
    if (!response) return JSON.stringify([{ description: 'N/A', aliases: 'N/A', airdate: 'N/A' }]);
    const html = await response.text();

    let description = 'N/A';
    let airdate = 'N/A';
    let aliases = 'N/A';

    const ldMatch = html.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i);
    if (ldMatch) {
      try {
        const ld = JSON.parse(ldMatch[1]);
        if (ld.description) description = decodeHtml(ld.description);
        if (ld.uploadDate) airdate = String(ld.uploadDate).slice(0, 10);
        if (ld.name) aliases = decodeHtml(ld.name);
      } catch (e) { /* fall through */ }
    }

    if (description === 'N/A') {
      const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
      if (descMatch) description = decodeHtml(descMatch[1]);
    }

    return JSON.stringify([{ description, aliases, airdate }]);
  } catch (err) {
    return JSON.stringify([{ description: 'N/A', aliases: 'N/A', airdate: 'N/A' }]);
  }
}

async function extractEpisodes(url) {
  return JSON.stringify([{ number: 1, href: url }]);
}

async function extractStreamUrl(url) {
  try {
    const response = await soraFetch(url);
    if (!response) return JSON.stringify({ streams: [] });
    const html = await response.text();

    let urlMatch = html.match(/<video[^>]+src="([^"]+\.mp4[^"]*)"/i);
    if (!urlMatch) urlMatch = html.match(/"contentUrl"\s*:\s*"([^"]+\.mp4[^"]*)"/i);
    if (!urlMatch) urlMatch = html.match(/file:\s*"([^"]+\.mp4[^"]*)"/i);

    const extractedUrl = urlMatch ? absUrl(urlMatch[1].replace(/\\\//g, '/')) : null;
    if (!extractedUrl) return JSON.stringify({ streams: [] });

    return JSON.stringify({
      streams: [{ title: 'ToonTales MP4', streamUrl: extractedUrl, headers: { 'Referer': BASE_URL + '/' } }]
    });
  } catch (err) {
    console.log('ToonTales stream error: ' + err);
    return JSON.stringify({ streams: [] });
  }
}
