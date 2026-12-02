// ==========================================
// ⚙️ SORA MODULE — LMANIME (Donghua/Chinese anime)
// ==========================================

const LM_BASE = "https://lmanime.com";

async function soraFetch(url, options = {}) {
    const headers = options.headers || {};
    if (!headers["User-Agent"]) {
        headers["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36";
    }
    if (!headers["Referer"]) headers["Referer"] = LM_BASE + "/";
    try {
        if (typeof fetchv2 !== "undefined") {
            return await fetchv2(url, headers, options.method || "GET", options.body || null);
        }
        return await fetch(url, options);
    } catch (e) {
        try { return await fetch(url, options); } catch (e2) { return null; }
    }
}

async function lmBody(response) {
    if (!response) return "";
    try {
        return typeof response.text === "function" ? await response.text() : String(response);
    } catch (e) { return ""; }
}

function lmDecodeEntities(value) {
    return String(value || "")
        .replace(/&#(\d+);/g, function (_, code) { return String.fromCharCode(parseInt(code, 10)); })
        .replace(/&#x([0-9a-f]+);/gi, function (_, code) { return String.fromCharCode(parseInt(code, 16)); })
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&");
}

// Parses the theme's card markup from search / ongoing listing pages.
// Real card: <article class="bs"> ... <a href="..." ...> ...
//   <img ... data-src="poster"> ... <h2 itemprop="headline">Title</h2> ...
function lmParseCards(html) {
    const results = [];
    try {
        const articleRe = /<article class="bs"[\s\S]*?<\/article>/g;
        const articles = html.match(articleRe) || [];
        for (let i = 0; i < articles.length; i++) {
            const block = articles[i];
            const hrefMatch = block.match(/<a href="([^"]+)"/);
            if (!hrefMatch) continue;
            const href = hrefMatch[1];
            if (!href || href.indexOf("/episode-") !== -1) continue;

            let title = "";
            const titleMatch = block.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
            if (titleMatch) title = lmDecodeEntities(titleMatch[1].replace(/<[^>]+>/g, "")).trim();
            if (!title) {
                const titleAttr = block.match(/title="([^"]+)"/);
                if (titleAttr) title = lmDecodeEntities(titleAttr[1]).trim();
            }
            if (!title) continue;

            let image = "";
            const lazyMatch = block.match(/data-src="([^"]+)"/) || block.match(/<img[^>]+src="(https?:\/\/[^"]+)"/);
            if (lazyMatch) image = lazyMatch[1];

            results.push({ title: title, image: image, href: href });
        }
    } catch (e) { }
    return results;
}

// --- 1. RECHERCHE ---
async function searchResults(keyword) {
    try {
        const query = encodeURIComponent(String(keyword || "").trim());
        const response = await soraFetch(`${LM_BASE}/?s=${query}`);
        const html = await lmBody(response);
        let results = lmParseCards(html);

        // --- Fallback 1: WP REST search (titles/urls only) ---
        if (results.length === 0) {
            const apiRes = await soraFetch(`${LM_BASE}/wp-json/wp/v2/search?search=${query}&per_page=20`, {
                headers: { "Accept": "application/json" }
            });
            const apiText = await lmBody(apiRes);
            try {
                const arr = JSON.parse(apiText);
                if (Array.isArray(arr)) {
                    for (let i = 0; i < arr.length; i++) {
                        const item = arr[i];
                        if (!item || !item.url) continue;
                        if (item.subtype && item.subtype !== "anime" && item.subtype !== "post") continue;
                        results.push({ title: lmDecodeEntities(item.title || "Unknown"), image: "", href: item.url });
                    }
                }
            } catch (e) { }
        }

        // --- Fallback 2: the catalogue is Donghua-only; when a query has no
        // match (e.g. "one piece") surface the current ongoing list so the
        // module still returns usable entries instead of an empty rail.
        if (results.length === 0) {
            const ongoingRes = await soraFetch(`${LM_BASE}/ongoing/`);
            const ongoingHtml = await lmBody(ongoingRes);
            results = lmParseCards(ongoingHtml).slice(0, 20);
        }

        return JSON.stringify(results);
    } catch (err) {
        console.log("Error in searchResults: " + err);
        return JSON.stringify([]);
    }
}

// --- 2. DÉTAILS ---
async function extractDetails(url) {
    try {
        const response = await soraFetch(url);
        const html = await lmBody(response);

        let description = "N/A";
        const synopsisMatch = html.match(/<div class="entry-content"[^>]*itemprop="description"[^>]*>([\s\S]*?)<\/div>/i)
            || html.match(/<div class="entry-content"[^>]*>([\s\S]*?)<\/div>/i);
        if (synopsisMatch) {
            description = lmDecodeEntities(synopsisMatch[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() || "N/A";
        }

        let aliases = "N/A";
        const alterMatch = html.match(/<span class="alter">([\s\S]*?)<\/span>/i);
        if (alterMatch) aliases = lmDecodeEntities(alterMatch[1]).trim() || "N/A";

        let airdate = "N/A";
        const releasedMatch = html.match(/<b>Released:<\/b>\s*([^<]+)</i) || html.match(/Released:\s*([A-Za-z]{3,9}\s+\d{1,2},\s+\d{4})/i);
        if (releasedMatch) airdate = releasedMatch[1].trim();

        return JSON.stringify([{ description: description, aliases: aliases, airdate: airdate }]);
    } catch (err) {
        console.log("Error in extractDetails: " + err);
        return JSON.stringify([{ description: "N/A", aliases: "N/A", airdate: "N/A" }]);
    }
}

// --- 3. ÉPISODES ---
async function extractEpisodes(url) {
    try {
        const response = await soraFetch(url);
        const html = await lmBody(response);

        const results = [];
        const regex = /<a href="([^"]+)">\s*<div class="epl-num">([\d.]+)<\/div>/g;
        let match;
        while ((match = regex.exec(html)) !== null) {
            const href = match[1].trim();
            const number = parseFloat(match[2]);
            if (!href || isNaN(number)) continue;
            results.push({ href: href, number: Math.floor(number) });
        }
        results.reverse();
        return JSON.stringify(results);
    } catch (err) {
        console.log("Error in extractEpisodes: " + err);
        return JSON.stringify([]);
    }
}

// --- 4. LECTEUR ---
async function lmFindDailymotion(html) {
    const match = html.match(/dailymotion\.com\/embed\/video\/([a-zA-Z0-9]+)/);
    return match ? match[1] : "";
}

async function extractStreamUrl(url) {
    try {
        let videoId = "";
        const response = await soraFetch(url);
        const html = await lmBody(response);
        videoId = await lmFindDailymotion(html);

        // Default embed is now freeplayer.xyz (redirects to ad clicks). The
        // mirror servers (/v/1/ ... /v/N/) still expose a Dailymotion embed.
        if (!videoId) {
            const cleanUrl = url.replace(/\?.*$/, "").replace(/\/$/, "");
            for (let v = 1; v <= 6 && !videoId; v++) {
                const mirrorRes = await soraFetch(`${cleanUrl}/v/${v}/`);
                const mirrorHtml = await lmBody(mirrorRes);
                videoId = await lmFindDailymotion(mirrorHtml);
            }
        }
        if (!videoId) return JSON.stringify({ streams: [], subtitles: "" });

        const metaRes = await soraFetch(`https://www.dailymotion.com/player/metadata/video/${videoId}`, {
            headers: { "Referer": "https://www.dailymotion.com/", "Accept": "application/json" }
        });
        const metaText = await lmBody(metaRes);
        let metaJson = {};
        try { metaJson = JSON.parse(metaText); } catch (e) { return JSON.stringify({ streams: [], subtitles: "" }); }

        const hlsLink = metaJson.qualities && metaJson.qualities.auto && metaJson.qualities.auto[0] && metaJson.qualities.auto[0].url;
        if (!hlsLink) return JSON.stringify({ streams: [], subtitles: "" });

        const subtitles = (metaJson.subtitles && metaJson.subtitles.data &&
            (metaJson.subtitles.data["en-auto"] || metaJson.subtitles.data.en) &&
            ((metaJson.subtitles.data["en-auto"] || metaJson.subtitles.data.en).urls || [])[0]) || "";

        return JSON.stringify({
            streams: [{
                title: "Dailymotion HLS",
                streamUrl: hlsLink,
                headers: { "Referer": "https://www.dailymotion.com/", "Origin": "https://www.dailymotion.com" }
            }],
            subtitles: subtitles
        });
    } catch (err) {
        console.log("Error in extractStreamUrl: " + err);
        return JSON.stringify({ streams: [], subtitles: "" });
    }
}
