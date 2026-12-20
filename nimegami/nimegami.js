// Nimegami module — site was rebuilt as a Next.js app (release 20261108),
// old WordPress markup (?s= search, <h4>Episode, download_div) is gone.
// Rewritten 2026-11:
//   search:   GET /anime/?q=<kw>  — results are server-rendered in the
//             Next.js flight payload (escaped JSON inside the HTML)
//   details:  GET /<slug>/        — <div class="synopsis-block"><p>…</p>
//   episodes: per-episode download blocks id="download_episode_N", links
//             /<slug>/download/<N>/<quality>/<hash>/  (302 -> file host)

const NIMEGAMI_BASE = "https://nimegami.id";
const NIMEGAMI_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

async function nimegamiFetch(url) {
    try {
        return await fetchv2(url, { "User-Agent": NIMEGAMI_UA }, "GET", null);
    } catch (e) {
        try {
            return await fetch(url, { headers: { "User-Agent": NIMEGAMI_UA } });
        } catch (e2) {
            return null;
        }
    }
}

function qualityToNumber(q) {
    const m = String(q).match(/(\d+)/);
    return m ? parseInt(m[1], 10) : 0;
}

async function searchResults(keyword) {
    const results = [];
    try {
        const url = NIMEGAMI_BASE + "/anime/?q=" + encodeURIComponent(keyword);
        const response = await nimegamiFetch(url);
        if (!response) throw new Error("no response");
        const html = await response.text();

        // Next.js flight payload, escaped JSON inside <script> strings:
        // \"href\":\"/slug/\",\"prefetch\":false,\"className\":\"poster-link\",\"aria-label\":\"Lihat TITLE\"
        const cardRegex = /\\"href\\":\\"(\/[^"\\]+)\\",\\"prefetch\\":false,\\"className\\":\\"poster-link\\",\\"aria-label\\":\\"Lihat ([^"\\]+)\\"/g;
        const srcRegex = /\\"src\\":\\"([^"\\]+)\\"/;

        let match;
        while ((match = cardRegex.exec(html)) !== null) {
            let image = "";
            const rest = html.substring(match.index + match[0].length, match.index + match[0].length + 600);
            const srcMatch = rest.match(srcRegex);
            if (srcMatch) {
                image = srcMatch[1];
                if (image && !image.startsWith("http")) image = NIMEGAMI_BASE + image;
            }
            results.push({
                title: match[2].trim(),
                image: image,
                href: NIMEGAMI_BASE + match[1]
            });
        }

        // Put an exact/prefix title match first (e.g. "one piece" used to
        // return a spin-off "Koisuru ONE PIECE" whose episode page has no
        // downloads). Keep the site order otherwise.
        const q = String(keyword || "").trim().toLowerCase();
        results.sort(function(a, b) {
            function rank(t) {
                const s = String(t || "").trim().toLowerCase();
                if (s === q) return 0;
                if (s.indexOf(q) === 0) return 1;
                if (s.indexOf(q) !== -1) return 2;
                return 3;
            }
            const ra = rank(a.title), rb = rank(b.title);
            if (ra !== rb) return ra - rb;
            return 0;
        });

        return JSON.stringify(results);
    } catch (err) {
        return JSON.stringify([]);
    }
}

async function extractDetails(url) {
    try {
        const response = await nimegamiFetch(url);
        if (!response) throw new Error("no response");
        const html = await response.text();

        let description = "N/A";
        const synopsisMatch = html.match(/<div class="synopsis-block">[\s\S]*?<p>([\s\S]*?)<\/p>/i);
        if (synopsisMatch) {
            description = synopsisMatch[1]
                .replace(/<[^>]+>/g, ' ')
                .replace(/&nbsp;/g, ' ')
                .replace(/&amp;/g, '&')
                .replace(/\s+/g, ' ')
                .trim();
        }

        let airdate = "N/A";
        const yearMatch = html.match(/\\"year\\":\\"?(\d{4})/);
        if (yearMatch) airdate = yearMatch[1];

        return JSON.stringify([{
            description: description,
            aliases: "N/A",
            airdate: airdate
        }]);
    } catch (err) {
        return JSON.stringify([{
            description: "Error",
            aliases: "Error",
            airdate: "Error"
        }]);
    }
}

async function extractEpisodes(url) {
    const results = [];
    try {
        const response = await nimegamiFetch(url);
        if (!response) throw new Error("no response");
        const html = await response.text();

        // Per-episode download links: /<slug>/download/<ep>/<quality>/<hash>/
        // (batch links use /download/batch/ and are excluded by the \d+ group)
        const linkRegex = /href="\/[^"]+\/download\/(\d+)\/(\d+p)\/[0-9a-f]+\/"/g;
        const best = {};
        let match;
        while ((match = linkRegex.exec(html)) !== null) {
            const epNum = parseInt(match[1], 10);
            const quality = qualityToNumber(match[2]);
            if (!best[epNum] || quality > best[epNum].quality) {
                best[epNum] = {
                    number: epNum,
                    href: NIMEGAMI_BASE + match[0].slice('href="'.length, -1),
                    quality: quality
                };
            }
        }

        const numbers = Object.keys(best).map(Number).sort((a, b) => a - b);
        for (const n of numbers) {
            results.push({ number: n, href: best[n].href });
        }

        return JSON.stringify(results);
    } catch (err) {
        return JSON.stringify([]);
    }
}

async function extractStreamUrl(url) {
    try {
        // url is a nimegami download interstitial that 302s to a file-host
        // HTML page (berkasdrive). Returning that interstitial gave the
        // player an HTML document. The page it lands on exposes a
        // /public/download/<id>?name=... link that 302s straight to a
        // video/mp4, so resolve one hop further and hand the player that URL.
        const response = await nimegamiFetch(url);
        const status = response && response.status ? response.status : 0;

        let playableUrl = url;
        if (response && status >= 200 && status < 400) {
            let html = "";
            try { html = await response.text(); } catch (e) { html = ""; }
            // The file-host page prints the link absolute; fall back to a
            // relative match + the response's own origin if it is ever relative.
            const absolute = html.match(/https?:\/\/[^"'\s<>]*\/public\/download\/[^"'\s<>]+/);
            if (absolute) {
                playableUrl = absolute[0].replace(/&amp;/g, "&");
            } else {
                const rel = html.match(/\/public\/download\/[^"'\s<>]+/);
                if (rel) {
                    const base = (response.url || "").match(/^https?:\/\/[^/]+/);
                    playableUrl = (base ? base[0] : "https://vsys-srv.berkasdrive.com") + rel[0].replace(/&amp;/g, "&");
                }
            }
        }

        const streams = [];
        if (status >= 200 && status < 400) {
            streams.push({
                title: "Nimegami Download",
                streamUrl: playableUrl,
                headers: {}
            });
        }

        return JSON.stringify({
            streams: streams,
            subtitle: ""
        });
    } catch (err) {
        return JSON.stringify({
            streams: [],
            subtitle: ""
        });
    }
}
