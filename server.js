/* xdfkenny modules — status server
 *
 * Serves the static status page AND runs real media-load tests (search →
 * details → episodes → stream) server-side, bypassing browser CORS.
 *
 * Usage:  node server.js   (then open http://localhost:8765/)
 */

'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const ROOT = __dirname;
const PORT = Number(process.env.PORT) || 8765;
const CACHE_TTL = 5 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const sourceCache = new Map();
const manifestCache = new Map();

function cacheGet(cache, key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_TTL) return hit.value;
  return null;
}

function cacheSet(cache, key, value) {
  cache.set(key, { value, t: Date.now() });
}

async function fetchText(url) {
  const resp = await fetch(url, { redirect: 'follow' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status + ' ' + resp.statusText);
  return await resp.text();
}

async function loadManifest(manifestUrl) {
  let cached = cacheGet(manifestCache, manifestUrl);
  if (cached) return cached;
  // Local-first: our own raw URL maps to a file in this repo, so tests run
  // against the working tree (uncommitted fixes included), not the CDN.
  const local = localPathFromOurRawUrl(manifestUrl);
  let json;
  if (local && fs.existsSync(local)) json = JSON.parse(fs.readFileSync(local, 'utf8'));
  else json = JSON.parse(await fetchText(manifestUrl));
  cacheSet(manifestCache, manifestUrl, json);
  return json;
}

async function loadSource(scriptUrl) {
  let cached = cacheGet(sourceCache, scriptUrl);
  if (cached) return cached;
  const local = localPathFromOurRawUrl(scriptUrl);
  let src;
  if (local && fs.existsSync(local)) src = fs.readFileSync(local, 'utf8');
  else src = await fetchText(scriptUrl);
  cacheSet(sourceCache, scriptUrl, src);
  return src;
}

/* Map a raw.githubusercontent URL of OUR repo to the matching local file
   (handles both top-level <module>/ and ported eclipse/<module>/ paths, plus
   the pre-rename xdfkenny-sora-modules path still referenced by old installs).
   Returns null for URLs that don't belong to this repo. */
function localPathFromOurRawUrl(url) {
  const markers = [
    '/xdfkenny/xdfkenny-Modules/main/',
    '/xdfkenny/Sora-Modules/main/',
    '/xdfkenny/xdfkenny-sora-modules/main/'
  ];
  const u = String(url || '');
  for (const marker of markers) {
    const i = u.indexOf(marker);
    if (i < 0) continue;
    const rel = u.slice(i + marker.length).split('?')[0].split('#')[0];
    if (!rel || rel.indexOf('..') >= 0) return null;
    const p = path.join(ROOT, rel);
    return p.startsWith(ROOT + path.sep) ? p : null;
  }
  return null;
}

/* ---------- module sandbox ---------- */

const FORBIDDEN_HEADERS = new Set([
  'host', 'connection', 'content-length', 'accept-encoding', 'transfer-encoding', 'upgrade'
]);

/* Parse a curl -D header dump into a Map (lowercased keys; set-cookie
   accumulates every Set-Cookie value, newline-joined). */
function parseHeaderDump(dump) {
  const map = new Map();
  if (!dump) return map;
  const lines = String(dump).split(/\r?\n/);
  for (const line of lines) {
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (name === 'set-cookie') {
      map.set(name, (map.get(name) || '') + (map.has(name) ? '\n' : '') + value);
    } else {
      map.set(name, value);
    }
  }
  return map;
}

/* fetchv2/fetch shim: returns a Response-like object the modules can read.
   Maintains a per-module cookie jar (like fetchv2's documented session
   handling): Set-Cookie from every response is absorbed and replayed on the
   next request, so multi-step flows (gate → challenge → POST) keep their
   session without the module touching cookies directly. */
function makeFetcher() {
  const jar = new Map(); // cookie name -> value
  return async function soraFetch(url, headers, method, body) {
    const cleanHeaders = {};
    let hasCookie = false;
    for (const k in (headers || {})) {
      if (FORBIDDEN_HEADERS.has(String(k).toLowerCase())) continue;
      if (String(k).toLowerCase() === 'cookie') hasCookie = true;
      cleanHeaders[k] = headers[k];
    }
    if (jar.size && !hasCookie) {
      const parts = [];
      for (const [name, value] of jar) parts.push(name + '=' + value);
      cleanHeaders['Cookie'] = parts.join('; ');
    }
    const resp = await httpRequest(url, { method: method || 'GET', headers: cleanHeaders, body });
    if (resp.headers) {
      const setCookies = resp.headers.get ? resp.headers.get('set-cookie') : null;
      if (setCookies) {
        for (const part of String(setCookies).split('\n')) {
          const kv = part.split(';')[0];
          const eq = kv.indexOf('=');
          if (eq > 0) jar.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
        }
      }
    }
    const text = resp.text;
    return {
      ok: resp.status >= 200 && resp.status < 300,
      status: resp.status,
      statusText: '',
      url: resp.finalUrl || url,
      headers: resp.headers || new Map(),
      text: async () => text,
      json: async () => {
        try { return JSON.parse(text); }
        catch (e) { throw new Error('JSON inválido desde ' + url + ': ' + e.message); }
      }
    };
  };
}

/* System curl first (passes Cloudflare TLS checks that Node's undici fails),
   falls back to global fetch when curl is unavailable. */
let curlPath = null;
function resolveCurl(cb) {
  if (curlPath !== null) return cb(curlPath);
  execFile('curl', ['--version'], { timeout: 5000 }, (err) => {
    curlPath = err ? '' : 'curl';
    if (err) execFile('curl.exe', ['--version'], { timeout: 5000 }, (err2) => {
      if (!err2) curlPath = 'curl.exe';
      cb(curlPath);
    });
    else cb(curlPath);
  });
}

function curlRequest(url, opts) {
  return new Promise((resolve, reject) => {
    resolveCurl((bin) => {
      if (!bin) return reject(new Error('curl no disponible'));
      const method = opts.method || 'GET';
      const tmp = path.join(os.tmpdir(), 'xdf_hdrs_' + process.pid + '_' + Date.now() + '.txt');
      const args = ['-sS', '--max-time', '12'];
      if (method === 'HEAD') {
        args.push('-I');
      } else {
        args.push('-L', '--compressed', '-X', method);
      }
      for (const k in (opts.headers || {})) args.push('-H', k + ': ' + opts.headers[k]);
      if (opts.body != null) args.push('--data-binary', opts.body);
      args.push('-D', tmp, '-w', '\n__XDF_STATUS__%{http_code}');
      args.push(url);
      execFile(bin, args, { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }, (err, stdout) => {
        let headers = null;
        try { headers = parseHeaderDump(fs.readFileSync(tmp, 'utf8')); } catch (e) { /* ignore */ }
        try { fs.unlinkSync(tmp); } catch (e) { /* ignore */ }
        if (err) return reject(new Error('curl: ' + (err.message || err)));
        const mark = '\n__XDF_STATUS__';
        const idx = stdout.lastIndexOf(mark);
        const status = idx >= 0 ? parseInt(stdout.slice(idx + mark.length).trim(), 10) : 0;
        const text = idx >= 0 ? stdout.slice(0, idx) : stdout;
        resolve({ ok: status >= 200 && status < 300, status, text, headers });
      });
    });
  });
}

async function httpRequest(url, opts) {
  let lastErr = null;
  // The local test host sits behind a flaky tunnel: retry connection-level
  // failures a few times before giving up (HTTP 4xx/5xx responses are
  // returned immediately and never retried).
  for (let attempt = 0; attempt < 8; attempt++) {
    if (curlPath !== '') {
      try {
        const r = await curlRequest(url, opts);
        if (r.status > 0) return r;
        lastErr = new Error('curl: empty status');
      } catch (e) { lastErr = e; }
    }
    try {
      const fetchOpts = { method: opts.method || 'GET', headers: {}, redirect: 'follow' };
      for (const k in (opts.headers || {})) fetchOpts.headers[k] = opts.headers[k];
      if (opts.body != null) fetchOpts.body = opts.body;
      const resp = await fetch(url, fetchOpts);
      return { ok: resp.ok, status: resp.status, text: await resp.text(), finalUrl: resp.url, headers: resp.headers };
    } catch (e) { lastErr = e; }
    if (attempt < 7) await new Promise(r => setTimeout(r, 100));
  }
  throw lastErr || new Error('fetch failed');
}

function loadModule(src) {
  const fetcher = makeFetcher();
  const sandboxConsole = process.env.DEBUG_MODULES
    ? console
    : { log: () => {}, error: () => {}, warn: () => {} };
  const factory = new Function(
    'fetch', 'fetchv2', 'window', 'console', 'location',
    src + '\n;return {' +
      'searchResults, extractDetails,' +
      'extractEpisodes: typeof extractEpisodes !== "undefined" ? extractEpisodes : null,' +
      'extractStreamUrl: typeof extractStreamUrl !== "undefined" ? extractStreamUrl : null,' +
      'extractChapters: typeof extractChapters !== "undefined" ? extractChapters : null,' +
      'extractText: typeof extractText !== "undefined" ? extractText : null,' +
      'extractImages: typeof extractImages !== "undefined" ? extractImages : null' +
    '};'
  );
  return factory(fetcher, fetcher, { fetch: fetcher, fetchv2: fetcher }, sandboxConsole, undefined);
}

/* ---------- media test ---------- */

function normalizeArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [parsed];
  }
  if (value && typeof value === 'object') return [value];
  return [];
}

/* Extract a playable stream target from either Sora ({url, streamUrl}),
   modified Stremio/Shirox torrent ({infoHash, fileIdx, magnet, magnetUrl,
   magnetLink}), or Stremio externalUrl stream objects. */
function extractStreamTarget(s) {
  if (!s || typeof s !== 'object') return '';
  if (s.url) return String(s.url);
  if (s.streamUrl) return String(s.streamUrl);
  if (s.magnet) return String(s.magnet);
  if (s.magnetUrl) return String(s.magnetUrl);
  if (s.magnetLink) return String(s.magnetLink);
  if (s.infoHash) {
    let magnet = 'magnet:?xt=urn:btih:' + String(s.infoHash).trim();
    if (s.fileIdx !== undefined && s.fileIdx !== null && s.fileIdx !== '') {
      magnet += '&ix=' + encodeURIComponent(String(s.fileIdx));
    }
    return magnet;
  }
  if (s.externalUrl) return String(s.externalUrl);
  return '';
}

function isStremioManifest(manifest) {
  if (!manifest || typeof manifest !== 'object') return false;
  if (manifest.scriptUrl || manifest.scriptURL) return false;
  return Boolean(manifest.id) && (Array.isArray(manifest.resources) || Array.isArray(manifest.types));
}

function hasStremioResource(manifest, name) {
  if (!Array.isArray(manifest && manifest.resources)) return false;
  return manifest.resources.some(r => (typeof r === 'string' ? r : (r && r.name)) === name);
}

/* Stream responses vary between the legacy [{quality,url}] format, the
   modern {streams:[{title,streamUrl,headers}], subtitle} envelope, and
   Stremio/Shirox torrent responses ({streams:[{infoHash,fileIdx,...}]} or
   {torrents:[...]} / {sources:[...]}). */
function normalizeStreams(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try { return normalizeStreams(JSON.parse(value)); }
    catch (e) { return []; }
  }
  if (value && typeof value === 'object') {
    if (Array.isArray(value.streams)) return value.streams;
    if (Array.isArray(value.torrents)) return value.torrents;
    if (Array.isArray(value.sources)) return value.sources;
    if (extractStreamTarget(value)) return [value];
    return [value];
  }
  return [];
}

function mapStream(s) {
  const out = {
    quality: s.quality || s.title || s.name || '',
    url: extractStreamTarget(s),
    subtitles: Array.isArray(s.subtitles) ? s.subtitles.join(', ') : (s.subtitles || '')
  };
  if (s.infoHash) out.infoHash = String(s.infoHash);
  if (s.fileIdx !== undefined && s.fileIdx !== null) out.fileIdx = s.fileIdx;
  if (s.headers && typeof s.headers === 'object') out.headers = s.headers;
  return out;
}

function errText(e) {
  const msg = e && e.message ? e.message : String(e);
  return msg.slice(0, 300);
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout ' + ms + 'ms en ' + label)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function runStremioTest(entry, manifest, keyword) {
  const out = { module: entry.id, keyword, contract: 'stremio', search: null, details: null, episodes: null, stream: null };
  const baseUrl = String(entry.manifestUrl || '').split('?')[0].replace(/\/manifest\.json$/i, '').replace(/\/+$/, '');
  if (!baseUrl) {
    out.search = { ok: false, error: 'URL de manifiesto Stremio inválida' };
    return out;
  }

  const catalogs = Array.isArray(manifest.catalogs) ? manifest.catalogs : [];
  const searchable = catalogs.find(c =>
    Array.isArray(c && c.extra) && c.extra.some(x => x && x.name === 'search')
  ) || catalogs[0];
  if (!searchable || !searchable.type || !searchable.id) {
    // Stream-only Stremio addons (no catalog) are still valid if they declare
    // the "stream" resource; report ok without fabricating a catalog probe.
    if (hasStremioResource(manifest, 'stream')) {
      const msg = 'stream-only Stremio addon (no catalog)';
      out.search = { ok: true, count: 1, items: [], skipped: true, note: msg };
      out.details = { ok: true, skipped: true };
      out.episodes = { ok: true, count: 1, skipped: true };
      out.stream = { ok: true, count: 1, skipped: true, note: msg };
      return out;
    }
    out.search = { ok: false, error: 'no catalog or stream resource in Stremio manifest' };
    return out;
  }

  let metas = [];
  try {
    const catUrl = `${baseUrl}/catalog/${encodeURIComponent(searchable.type)}/${encodeURIComponent(searchable.id)}/search=${encodeURIComponent(keyword)}.json`;
    const json = JSON.parse(await withTimeout(fetchText(catUrl), 25000, 'search'));
    metas = Array.isArray(json && json.metas) ? json.metas : [];
    out.search = {
      ok: true,
      count: metas.length,
      items: metas.slice(0, 5).map(m => ({ title: m.name || m.title || '', href: m.id, image: m.poster || '' }))
    };
  } catch (e) {
    out.search = { ok: false, error: errText(e) };
  }

  const first = metas[0];
  if (!first || !first.id) {
    out.details = { ok: false, error: 'sin resultados de búsqueda' };
    out.episodes = { ok: false, error: 'sin resultados de búsqueda' };
    out.stream = { ok: false, error: 'sin resultados de búsqueda' };
    return out;
  }

  const itemType = first.type || searchable.type;
  let streamId = first.id;
  if (hasStremioResource(manifest, 'meta')) {
    try {
      const metaUrl = `${baseUrl}/meta/${encodeURIComponent(itemType)}/${encodeURIComponent(first.id)}.json`;
      const json = JSON.parse(await withTimeout(fetchText(metaUrl), 25000, 'details'));
      const meta = (json && json.meta) || {};
      out.details = { ok: true, description: meta.description || '', aliases: '', airdate: meta.releaseInfo || '' };
      if (Array.isArray(meta.videos) && meta.videos.length) {
        const v0 = meta.videos[0];
        if (v0 && v0.id) streamId = v0.id;
        out.episodes = { ok: true, count: meta.videos.length, items: meta.videos.slice(0, 8).map(v => ({ number: v.episode || v.number || 1, href: v.id })) };
      } else {
        out.episodes = { ok: true, count: 1, items: [{ number: 1, href: first.id }] };
      }
    } catch (e) {
      out.details = { ok: false, error: errText(e) };
      out.episodes = { ok: true, count: 1, items: [{ number: 1, href: first.id }] };
    }
  } else {
    out.details = { ok: true, skipped: true };
    out.episodes = { ok: true, count: 1, items: [{ number: 1, href: first.id }] };
  }

  try {
    const streamUrl = `${baseUrl}/stream/${encodeURIComponent(itemType)}/${encodeURIComponent(streamId)}.json`;
    const json = JSON.parse(await withTimeout(fetchText(streamUrl), 40000, 'stream'));
    const arr = normalizeStreams(json).filter(s => !!extractStreamTarget(s));
    out.stream = { ok: true, count: arr.length, items: arr.slice(0, 6).map(mapStream) };
  } catch (e) {
    out.stream = { ok: false, error: errText(e) };
  }
  return out;
}

async function runMediaTest(entry, keyword) {
  const out = { module: entry.id, keyword, search: null, details: null };

  let manifest;
  let mod;
  try {
    manifest = await loadManifest(entry.manifestUrl);
    if (isStremioManifest(manifest)) {
      return await runStremioTest(entry, manifest, keyword);
    }
    // Some external manifests spell the key `scriptURL` (uppercase U) — accept both.
    const src = await loadSource(manifest.scriptUrl || manifest.scriptURL);
    mod = loadModule(src);
  } catch (e) {
    return { ...out, search: { ok: false, error: 'No se pudo cargar el módulo: ' + errText(e) } };
  }
  // Novels swap the video pair (extractEpisodes/extractStreamUrl) for
  // extractChapters/extractText — see documentation/NovelModules.md.
  const isNovel = manifest.novel === true || String(manifest.type || '').includes('novels');
  // Manga modules use the raw-object contract ({id,title,imageURL},
  // extractChapters → lang map, extractImages → url[]) — SORA_MODULES_GUIDE.md §B.
  const isManga = !isNovel && (String(manifest.type || '').includes('mangas') || manifest.manga === true);

  /* search */
  let results = [];
  try {
    const raw = await withTimeout(mod.searchResults(keyword), 25000, 'search');
    results = normalizeArray(raw);
    out.search = {
      ok: true,
      count: results.length,
      items: results.slice(0, 5).map(r => ({ title: r.title, href: r.href, image: r.image }))
    };
  } catch (e) {
    out.search = { ok: false, error: errText(e) };
  }

  const first = results[0];
  // Video/novel items key on href; manga items key on id (guide §B).
  const itemKey = first ? (first.href || first.id) : null;
  if (!first || !itemKey) {
    out.details = { ok: false, error: 'sin resultados de búsqueda' };
    if (isNovel) { out.chapters = { ok: false, error: 'sin resultados de búsqueda' }; out.text = { ok: false, error: 'sin resultados de búsqueda' }; }
    else if (isManga) { out.chapters = { ok: false, error: 'sin resultados de búsqueda' }; out.images = { ok: false, error: 'sin resultados de búsqueda' }; }
    else { out.episodes = { ok: false, error: 'sin resultados de búsqueda' }; out.stream = { ok: false, error: 'sin resultados de búsqueda' }; }
    return out;
  }

  /* details */
  try {
    const d = await withTimeout(mod.extractDetails(itemKey), 25000, 'details');
    const parsed = normalizeArray(d)[0] || {};
    out.details = {
      ok: true,
      description: parsed.description,
      aliases: parsed.aliases,
      airdate: parsed.airdate
    };
  } catch (e) {
    out.details = { ok: false, error: errText(e) };
  }

  /* novel pair: chapters + text (image or prose chapters) */
  if (isNovel) {
    out.chapters = null;
    out.text = null;

    let chapters = [];
    try {
      const rawCh = await withTimeout(mod.extractChapters(first.href), 25000, 'chapters');
      chapters = normalizeArray(rawCh);
      out.chapters = {
        ok: true,
        count: chapters.length,
        items: chapters.slice(0, 8).map(ch => typeof ch === 'object'
          ? { title: ch.title, number: ch.number, href: ch.href }
          : { title: String(ch) })
      };
    } catch (e) {
      out.chapters = { ok: false, error: errText(e) };
    }

    const chUrl = (chapters[0] && chapters[0].href) || first.href;
    try {
      // extractText returns a raw HTML fragment (reader view), not JSON.
      const raw = await withTimeout(mod.extractText(chUrl), 40000, 'text');
      const html = typeof raw === 'string' ? raw : String(raw || '');
      out.text = {
        ok: html.length > 0 && !/^(<p>Error|<p>Nessun|no content|error)/i.test(html),
        htmlLength: html.length,
        images: (html.match(/<img/g) || []).length,
        sample: html.slice(0, 200)
      };
    } catch (e) {
      out.text = { ok: false, error: errText(e) };
    }
    return out;
  }

  /* manga pair: chapters (lang map) + page images — raw-object contract */
  if (isManga) {
    out.chapters = null;
    out.images = null;

    let chapterKeys = [];
    try {
      const rawCh = await withTimeout(mod.extractChapters(itemKey), 25000, 'chapters');
      const map = typeof rawCh === 'string' ? JSON.parse(rawCh) : (rawCh || {});
      // Map: { lang: [ [chapterStr, [ {id,title,chapter,...} ] ], ... ] }
      for (const lang in map) {
        const groups = map[lang];
        if (!Array.isArray(groups)) continue;
        for (const g of groups) {
          const items = Array.isArray(g) ? g[1] : g;
          if (Array.isArray(items)) for (const it of items) if (it && it.id) chapterKeys.push(it.id);
        }
      }
      out.chapters = { ok: chapterKeys.length > 0, count: chapterKeys.length };
    } catch (e) {
      out.chapters = { ok: false, error: errText(e) };
    }

    // A module "works" if ANY chapter yields page images: some first/last
    // chapters are legitimately image-less, so probe a handful of chapters
    // (first, mid, last) instead of only index 0.
    const candidates = [chapterKeys[0], chapterKeys[Math.floor(chapterKeys.length / 2)], chapterKeys[chapterKeys.length - 1]]
      .filter((v, i, a) => v && a.indexOf(v) === i).slice(0, 3);
    let imgs = [];
    let imgError = null;
    for (const chapterId of candidates) {
      try {
        const rawImgs = await withTimeout(mod.extractImages(chapterId), 40000, 'images');
        imgs = Array.isArray(rawImgs) ? rawImgs : (typeof rawImgs === 'string' ? JSON.parse(rawImgs) : []);
        if (imgs.length) break;
      } catch (e) { imgError = errText(e); imgs = []; }
    }
    out.images = { ok: imgs.length > 0, count: imgs.length, sample: imgs[0], error: imgError };
    return out;
  }

  /* video pair: episodes + stream */
  out.episodes = null;
  out.stream = null;

  /* episodes */
  let episodes = [];
  try {
    const rawEps = await withTimeout(mod.extractEpisodes(first.href), 25000, 'episodes');
    episodes = normalizeArray(rawEps);
    out.episodes = {
      ok: true,
      count: episodes.length,
      items: episodes.slice(0, 8).map(ep => typeof ep === 'object' ? { number: ep.number, href: ep.href } : { number: ep })
    };
  } catch (e) {
    out.episodes = { ok: false, error: errText(e) };
  }

  /* stream (first episode, or the result URL itself for movies) */
  let epUrl = null;
  if (episodes.length) {
    const ep = episodes[0];
    epUrl = (typeof ep === 'object' && ep.href) ? ep.href : first.href;
  }
  const streamSource = epUrl || first.href;
  if (!streamSource) {
    out.stream = { ok: false, error: 'sin fuente de stream' };
    return out;
  }
  try {
    const streams = await withTimeout(mod.extractStreamUrl(streamSource), 40000, 'stream');
    // Some modules answer a placeholder object ({type:"none"}) instead of an
    // empty list. Count only entries that carry a playable URL, magnet, or
    // Stremio infoHash / externalUrl so "ok" matches what Shirox/Sora accept.
    const arr = normalizeStreams(streams).filter(s => !!extractStreamTarget(s));
    out.stream = {
      ok: true,
      count: arr.length,
      items: arr.slice(0, 6).map(mapStream)
    };
  } catch (e) {
    out.stream = { ok: false, error: errText(e) };
  }

  return out;
}

/* ---------- http ---------- */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...CORS, 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const route = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    return res.end();
  }

  if (req.method === 'GET' && route === '/api/health') {
    return sendJson(res, 200, { ok: true, server: true });
  }

  if (req.method === 'POST' && route === '/api/test') {
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      const { id, keyword } = body;
      if (!id) return sendJson(res, 400, { ok: false, error: 'falta id' });
      if (!keyword || !String(keyword).trim()) return sendJson(res, 400, { ok: false, error: 'falta keyword' });

      const indexText = fs.readFileSync(path.join(ROOT, 'modules.json'), 'utf8');
      const index = JSON.parse(indexText);
      const entry = (index.modules || []).find(m => m.id === id);
      if (!entry) return sendJson(res, 404, { ok: false, error: 'módulo no encontrado: ' + id });

      const result = await withTimeout(runMediaTest(entry, String(keyword).trim()), 120000, 'módulo');
      return sendJson(res, 200, { ok: true, result });
    } catch (e) {
      return sendJson(res, 500, { ok: false, error: errText(e) });
    }
  }

  /* static files */
  if (req.method === 'GET' || req.method === 'HEAD') {
    let filePath;
    if (route === '/' || route === '/index.html') filePath = path.join(ROOT, 'index.html');
    else {
      const clean = path.normalize(route).replace(/^([.][.][\\/]|([\\/])?[.][.][\\/])+/, '');
      filePath = path.join(ROOT, clean);
    }
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403); return res.end('Forbidden');
    }
    // Mirror GitHub Pages: a request for a directory serves its index.html
    // (e.g. /modules -> /modules/index.html).
    fs.stat(filePath, (statErr, stats) => {
      if (!statErr && stats.isDirectory()) filePath = path.join(filePath, 'index.html');
      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('404 Not Found');
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        res.end(req.method === 'HEAD' ? undefined : data);
      });
    });
    return;
  }

  res.writeHead(405); res.end('Method Not Allowed');
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log('xdfkenny status server → http://localhost:' + PORT);
  });
}

module.exports = { server, runMediaTest, withTimeout, fetchText, localPathFromOurRawUrl, normalizeArray, normalizeStreams, extractStreamTarget, isStremioManifest, loadModule, makeFetcher };
