/*
 * KAA — Sora / Luna / Shirox anime module for KickAssAnime (kaa.al).
 *
 * New module built from scratch (from 0) based on the Undefined Shirox drop
 * module originally at undefined-shirox-module.vercel.app. That drop relied on
 * a Vercel proxy to relay HLS playback; this rewrite talks directly to kaa.al's
 * JSON API and the krussdomi cat-player, returning the HLS master URL together
 * with the Referer/Origin headers its CDN requires. No external proxy needed.
 *
 * Runtime constraints: bare JS engine, no DOM access, timers or imports.
 * Network goes through fetchv2 (with fetch fallback) only.
 */

var KAA_BASE = 'https://kaa.al';
var PLAYER_ORIGIN_DEFAULT = 'https://krussdomi.com';
var USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function log(message) {
  try {
    if (typeof console !== 'undefined' && console && typeof console.log === 'function') {
      console.log('[KAA] ' + message);
    }
  } catch (e) {
    // Logging must never break extraction.
  }
}

log('module script loaded v1.0.0 (KAA kaa.al)');

function shortUrl(url) {
  return String(url == null ? '' : url).slice(0, 140);
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

/* ------------------------------------------------------------------ */
/* Network                                                             */
/* ------------------------------------------------------------------ */

async function soraFetch(url, options) {
  var opts = options || {};
  var headers = {
    'User-Agent': USER_AGENT,
    'Accept': opts.accept || 'application/json, text/plain, */*',
    'Accept-Encoding': 'identity'
  };
  var extra = opts.headers || {};
  Object.keys(extra).forEach(function (key) {
    headers[key] = extra[key];
  });
  var method = opts.method || 'GET';
  var body = opts.body === undefined ? null : opts.body;

  if (typeof fetchv2 === 'function') {
    try {
      var res = await fetchv2(url, headers, method, body, { impersonate: 'chrome' });
      if (res) return res;
    } catch (err) {
      log('fetchv2 error for ' + shortUrl(url) + ': ' + err);
    }
  }
  if (typeof fetch === 'function') {
    try {
      var init = { method: method, headers: headers };
      if (body !== null && method !== 'GET' && method !== 'HEAD') init.body = body;
      var fallback = await fetch(url, init);
      if (fallback) return fallback;
    } catch (err2) {
      log('fetch fallback error for ' + shortUrl(url) + ': ' + err2);
    }
  }
  return null;
}

async function responseText(res) {
  if (!res) return '';
  try {
    if (typeof res.text === 'function') {
      var value = res.text();
      if (value && typeof value.then === 'function') value = await value;
      return value == null ? '' : String(value);
    }
    if (typeof res.text === 'string') return res.text;
  } catch (err) {
    log('response body read failed: ' + err);
  }
  return '';
}

function responseOk(res) {
  if (!res) return false;
  if (typeof res.status === 'number' && res.status > 0) {
    return res.status >= 200 && res.status < 300;
  }
  return res.ok !== false;
}

async function kaaJson(path, options) {
  var opts = options || {};
  var headers = {
    'Accept': 'application/json, text/plain, */*',
    'Origin': KAA_BASE,
    'Referer': opts.referer || (KAA_BASE + '/'),
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin'
  };
  if (opts.headers) {
    Object.keys(opts.headers).forEach(function (key) {
      headers[key] = opts.headers[key];
    });
  }
  var res = await soraFetch(KAA_BASE + path, {
    method: opts.method || 'GET',
    headers: headers,
    body: opts.body === undefined ? null : opts.body
  });
  if (!res) throw new Error('Network error requesting ' + path);
  var text = await responseText(res);
  var data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (err) {
      data = {};
    }
  }
  if (!responseOk(res)) {
    var detail = (data && (data.message || data.error)) || ('HTTP ' + (res.status || 'error'));
    throw new Error(String(detail) + ' on ' + path);
  }
  return data && typeof data === 'object' ? data : {};
}

/* ------------------------------------------------------------------ */
/* Shared parsing helpers                                              */
/* ------------------------------------------------------------------ */

function parseHref(href) {
  var raw = String(href == null ? '' : href).trim();
  var path = raw;
  var absolute = raw.match(/^https?:\/\/[^\/]+(\/.*)?$/i);
  if (absolute) path = absolute[1] || '/';
  path = path.split('#')[0].split('?')[0];
  var parts = path.split('/').filter(function (part) {
    return part.length > 0;
  }).map(function (part) {
    try {
      return decodeURIComponent(part);
    } catch (err) {
      return part;
    }
  });
  return {
    showSlug: parts[0] || '',
    episodeSlug: parts.slice(1).join('/')
  };
}

function originOf(url) {
  var match = String(url == null ? '' : url).match(/^(https?:\/\/[^\/]+)/i);
  return match ? match[1] : '';
}

function fixUrl(raw, baseOrigin) {
  var value = String(raw == null ? '' : raw).trim();
  if (!value) return '';
  value = value.replace(/\\\//g, '/').replace(/&amp;/g, '&');
  if (/^https?:\/\//i.test(value)) {
    return value.replace(/^(https?:)\/+/i, '$1//');
  }
  if (value.indexOf('//') === 0) {
    return 'https:' + value.replace(/^\/+/, '//');
  }
  var base = String(baseOrigin || KAA_BASE).replace(/\/+$/, '');
  if (value.charAt(0) === '/') return base + value;
  return base + '/' + value;
}

function unescapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function posterUrl(poster) {
  var id = poster && (poster.hq || poster.sm);
  if (!id && typeof poster === 'string') id = poster;
  if (!id) return KAA_BASE + '/favicon.ico';
  id = String(id).replace(/^\/+/, '');
  return KAA_BASE + '/image/poster/' + id + '.webp';
}

function toCard(item) {
  if (!item || !item.slug) return null;
  var title = item.title_en || item.title || item.slug;
  return {
    title: String(title),
    image: posterUrl(item.poster || item.thumbnail),
    href: KAA_BASE + '/' + encodeURIComponent(item.slug)
  };
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

function normalizeName(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function compareTuples(left, right) {
  for (var i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return left[i] < right[i] ? -1 : 1;
  }
  return 0;
}

function rankItem(item, normalizedQuery) {
  var slugWords = String(item.slug || '').replace(/-[a-f0-9]{4}$/i, '').replace(/-/g, ' ');
  var fields = [item.title_en, item.title, item.title_original, slugWords];
  var best = [9, 999, 999, 999];
  fields.forEach(function (value) {
    var name = normalizeName(value);
    if (!name) return;
    var difference = Math.abs(name.length - normalizedQuery.length);
    var score = [3, 999, 999, name.length];
    if (name === normalizedQuery) {
      score = [0, 0, 0, name.length];
    } else if (normalizedQuery.length >= 4 && name.indexOf(normalizedQuery) === 0) {
      score = [1, difference, 0, name.length];
    } else if (name.indexOf(normalizedQuery) !== -1) {
      score = [2, difference, name.indexOf(normalizedQuery), name.length];
    }
    if (compareTuples(score, best) < 0) best = score;
  });
  return best;
}

function compareItems(normalizedQuery, a, b) {
  return compareTuples(rankItem(a, normalizedQuery), rankItem(b, normalizedQuery));
}

function searchQueries(term) {
  var full = String(term == null ? '' : term).trim().replace(/\s+/g, ' ');
  if (!full) return [];
  var queries = [full];
  full.split(/\s*[:：]\s*/).forEach(function (part) {
    var chunk = part.trim();
    if (chunk.length < 8 || chunk.split(/\s+/).length < 2) return;
    var lower = chunk.toLowerCase();
    for (var i = 0; i < queries.length; i += 1) {
      if (queries[i].toLowerCase() === lower) return;
    }
    if (queries.length < 3) queries.push(chunk);
  });
  return queries;
}

async function fsearch(query) {
  var data = await kaaJson('/api/fsearch', {
    method: 'POST',
    referer: KAA_BASE + '/search?q=' + encodeURIComponent(query),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: query, page: 1 })
  });
  return Array.isArray(data.result) ? data.result : [];
}

async function trendingCards() {
  var data = await kaaJson('/api/anime?page=1', { referer: KAA_BASE + '/' });
  var rows = Array.isArray(data.result) ? data.result : [];
  var seen = {};
  var cards = [];
  rows.forEach(function (item) {
    var card = toCard(item);
    if (!card || seen[card.href]) return;
    seen[card.href] = true;
    cards.push(card);
  });
  return cards.slice(0, 36);
}

async function searchResults(keyword) {
  try {
    var query = String(keyword == null ? '' : keyword).trim();
    if (!query) return JSON.stringify(await trendingCards());

    var parts = searchQueries(query);
    var batches = await Promise.all(parts.map(function (part) {
      return fsearch(part).catch(function (err) {
        log('search part "' + part + '" failed: ' + err);
        return [];
      });
    }));

    var seen = {};
    var items = [];
    batches.forEach(function (batch) {
      if (!Array.isArray(batch)) return;
      batch.forEach(function (item) {
        if (!item || !item.slug || seen[item.slug]) return;
        seen[item.slug] = true;
        items.push(item);
      });
    });

    if (!items.length) {
      log('search "' + query + '": no results');
      return JSON.stringify([]);
    }

    var normalized = normalizeName(query);
    items.sort(function (a, b) {
      return compareItems(normalized, a, b);
    });

    var cards = [];
    items.forEach(function (item) {
      var card = toCard(item);
      if (card) cards.push(card);
    });
    log('search "' + query + '" -> ' + cards.length + ' result(s)');
    return JSON.stringify(cards.slice(0, 40));
  } catch (err) {
    log('search failed: ' + err);
    return JSON.stringify([]);
  }
}

/* ------------------------------------------------------------------ */
/* Details                                                             */
/* ------------------------------------------------------------------ */

async function extractDetails(url) {
  try {
    var showSlug = parseHref(url).showSlug;
    if (!showSlug) throw new Error('Missing show slug in ' + url);
    var data = await kaaJson('/api/show/' + encodeURIComponent(showSlug), {
      referer: KAA_BASE + '/' + showSlug
    });

    var aliases = [];
    ['title_original', 'title', 'title_en'].forEach(function (key) {
      var value = data[key];
      if (!value) return;
      var text = String(value).trim();
      if (text && aliases.indexOf(text) === -1) aliases.push(text);
    });

    var description = data.synopsis || data.description || 'N/A';
    var airdate = 'N/A';
    if (data.start_date) airdate = String(data.start_date).slice(0, 10);
    else if (data.year) airdate = String(data.year);

    log('details "' + showSlug + '": ' + (aliases.join(' / ') || 'N/A'));
    return JSON.stringify([{
      description: String(description),
      aliases: aliases.join(', ') || 'N/A',
      airdate: airdate
    }]);
  } catch (err) {
    log('details failed: ' + err);
    return JSON.stringify([{ description: 'N/A', aliases: 'N/A', airdate: 'N/A' }]);
  }
}

/* ------------------------------------------------------------------ */
/* Episodes                                                            */
/* ------------------------------------------------------------------ */

function episodeNumberFor(row) {
  if (!row) return null;
  var raw = row.episode_number != null ? row.episode_number : row.episode_string;
  if (raw === null || raw === undefined || raw === '') return null;
  var value = Number(raw);
  if (typeof isFinite === 'function' ? !isFinite(value) : isNaN(value)) return null;
  return value;
}

function episodeSlugFor(row) {
  if (!row) return '';
  var existing = String(row.episode_slug || '').trim();
  if (existing) {
    if (existing.indexOf('ep-') === 0) return existing;
    var existingSegment = existing.split('/').pop();
    if (existingSegment && existingSegment.indexOf('ep-') === 0) return existingSegment;
  }
  var hash = String(row.slug || '').trim();
  if (hash.indexOf('ep-') === 0) return hash;
  var numberRaw = row.episode_string != null && String(row.episode_string) !== ''
    ? String(row.episode_string)
    : (row.episode_number != null ? String(row.episode_number) : '');
  if (hash && numberRaw) return 'ep-' + numberRaw + '-' + hash;
  return existing || hash;
}

function extraPageNumbers(payload) {
  var numbers = [];
  var maxPages = 60;
  if (payload && Array.isArray(payload.pages)) {
    payload.pages.forEach(function (page) {
      var number = typeof page === 'number' ? page : Number(page && page.number);
      if (number > 1 && numbers.indexOf(number) === -1 && numbers.length < maxPages) {
        numbers.push(number);
      }
    });
    return numbers;
  }
  var total = Number(payload && (payload.pages || payload.pageCount || 1));
  if (total > 1) {
    var last = Math.min(total, maxPages);
    for (var number = 2; number <= last; number += 1) numbers.push(number);
  }
  return numbers;
}

async function episodeRowsForLocale(showSlug, locale) {
  var basePath = '/api/show/' + encodeURIComponent(showSlug) + '/episodes?lang=' + encodeURIComponent(locale);
  var referer = KAA_BASE + '/' + showSlug;
  var first = await kaaJson(basePath + '&page=1', { referer: referer });
  var rows = Array.isArray(first.result) ? first.result.slice() : [];
  var pages = extraPageNumbers(first);
  if (!pages.length) return rows;

  var extra = await Promise.all(pages.map(function (page) {
    return kaaJson(basePath + '&page=' + page, { referer: referer }).then(function (data) {
      return Array.isArray(data.result) ? data.result : [];
    }).catch(function (err) {
      log('episodes page ' + page + ' (' + locale + ') failed: ' + err);
      return [];
    });
  }));
  extra.forEach(function (part) {
    rows = rows.concat(part);
  });
  return rows;
}

async function extractEpisodes(url) {
  try {
    var showSlug = parseHref(url).showSlug;
    if (!showSlug) {
      log('episodes: missing show slug in ' + url);
      return JSON.stringify([]);
    }
    var show = await kaaJson('/api/show/' + encodeURIComponent(showSlug), {
      referer: KAA_BASE + '/' + showSlug
    });
    var locales = ['ja-JP'];
    if (Array.isArray(show.locales)) {
      show.locales.forEach(function (locale) {
        if (locale && locales.indexOf(locale) === -1) locales.push(String(locale));
      });
    }
    if (locales.indexOf('en-US') === -1) locales.push('en-US');

    var rows = [];
    var chosenLocale = '';
    for (var i = 0; i < locales.length; i += 1) {
      try {
        rows = await episodeRowsForLocale(showSlug, locales[i]);
      } catch (err) {
        log('episodes locale ' + locales[i] + ' failed: ' + err);
        rows = [];
      }
      if (rows.length) {
        chosenLocale = locales[i];
        break;
      }
    }
    if (!rows.length) {
      log('episodes "' + showSlug + '": none found');
      return JSON.stringify([]);
    }

    var seen = {};
    var episodes = [];
    rows.forEach(function (row) {
      var number = episodeNumberFor(row);
      var slug = episodeSlugFor(row);
      if (number === null || !slug) return;
      var key = String(number);
      if (seen[key]) return;
      seen[key] = true;
      episodes.push({
        number: number,
        href: KAA_BASE + '/' + showSlug + '/' + slug
      });
    });
    episodes.sort(function (a, b) {
      return a.number - b.number;
    });
    log('episodes "' + showSlug + '": ' + episodes.length + ' episode(s) via ' + chosenLocale);
    return JSON.stringify(episodes);
  } catch (err) {
    log('episodes failed: ' + err);
    return JSON.stringify([]);
  }
}

/* ------------------------------------------------------------------ */
/* Cat-player parsing                                                  */
/* ------------------------------------------------------------------ */

function decodeValue(value) {
  if (Array.isArray(value)) {
    if (value.length === 2 && typeof value[0] === 'number') {
      var tag = value[0];
      var payload = value[1];
      if (tag === 1 && Array.isArray(payload)) {
        return payload.map(function (item) {
          return decodeValue(item);
        });
      }
      return decodeValue(payload);
    }
    return value.map(function (item) {
      return decodeValue(item);
    });
  }
  if (value && typeof value === 'object') {
    var out = {};
    Object.keys(value).forEach(function (key) {
      out[key] = decodeValue(value[key]);
    });
    return out;
  }
  return value;
}

function parsePlayerProps(html) {
  var match = String(html || '').match(/\bprops="([^"]*)"/i);
  if (!match) return null;
  var raw = unescapeHtml(match[1]);
  try {
    return decodeValue(JSON.parse(raw));
  } catch (err) {
    log('cat-player props parse failed: ' + err);
    return null;
  }
}

function firstString(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    for (var i = 0; i < value.length; i += 1) {
      var found = firstString(value[i]);
      if (found) return found;
    }
    return '';
  }
  if (value && typeof value === 'object') {
    if (typeof value.src === 'string') return value.src;
    if (typeof value.url === 'string') return value.url;
  }
  return '';
}

function subtitlesFromProps(props, baseOrigin) {
  var list = [];
  if (!props || !Array.isArray(props.subtitles)) return list;
  props.subtitles.forEach(function (entry) {
    if (!entry || typeof entry !== 'object') return;
    var src = firstString(entry.src) || firstString(entry.url) || firstString(entry.file);
    if (!src) return;
    list.push({
      language: String(firstString(entry.language) || firstString(entry.lang) || '').trim(),
      name: String(firstString(entry.name) || firstString(entry.label) || '').trim(),
      src: fixUrl(src, baseOrigin)
    });
  });
  return list;
}

function subtitlesFromHtmlFallback(html, baseOrigin) {
  var decoded = unescapeHtml(String(html || '').replace(/\\\//g, '/'));
  var list = [];
  var seen = {};

  var trackRegex = /<track\b[^>]*>/gi;
  var track;
  while ((track = trackRegex.exec(decoded)) !== null) {
    var tag = track[0];
    var srcMatch = tag.match(/\bsrc\s*=\s*"([^"]+)"/i) || tag.match(/\bsrc\s*=\s*'([^']+)'/i);
    if (!srcMatch) continue;
    var url = fixUrl(srcMatch[1], baseOrigin);
    if (!url || seen[url]) continue;
    seen[url] = true;
    var labelMatch = tag.match(/\blabel\s*=\s*"([^"]*)"/i) || tag.match(/\blabel\s*=\s*'([^']*)'/i);
    var langMatch = tag.match(/\bsrclang\s*=\s*"([^"]*)"/i) || tag.match(/\bsrclang\s*=\s*'([^']*)'/i);
    list.push({
      language: langMatch ? langMatch[1] : '',
      name: labelMatch ? labelMatch[1] : '',
      src: url
    });
  }

  var srcRegex = /"src":\s*\[0,\s*"([^"]+\.(?:vtt|srt)(?:\?[^"]*)?)"\]/gi;
  var srcMatch2;
  while ((srcMatch2 = srcRegex.exec(decoded)) !== null) {
    var subUrl = fixUrl(srcMatch2[1], baseOrigin);
    if (!subUrl || seen[subUrl]) continue;
    seen[subUrl] = true;
    var start = Math.max(0, srcMatch2.index - 500);
    var context = decoded.slice(start, srcMatch2.index);
    var names = context.match(/"name":\s*\[0,\s*"([^"]*)"\]/g) || [];
    var langs = context.match(/"language":\s*\[0,\s*"([^"]*)"\]/g) || [];
    var fbName = '';
    var fbLang = '';
    if (names.length) {
      var nm = names[names.length - 1].match(/"name":\s*\[0,\s*"([^"]*)"\]/);
      fbName = nm ? nm[1] : '';
    }
    if (langs.length) {
      var lm = langs[langs.length - 1].match(/"language":\s*\[0,\s*"([^"]*)"\]/);
      fbLang = lm ? lm[1] : '';
    }
    if (!fbName) {
      var fileMatch = subUrl.match(/\/([a-z]{2,3}(?:[-_][A-Za-z]{2,4})?)\.(?:vtt|srt)(?:\?|$)/i);
      if (fileMatch) fbName = fileMatch[1];
    }
    list.push({ language: fbLang, name: fbName, src: subUrl });
  }
  return list;
}

function extractPlayerData(html, playerUrl) {
  var baseOrigin = originOf(playerUrl) || PLAYER_ORIGIN_DEFAULT;
  var props = parsePlayerProps(html);
  var manifest = '';
  var subtitles = [];
  if (props) {
    manifest = firstString(props.manifest);
    subtitles = subtitlesFromProps(props, baseOrigin);
  }
  if (!manifest) {
    var decoded = unescapeHtml(String(html || '').replace(/\\\//g, '/'));
    var manifestMatch = decoded.match(/(?:https?:)?\/\/[^"'\s<>]+?\.m3u8[^"'\s<>]*/i);
    if (manifestMatch) manifest = manifestMatch[0];
  }
  if (!subtitles.length) subtitles = subtitlesFromHtmlFallback(html, baseOrigin);
  return {
    manifest: manifest ? fixUrl(manifest, baseOrigin) : '',
    subtitles: subtitles
  };
}

function isEnglishSubtitle(entry) {
  var language = String(entry.language || '').toLowerCase();
  var label = String(entry.label || '').toLowerCase();
  return language === 'en' || language.indexOf('en-') === 0 || language.indexOf('en_') === 0 || label.indexOf('english') !== -1;
}

function buildSubtitles(collected) {
  var byUrl = {};
  var unique = [];
  collected.forEach(function (entry) {
    if (!entry || !entry.src) return;
    var url = fixUrl(entry.src, entry.playerOrigin || PLAYER_ORIGIN_DEFAULT);
    if (!url || byUrl[url]) return;
    byUrl[url] = true;
    var label = String(entry.name || entry.language || 'Subtitle').trim() || 'Subtitle';
    var origin = entry.playerOrigin || PLAYER_ORIGIN_DEFAULT;
    unique.push({
      url: url,
      label: label,
      language: String(entry.language || '').trim(),
      headers: { 'Referer': origin.replace(/\/+$/, '') + '/' }
    });
  });

  unique.sort(function (a, b) {
    var ae = isEnglishSubtitle(a) ? 0 : 1;
    var be = isEnglishSubtitle(b) ? 0 : 1;
    if (ae !== be) return ae - be;
    var al = a.label.toLowerCase();
    var bl = b.label.toLowerCase();
    if (al < bl) return -1;
    if (al > bl) return 1;
    return 0;
  });

  var byLanguage = {};
  var curated = [];
  unique.forEach(function (entry) {
    var key = entry.language ? entry.language.toLowerCase() : entry.label.toLowerCase();
    if (byLanguage[key]) return;
    byLanguage[key] = true;
    curated.push(entry);
  });
  return curated;
}

/* ------------------------------------------------------------------ */
/* Streams                                                             */
/* ------------------------------------------------------------------ */

function emptyStreamResult() {
  return {
    stream: '',
    streams: [],
    subtitle: '',
    subtitles: [],
    subtitlesHeaders: {},
    allSubtitles: []
  };
}

async function extractStreamUrl(url) {
  try {
    var parsed = parseHref(url);
    if (!parsed.showSlug || !parsed.episodeSlug) {
      log('stream: invalid episode link ' + url);
      return JSON.stringify(emptyStreamResult());
    }

    var watchPath = '/' + parsed.showSlug + '/' + parsed.episodeSlug;
    var data = await kaaJson(
      '/api/show/' + encodeURIComponent(parsed.showSlug) + '/episode/' + encodeURIComponent(parsed.episodeSlug),
      { referer: KAA_BASE + watchPath }
    );
    var servers = Array.isArray(data.servers) ? data.servers : [];
    log('stream: ' + watchPath + ' locale=' + (data.language || '?') + ' servers=' + servers.length);
    if (!servers.length) return JSON.stringify(emptyStreamResult());

    var playerResults = await Promise.all(servers.map(function (server) {
      var src = server && (server.src || server.url || server.file);
      if (!src) return Promise.resolve(null);
      var playerUrl = fixUrl(src, KAA_BASE);
      if (!playerUrl) return Promise.resolve(null);
      return soraFetch(playerUrl, {
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        headers: { 'Referer': KAA_BASE + watchPath }
      }).then(async function (res) {
        if (!res) return null;
        var html = await responseText(res);
        if (!responseOk(res)) {
          log('player ' + shortUrl(playerUrl) + ' HTTP ' + (res.status || 'error'));
          return null;
        }
        return { server: server, playerUrl: playerUrl, html: html };
      }).catch(function (err) {
        log('player ' + shortUrl(playerUrl) + ' failed: ' + err);
        return null;
      });
    }));

    var usedTitles = {};
    var seenStreamUrls = {};
    var streams = [];
    var collectedSubtitles = [];

    playerResults.forEach(function (entry) {
      if (!entry) return;
      var server = entry.server || {};
      var playerUrl = entry.playerUrl;
      var playerOrigin = originOf(playerUrl) || PLAYER_ORIGIN_DEFAULT;
      var extracted = extractPlayerData(entry.html, playerUrl);
      var serverName = String(server.name || server.shortName || 'KAA Server').trim() || 'KAA Server';

      extracted.subtitles.forEach(function (subEntry) {
        if (!subEntry || !subEntry.src) return;
        collectedSubtitles.push({
          language: subEntry.language,
          name: subEntry.name,
          src: subEntry.src,
          playerOrigin: playerOrigin
        });
      });

      var manifest = extracted.manifest;
      if (!manifest || !/\.m3u8(?:\?|#|$)/i.test(manifest)) {
        log('player ' + serverName + ': no HLS manifest' + (manifest ? ' (' + shortUrl(manifest) + ')' : ''));
        return;
      }
      var streamUrl = fixUrl(manifest, playerOrigin);
      if (!streamUrl || seenStreamUrls[streamUrl]) return;
      seenStreamUrls[streamUrl] = true;

      var title = serverName;
      if (hasOwn(usedTitles, title)) {
        usedTitles[title] += 1;
        title = title + ' #' + usedTitles[title];
      } else {
        usedTitles[title] = 1;
      }
      streams.push({
        title: title,
        streamUrl: streamUrl,
        headers: {
          'Referer': playerOrigin.replace(/\/+$/, '') + '/',
          'Origin': playerOrigin
        }
      });
    });

    var curated = buildSubtitles(collectedSubtitles);
    var subtitlePairs = [];
    var allSubtitles = [];
    curated.forEach(function (entry) {
      subtitlePairs.push(entry.label, entry.url);
      allSubtitles.push({
        url: entry.url,
        label: entry.label,
        kind: 'subtitles',
        headers: entry.headers
      });
    });

    var primarySubtitle = curated.length ? curated[0] : null;
    var defaultSubtitle = primarySubtitle ? primarySubtitle.url : '';
    var defaultSubtitleHeaders = primarySubtitle ? primarySubtitle.headers : {};
    if (defaultSubtitle) {
      streams.forEach(function (stream) {
        if (!stream.subtitle) stream.subtitle = defaultSubtitle;
        if (!stream.subtitleHeaders) stream.subtitleHeaders = defaultSubtitleHeaders;
      });
    }

    var output = {
      stream: streams.length ? streams[0].streamUrl : '',
      streams: streams,
      subtitle: defaultSubtitle,
      subtitles: subtitlePairs,
      subtitlesHeaders: defaultSubtitleHeaders,
      allSubtitles: allSubtitles
    };

    log('stream: ' + streams.length + ' HLS stream(s) [' + streams.map(function (item) { return item.title; }).join(', ') + '], ' + allSubtitles.length + ' subtitle(s) [' + allSubtitles.map(function (item) { return item.label; }).join(', ') + ']');
    if (!streams.length) log('stream: no playable HLS stream for ' + watchPath);
    return JSON.stringify(output);
  } catch (err) {
    log('stream failed: ' + err);
    return JSON.stringify(emptyStreamResult());
  }
}
