/* MangaWorld (mangaworld.me) — rebuilt 2026-11-26 for the new server-rendered
 * theme. mangaworld.mx now 301s to mangaworld.me, and the old Nuxt
 * "__NUXT_DATA__ / parseMCData" payload is gone:
 *
 *   /archive?keyword=<kw>&page=N   → <article class="card archive-card">
 *   /manga/<id>/<slug>             → .manga-plot + <a class="ch" href="/read/…">
 *   /manga/<id>/<slug>/read/<id>   → <img class="reader-page" src="…">
 *
 * Images live on cdn.mangaworld.me and need no Referer.
 */

const MW_BASE = "https://www.mangaworld.me";
const MW_CDN = "https://cdn.mangaworld.me";

function mwDecode(value) {
    return String(value || "")
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/&apos;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&")
        .trim();
}

function mwAbsolute(url) {
    const raw = mwDecode(url);
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw)) return raw;
    if (raw.charAt(0) === "/") return MW_BASE + raw;
    return MW_BASE + "/" + raw;
}

async function searchResults(keyword, page = 1) {
    const results = [];
    try {
        const searchUrl =
            MW_BASE + "/archive?keyword=" + encodeURIComponent(keyword) +
            "&page=" + (page || 1);
        const response = await soraFetch(searchUrl);
        if (!response) return results;
        const html = await response.text();

        // Split on the article marker (each result card is one article).
        const parts = String(html).split('<article class="card archive-card">').slice(1);
        const seen = new Set();
        for (const part of parts) {
            const body = part.split("</article>")[0];
            const hrefMatch = body.match(/href="([^"]+)"/);
            const titleMatch = body.match(/title="([^"]+)"/) || body.match(/alt="([^"]+)"/);
            const imgMatch = body.match(/<img[^>]+src="([^"]+)"/);
            if (!hrefMatch) continue;
            const id = mwAbsolute(hrefMatch[1]);
            if (!/\/manga\/\d+/i.test(id) || seen.has(id)) continue;
            seen.add(id);
            results.push({
                id,
                title: mwDecode(titleMatch ? titleMatch[1] : ""),
                imageURL: imgMatch ? mwAbsolute(imgMatch[1]) : "",
            });
        }
        return results;
    } catch (err) {
        return results;
    }
}

async function extractDetails(url) {
    try {
        const response = await soraFetch(url);
        if (!response) return { description: "", tags: [] };
        const html = await response.text();

        let description = "";
        const plot = html.match(/<p class="manga-plot">([\s\S]*?)<\/p>/i);
        if (plot) description = mwDecode(plot[1].replace(/<[^>]+>/g, ""));
        if (!description) {
            const meta = html.match(/<meta name="description" content="([^"]*)"/i) ||
                html.match(/<meta property="og:description" content="([^"]*)"/i);
            if (meta) description = mwDecode(meta[1]);
        }

        const tags = [];
        const tagRe = /<a[^>]+href="[^"]*\?genre=([^"&]+)"[^>]*>([^<]+)<\/a>/gi;
        let tag;
        while ((tag = tagRe.exec(html)) !== null) {
            const name = mwDecode(tag[2]);
            if (name && tags.indexOf(name) === -1) tags.push(name);
        }

        return { description, tags };
    } catch (err) {
        return { description: "", tags: [] };
    }
}

async function extractChapters(url) {
    const results = [];
    try {
        const response = await soraFetch(url);
        if (!response) return { it: results };
        const html = await response.text();

        const chRe = /<a class="ch" href="([^"]+)" title="([^"]*)"/g;
        let m;
        const seen = new Set();
        while ((m = chRe.exec(html)) !== null) {
            const id = mwAbsolute(m[1]);
            if (!id || seen.has(id)) continue;
            seen.add(id);
            const title = mwDecode(m[2]);
            const numMatch = /capitolo\s*([0-9]+(?:\.[0-9]+)?)/i.exec(title) ||
                /([0-9]+(?:\.[0-9]+)?)/.exec(title);
            const chapter = numMatch ? numMatch[1] : "0";
            results.push([
                String(chapter),
                [{
                    id,
                    title: title || ("Capitolo " + chapter),
                    chapter: parseFloat(chapter) || 0,
                }],
            ]);
        }

        results.sort(function (a, b) { return parseFloat(a[0]) - parseFloat(b[0]); });
        return { it: results };
    } catch (err) {
        return { it: results };
    }
}

async function extractImages(chapterUrl) {
    const results = [];
    try {
        const response = await soraFetch(chapterUrl);
        if (!response) return results;
        const html = await response.text();

        const imgRe = /<img[^>]*class="reader-page"[^>]*src="([^"]+)"[^>]*>/g;
        let m;
        while ((m = imgRe.exec(html)) !== null) {
            const src = mwAbsolute(m[1]);
            if (src) results.push(src);
        }
        // src may precede class in some templates
        if (!results.length) {
            const altRe = /<img[^>]*src="([^"]+)"[^>]*class="reader-page"[^>]*>/g;
            while ((m = altRe.exec(html)) !== null) {
                const src = mwAbsolute(m[1]);
                if (src) results.push(src);
            }
        }
        return results;
    } catch (err) {
        return results;
    }
}

async function soraFetch(url, options = { headers: {}, method: "GET", body: null }) {
    try {
        return await fetchv2(url, options.headers || {}, options.method || "GET", options.body || null);
    } catch (e) {
        try {
            return await fetch(url, options);
        } catch (err) {
            return null;
        }
    }
}
