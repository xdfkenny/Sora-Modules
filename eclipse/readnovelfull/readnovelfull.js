// ============================================================
// Eclipse (Soupy-dev/Eclipse, fork of cranci1/Luna) legacy-module
// compatibility shim for readnovelfull.
//
// Eclipse runs reader modules in a bare JSContext. What it provides:
//   manga env: fetch(url, options) -> Promise<{status, headers, text(), json(), data}>
//   novel env: fetch(url, headers) -> Promise<text>
//              fetchv2(url, hdrs, method, body) -> Promise<{status, headers, body, text(), json()}>
//   shared:    console.log, Promise, setTimeout, btoa/atob (novel env only)
//   missing:   URL constructor, atob/btoa (manga env), console.error/warn/info/debug
//
// This prelude fills those gaps so the module below runs unchanged in
// BOTH the original app and Eclipse. Every shim is guarded — it only
// installs itself when the host has not already provided the global.
// ============================================================
(function () {
    var g = (typeof globalThis !== "undefined") ? globalThis
          : (typeof self !== "undefined") ? self
          : this;

    // atob / btoa — absent from Kanzen's manga JSContext; the novel env
    // provides its own, so the guards leave those untouched.
    var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    if (typeof g.atob !== "function") {
        g.atob = function (input) {
            var b64 = String(input).replace(/[^A-Za-z0-9+/=]/g, "");
            var out = [];
            for (var i = 0; i < b64.length; i += 4) {
                var n1 = B64.indexOf(b64.charAt(i));
                var n2 = B64.indexOf(b64.charAt(i + 1));
                if (n1 < 0 || n2 < 0) break;
                var c2c = b64.charAt(i + 2);
                var c3c = b64.charAt(i + 3);
                var n3 = (c2c === "=" || c2c === "") ? -1 : B64.indexOf(c2c);
                var n4 = (c3c === "=" || c3c === "") ? -1 : B64.indexOf(c3c);
                out.push(String.fromCharCode((n1 << 2) | (n2 >> 4)));
                if (n3 >= 0) out.push(String.fromCharCode(((n2 & 15) << 4) | (n3 >> 2)));
                if (n4 >= 0) out.push(String.fromCharCode(((n3 & 3) << 6) | n4));
            }
            return out.join("");
        };
    }
    if (typeof g.btoa !== "function") {
        g.btoa = function (s) {
            s = String(s);
            var out = "";
            var i = 0;
            while (i < s.length) {
                var c1 = s.charCodeAt(i++) & 0xFF;
                var c2 = i < s.length ? (s.charCodeAt(i++) & 0xFF) : -1;
                var c3 = i < s.length ? (s.charCodeAt(i++) & 0xFF) : -1;
                out += B64.charAt(c1 >> 2);
                out += B64.charAt(((c1 & 3) << 4) | ((c2 >= 0) ? (c2 >> 4) : 0));
                out += c2 >= 0 ? B64.charAt((((c2 & 15) << 2)) | ((c3 >= 0) ? (c3 >> 6) : 0)) : "=";
                out += c3 >= 0 ? B64.charAt(c3 & 63) : "=";
            }
            return out;
        };
    }

    // URL — JSC has no WHATWG URL constructor. Covers what the modules
    // need: absolute passthrough, protocol-relative, and same-base
    // relative resolution against the second argument.
    if (typeof g.URL !== "function") {
        function makeURL(full) {
            var url = {};
            url.href = full;
            var noHash = full.split("#");
            var main = noHash[0].split("?");
            var pathQ = main[0];
            var pm = pathQ.match(/^([a-z][a-z0-9+.-]*:)?\/\/([^\/?#]*)/i);
            var proto = pm && pm[1] ? pm[1] : "";
            var host = pm ? pm[2].toLowerCase() : "";
            url.origin = host ? (proto || "https:") + "//" + host : "";
            url.protocol = (proto || "about:").toLowerCase();
            url.host = host;
            var hp = host.split(":");
            url.hostname = hp[0];
            url.port = hp.length > 1 ? hp[1] : "";
            var originLen = pm ? pm[0].length : 0;
            url.pathname = host ? pathQ.slice(originLen) || "/" : (pm ? "" : pathQ);
            url.search = main[1] ? "?" + main[1] : "";
            url.hash = noHash[1] ? "#" + noHash[1] : "";
            url.searchParams = {
                get: function (k) {
                    if (!url.search) return null;
                    var pairs = url.search.replace(/^\?/, "").split("&");
                    for (var i = 0; i < pairs.length; i++) {
                        var kv = pairs[i].split("=");
                        if (decodeURIComponent(kv[0]) === k) return decodeURIComponent(kv[1] || "");
                    }
                    return null;
                },
                toString: function () { return url.search.replace(/^\?/, ""); }
            };
            url.toString = function () { return full; };
            url.toJSON = function () { return full; };
            return url;
        }
        g.URL = function (input, base) {
            var src = String(input == null ? "" : input);
            if (src.indexOf("//") === 0) src = "https:" + src;
            if (src.match(/^[a-z][a-z0-9+.-]*:\/\/[^\/?#]*/i)) return makeURL(src);
            if (base) {
                var bm = String(base).match(/^([a-z][a-z0-9+.-]*:)?\/\/([^\/?#]*)(\/[^?#]*)?/i);
                if (bm) {
                    var origin = (bm[1] || "https:") + "//" + bm[2];
                    if (src.charAt(0) === "/") {
                        return makeURL(origin + src);
                    }
                    var pathPart = bm[3] || "/";
                    var dir = pathPart.charAt(pathPart.length - 1) === "/"
                        ? pathPart
                        : pathPart.substring(0, pathPart.lastIndexOf("/") + 1);
                    return makeURL(origin + dir + src);
                }
            }
            return makeURL(src);
        };
    }

    // console.error/warn/info/debug — Eclipse's console exposes only .log
    if (g.console && typeof g.console.log === "function") {
        var c = g.console;
        var forward = function () {
            var a = Array.prototype.slice.call(arguments);
            c.log.apply(c, a.length ? a : [""]);
        };
        if (typeof c.error !== "function") c.error = forward;
        if (typeof c.warn !== "function") c.warn = forward;
        if (typeof c.info !== "function") c.info = forward;
        if (typeof c.debug !== "function") c.debug = forward;
    }
})();

// ReadNovelFull's origin (readnovelfull.com) intermittently answers
// Cloudflare 521 and readnovelfull.net now redirects to NovelBuddy. Keep it
// as primary and fall back to the Novel Phoenix catalogue (same novel
// network) when the primary returns nothing; Phoenix URLs are handled by
// the extract* functions below too.
const RNF_PHOENIX_BASE = 'https://novelphoenix.com';

function rnfStrip(html) {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#0?39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim();
}

async function rnfPhoenixSearch(keyword) {
    const response = await soraFetch(`${RNF_PHOENIX_BASE}/search?keyword=${encodeURIComponent(keyword)}`);
    if (!response) return [];
    const html = await response.text();
    const results = [];
    const seen = {};
    const re = /<li class="novel-item">[\s\S]*?<a href="([^"]+)"[\s\S]*?<img[^>]+src="([^"]+)"[\s\S]*?<h4 class="novel-title[^>]*>([^<]+)<\/h4>/g;
    let match;
    while ((match = re.exec(html)) !== null) {
        const href = match[1].startsWith('http') ? match[1] : RNF_PHOENIX_BASE + match[1];
        if (seen[href]) continue;
        seen[href] = true;
        let image = match[2].trim();
        if (image && !image.startsWith('http')) image = RNF_PHOENIX_BASE + image;
        results.push({ title: rnfStrip(match[3]), href: href, image: image });
    }
    return results;
}

async function searchResults(keyword) {
    try {
        const encodedKeyword = encodeURIComponent(keyword);

        // Primary: full search page (returns rows with cover images)
        try {
            const url = `https://readnovelfull.com/novel-list/search?keyword=${encodedKeyword}`;
            const response = await soraFetch(url);
            if (response && response.status === 200) {
                const html = await response.text();
                const results = [];
                const rowRegex = /<div class="row">([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/g;
                let rowMatch;
                while ((rowMatch = rowRegex.exec(html)) !== null) {
                    const rowHtml = rowMatch[1];
                    const imgMatch = rowHtml.match(/<img\s+src="([^"]+)"[^>]*class="cover"/);
                    const linkMatch = rowHtml.match(/<h3 class="novel-title">\s*<a href="([^"]+)"\s+title="([^"]+)"/);
                    if (imgMatch && linkMatch) {
                        let image = imgMatch[1];
                        if (!image.startsWith("http")) image = "https:" + image;
                        results.push({
                            title: decodeHtmlEntities(linkMatch[2]),
                            href: "https://readnovelfull.com" + linkMatch[1],
                            image
                        });
                    }
                }
                if (results.length > 0) {
                    console.log(JSON.stringify(results));
                    return JSON.stringify(results);
                }
            }
        } catch (e) {
            console.error("Primary search failed, trying ajax: " + e);
        }

        // Fallback: ajax lightweight search (HTML anchor list, no images) — fetch each page for the cover
        try {
            const ajaxUrl = `https://readnovelfull.com/ajax/search-novel?keyword=${encodedKeyword}`;
            const ajaxResponse = await soraFetch(ajaxUrl);
            const ajaxHtml = ajaxResponse ? await ajaxResponse.text() : '';
            const anchorRegex = /<a\s+href="(\/[^"]+\.html)"\s+class="list-group-item"\s+title="([^"]+)"/g;
            const seen = {};
            const pages = [];
            let anchorMatch;
            while ((anchorMatch = anchorRegex.exec(ajaxHtml)) !== null) {
                const href = "https://readnovelfull.com" + anchorMatch[1];
                if (!seen[href]) {
                    seen[href] = true;
                    pages.push({ title: decodeHtmlEntities(anchorMatch[2]), href });
                }
            }

            const results = [];
            const coverJobs = pages.slice(0, 10).map(p =>
                fetchCover(p.href).then(image => ({ ...p, image: image || "" }))
            );
            const settled = await Promise.all(coverJobs);
            for (const r of settled) results.push(r);
            if (results.length > 0) {
                console.log(JSON.stringify(results));
                return JSON.stringify(results);
            }
        } catch (e) {
            console.error("Ajax search failed, trying Novel Phoenix: " + e);
        }

        // Final fallback: Novel Phoenix (live mirror of the same network).
        const phoenix = await rnfPhoenixSearch(keyword);
        console.log(JSON.stringify(phoenix));
        return JSON.stringify(phoenix);
    } catch (error) {
        console.error("Error fetching or parsing: " + error);
        return JSON.stringify([]);
    }
}

async function fetchCover(novelUrl) {
    try {
        const response = await soraFetch(novelUrl);
        if (!response) return "";
        const html = await response.text();
        const ogMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i)
            || html.match(/<img\s+src="([^"]+)"[^>]*class="cover"/);
        if (ogMatch) {
            let image = ogMatch[1];
            if (!image.startsWith("http")) image = "https:" + image;
            return image;
        }
        return "";
    } catch (e) {
        return "";
    }
}

async function extractDetails(url) {
  try {
    const response = await soraFetch(url);
    const htmlText = await response.text();

    let description = "No description available";
    let aliases = 'N/A';
    let airdate = 'N/A';
    if (/novelphoenix\.com/i.test(String(url))) {
      const summaryMatch = htmlText.match(/<div class="summary">[\s\S]*?<div class="content[^"]*">([\s\S]*?)<\/div>/i);
      if (summaryMatch) description = rnfStrip(summaryMatch[1]) || description;
    } else {
      const descMatch = htmlText.match(/<div class="desc-text"[^>]*itemprop="description"[^>]*>([\s\S]*?)<\/div>/i);
      description = descMatch
        ? descMatch[1]
            .replace(/<p[^>]*>/gi, '')
            .replace(/<\/p>/gi, '')
            .replace(/\s+/g, ' ')
            .trim()
        : "No description available";
    }

    const transformedResults = [{
      description,
      aliases,
      airdate
    }];

    console.log(JSON.stringify(transformedResults));
    return JSON.stringify(transformedResults);

  } catch (error) {
    console.log('Details error:' + error);
    return JSON.stringify([{
      description: 'Error loading description',
      aliases: 'N/A',
      airdate: 'N/A'
    }]);
  }
}

async function extractChapters(url) {
  try {
    const response = await soraFetch(url);
    const htmlText = await response.text();

    if (/novelphoenix\.com/i.test(String(url))) {
      const countMatch = htmlText.match(/(\d+)\s*<\/strong>\s*<small>\s*Chapters/i);
      const total = countMatch ? parseInt(countMatch[1], 10) : 0;
      const phoenixChapters = [];
      for (let i = 1; i <= total; i++) {
        phoenixChapters.push({
          title: `Chapter ${i}`,
          href: `${String(url).replace(/\/+$/, '')}/chapter-${i}`,
          number: i
        });
      }
      return JSON.stringify(phoenixChapters);
    }

    const novelIdMatch = htmlText.match(/<div id="rating"[^>]*data-novel-id="([^"]+)"[^>]*>/i);
    if (!novelIdMatch) {
      throw new Error("Novel ID not found");
    }
    const novelId = novelIdMatch[1];

    const chaptersResponse = await soraFetch(`https://readnovelfull.com/ajax/chapter-archive?novelId=${novelId}`);
    const chaptersHtml = await chaptersResponse.text();

    const chapters = [];
    const chapterRegex = /<a\s+href="([^"]+)"\s+title="([^"]+)"[^>]*>[\s\S]*?<span[^>]*class="[^"]*\bnchr-text\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;

    let match;
    while ((match = chapterRegex.exec(chaptersHtml)) !== null) {
      const href = "https://readnovelfull.com" + match[1];
      const titleFromAttr = match[2].trim();
      const titleFromSpan = match[3].replace(/\s+/g, ' ').trim();

      const title = titleFromAttr || titleFromSpan;

      chapters.push({ title, href });
    }

    chapters.sort((a, b) => {
      const numA = parseFloat(a.title.match(/Chapter\s+(\d+)/i)?.[1]) || 0;
      const numB = parseFloat(b.title.match(/Chapter\s+(\d+)/i)?.[1]) || 0;
      return numA - numB;
    });

    chapters.forEach((chapter, index) => {
      chapter.number = index + 1;
    });

    console.log(JSON.stringify(chapters));
    return JSON.stringify(chapters);

  } catch (error) {
    console.error('Fetch error in extractChapters:', error);
    return JSON.stringify([{
      href: url,
      title: "Error fetching chapters",
      number: 0
    }]);
  }
}

async function extractText(url) {
  try {
    const response = await soraFetch(url);
    let htmlText = await response.text();

    if (/novelphoenix\.com/i.test(String(url))) {
      const phoenixMatch = htmlText.match(/<div id="content"[^>]*>([\s\S]*)<\/div>/i);
      if (!phoenixMatch) throw new Error("Content block not found");
      let phoenixContent = phoenixMatch[1];
      phoenixContent = phoenixContent.replace(/<div id="pf-\d+-\d+"[^>]*>[\s\S]*?<\/div>/gi, '');
      phoenixContent = phoenixContent.replace(/<script[\s\S]*?<\/script>/gi, '');
      phoenixContent = phoenixContent.replace(/<div class="text-center ads-holder[^>]*>[\s\S]*?<\/div>/gi, '');
      phoenixContent = phoenixContent.replace(/<div class="ads-holder[^>]*>[\s\S]*?<\/div>/gi, '');
      const paragraphs = [...phoenixContent.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map(m => m[0].trim());
      return paragraphs.join('\n');
    }

    const startPattern = /<div id="chr-content"[^>]*>/;
    const endPattern = /<\/div><hr class="chr-end">\s*<div class="chr-nav" id="chr-nav-bottom">/;

    const startMatch = htmlText.search(startPattern);
    const endMatch = htmlText.search(endPattern);

    if (startMatch === -1 || endMatch === -1) {
      throw new Error("Content markers not found");
    }

    const startIndex = htmlText.match(startPattern)[0].length + startMatch;
    let content = htmlText.substring(startIndex, endMatch).trim();

    content = content.replace(/<div id="pf-\d+-\d+"[^>]*>[\s\S]*?<\/div>/gi, '');
    content = content.replace(/<script[\s\S]*?<\/script>/gi, '');
    content = content.replace(/<div class="text-center ads-holder[^>]*>[\s\S]*?<\/div>/gi, '');
    content = content.replace(/<div class="ads-holder[^>]*>[\s\S]*?<\/div>/gi, '');
    content = content.trim();

    if (!content) {
      throw new Error("No content found between markers");
    }

    console.log(content);
    return content;

  } catch (error) {
    console.log("Fetch error in extractText: " + error);
    return '<p>Error extracting text</p>';
  }
}

async function soraFetch(url, options = {
    headers: {},
    method: 'GET',
    body: null
}) {
    const headers = Object.assign({
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
    }, options.headers ?? {});
    try {
        return await fetchv2(url, headers, options.method ?? 'GET', options.body ?? null);
    } catch (e) {
        try {
            return await fetch(url, Object.assign({}, options, { headers }));
        } catch (error) {
            return null;
        }
    }
}

function decodeHtmlEntities(text) {
    const entities = {
        '&#x2014;': '—',
        '&#x2013;': '–',
        '&amp;': '&',
        '&lt;': '<',
        '&gt;': '>',
        '&quot;': '"',
        '&#x27;': "'",
        '&#x2F;': '/',
        '&#x60;': '`',
        '&#x3D;': '=',
        '&nbsp;': ' '
    };

    return text.replace(/&#x[\dA-Fa-f]+;|&\w+;/g, (match) => {
        return entities[match] || match;
    });
}
