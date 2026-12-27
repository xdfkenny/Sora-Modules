// Atsumaru (atsu.moe) manga module — JSON API, CDN images on cdn.atsu.moe (HTTP 200 without Referer).
const BASE_URL = "https://atsu.moe";
const CDN_URL = "https://cdn.atsu.moe";

function toCdnUrl(pathOrUrl) {
    const s = String(pathOrUrl || "").trim();
    if (!s) return "";
    if (/^https?:\/\/atsu\.moe\/static\//i.test(s)) {
        return s.replace(/^https?:\/\/atsu\.moe/i, CDN_URL);
    }
    if (/^https?:\/\//i.test(s)) return s;
    return CDN_URL + (s.startsWith("/") ? s : "/" + s);
}

function parseMangaId(input) {
    const s = String(input || "").trim();
    if (!s) return "";
    const m = s.match(/\/manga\/([^/?#]+)/i) || s.match(/\/read\/([^/?#]+)/i);
    return m ? m[1] : s;
}

function parseChapterRef(input) {
    const s = String(input || "").trim();
    const m = s.match(/\/read\/([^/?#]+)\/([^/?#]+)/i);
    if (m) return { mangaId: m[1], chapterId: m[2] };
    const parts = s.split(":");
    if (parts.length === 2 && parts[0] && parts[1]) {
        return { mangaId: parts[0], chapterId: parts[1] };
    }
    return { mangaId: "", chapterId: "" };
}

async function searchResults(keyword, page = 0) {
    try {
        const q = String(keyword || "").trim();
        if (!q) return [];
        const url = `${BASE_URL}/api/rs/search/series?q=${encodeURIComponent(q)}&limit=20`;
        const response = await soraFetch(url);
        if (!response) return [];
        const data = await parseJson(response);
        const items = Array.isArray(data && data.items) ? data.items : [];
        const qLower = q.toLowerCase();

        const results = items
            .filter(item => item && item.id && item.title)
            .map(item => {
                const href = `${BASE_URL}/manga/${item.id}`;
                const image = toCdnUrl(item.posterMedium || item.poster || item.posterSmall);
                return {
                    id: href,
                    href: href,
                    imageURL: image,
                    image: image,
                    title: String(item.title).trim()
                };
            });

        results.sort((a, b) => {
            const ta = a.title.toLowerCase();
            const tb = b.title.toLowerCase();
            const score = t => t === qLower ? 0 : (t.indexOf(qLower) === 0 ? 1 : (t.indexOf(qLower) !== -1 ? 2 : 3));
            const d = score(ta) - score(tb);
            return d !== 0 ? d : ta.length - tb.length;
        });

        return results;
    } catch (err) {
        console.log("[Atsumaru] searchResults error: " + err);
        return [];
    }
}

async function extractDetails(url) {
    try {
        const mangaId = parseMangaId(url);
        if (!mangaId) return { description: "", tags: [] };
        const response = await soraFetch(`${BASE_URL}/api/manga/page?id=${encodeURIComponent(mangaId)}`);
        if (!response) return { description: "", tags: [] };
        const data = await parseJson(response);
        const page = (data && data.mangaPage) || {};

        const description = String(page.synopsis || "").trim();
        const tags = [];
        const seen = new Set();

        for (const g of (Array.isArray(page.genres) ? page.genres : [])) {
            const name = g && g.name ? String(g.name).trim() : "";
            if (name && !seen.has(name)) {
                seen.add(name);
                tags.push(name);
            }
        }
        for (const t of (Array.isArray(page.tags) ? page.tags : [])) {
            if (!t || t.isSpoiler) continue;
            const name = t.name ? String(t.name).trim() : "";
            if (name && !seen.has(name)) {
                seen.add(name);
                tags.push(name);
            }
        }

        return { description, tags };
    } catch (err) {
        console.log("[Atsumaru] extractDetails error: " + err);
        return { description: "", tags: [] };
    }
}

async function extractChapters(url) {
    try {
        const mangaId = parseMangaId(url);
        if (!mangaId) return { en: [] };

        const [pageResp, chapResp] = await Promise.all([
            soraFetch(`${BASE_URL}/api/manga/page?id=${encodeURIComponent(mangaId)}`),
            soraFetch(`${BASE_URL}/api/manga/allChapters?mangaId=${encodeURIComponent(mangaId)}`)
        ]);

        const scanlatorNames = {};
        if (pageResp) {
            const pageData = await parseJson(pageResp);
            const scanlators = (pageData && pageData.mangaPage && Array.isArray(pageData.mangaPage.scanlators))
                ? pageData.mangaPage.scanlators
                : [];
            for (const sc of scanlators) {
                if (sc && sc.id && sc.name) scanlatorNames[sc.id] = String(sc.name).trim();
            }
        }

        if (!chapResp) return { en: [] };
        const chapData = await parseJson(chapResp);
        const chapters = Array.isArray(chapData && chapData.chapters) ? chapData.chapters : [];

        const grouped = new Map();
        for (const ch of chapters) {
            if (!ch || !ch.id) continue;
            const num = typeof ch.number === "number" ? ch.number : parseFloat(ch.number);
            const chapterNum = isNaN(num) ? 0 : num;
            const chapterKey = String(chapterNum);
            const title = String(ch.title || ("Chapter " + chapterKey)).trim();
            const groupName = scanlatorNames[ch.scanlationMangaId] || "";
            const entry = {
                id: `${BASE_URL}/read/${mangaId}/${ch.id}`,
                title: title,
                chapter: chapterNum,
                scanlation_group: groupName
            };
            if (!grouped.has(chapterKey)) grouped.set(chapterKey, []);
            grouped.get(chapterKey).push(entry);
        }

        const results = Array.from(grouped.entries()).sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]));
        return { en: results };
    } catch (err) {
        console.log("[Atsumaru] extractChapters error: " + err);
        return { en: [] };
    }
}

async function extractImages(chapterUrl) {
    try {
        const ref = parseChapterRef(chapterUrl);
        if (!ref.mangaId || !ref.chapterId) return [];
        const apiUrl = `${BASE_URL}/api/read/chapter?mangaId=${encodeURIComponent(ref.mangaId)}&chapterId=${encodeURIComponent(ref.chapterId)}`;
        const response = await soraFetch(apiUrl);
        if (!response) return [];
        const data = await parseJson(response);
        const pages = (data && data.readChapter && Array.isArray(data.readChapter.pages))
            ? data.readChapter.pages
            : [];

        return pages
            .slice()
            .sort((a, b) => (a.number || 0) - (b.number || 0))
            .map(p => toCdnUrl(p && p.image))
            .filter(Boolean);
    } catch (err) {
        console.log("[Atsumaru] extractImages error: " + err);
        return [];
    }
}

async function parseJson(response) {
    if (!response) return null;
    if (typeof response.json === "function") {
        const res = response.json();
        return res && typeof res.then === "function" ? await res : res;
    }
    const text = typeof response.text === "function" ? await response.text() : String(response);
    return JSON.parse(text);
}

async function soraFetch(url, options = {}) {
    const headers = Object.assign({
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Referer": BASE_URL + "/"
    }, options.headers || {});
    try {
        if (typeof fetchv2 === "function") {
            return await fetchv2(url, headers, options.method || "GET", options.body || null);
        }
        return await fetch(url, { method: options.method || "GET", headers, body: options.body || null });
    } catch (e) {
        try {
            return await fetch(url, { method: options.method || "GET", headers, body: options.body || null });
        } catch (err) {
            console.log("[Atsumaru] fetch error: " + err);
            return null;
        }
    }
}
