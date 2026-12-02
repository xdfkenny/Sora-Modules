async function searchResults(keyword) {
    const results = [];
    try {
        const headers = {
            "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
            "X-Requested-With": "XMLHttpRequest"
        };
        const postdata = `token=c1deb78cd4&pagina=1&search=${keyword}&limit=3000&type=lista&filters=%7B%22filter_data%22%3A%22filter_letter%3D0%26type_url%3Danimes%26filter_audio%3Dlegendado%26filter_order%3Dname%22%2C%22filter_genre_add%22%3A%5B%5D%2C%22filter_genre_del%22%3A%5B%5D%7D`;

        const response = await fetchv2("https://animesdigital.org/func/listanime", headers, "POST", postdata);
        const data = await response.json();

        const regex = /<a href="([^"]+)"[^>]*>.*?<img src="([^"]+)"[^>]*>.*?<span class="title_anime">(.*?)<\/span>/s;

        for (const item of data.results) {
            const match = regex.exec(item);
            if (match) {
                results.push({
                    href: match[1].trim(),
                    image: match[2].trim(),
                    title: match[3].trim()
                });
            }
        }

        return JSON.stringify(results);
    } catch (err) {
        return JSON.stringify([{
            title: "Error",
            image: "Error",
            href: "Error"
        }]);
    }
}

async function extractDetails(url) {
    try {
        const response = await fetchv2(url);
        const html = await response.text();

        const regex = /<div class="sinopse">(.*?)<\/div>/s;
        const match = regex.exec(html);

        const description = match ? match[1]
            .replace(/&nbsp;/g, " ") 
            .replace(/\s+/g, " ")   
            .trim() : "N/A";

        return JSON.stringify([{
            description: description,
            aliases: "N/A",
            airdate: "N/A"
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
        const response = await fetchv2(url);
        const html = await response.text();

        const regex = /<a href="([^"]+)"[^>]*>[\s\S]*?<div class="title_anime">.*?Epis[oó]dio\s*([0-9]+(?:\.[0-9]+)?)<\/div>/g;

        let match;
        while ((match = regex.exec(html)) !== null) {
            results.push({
                href: match[1].trim(),
                number: Math.round(parseFloat(match[2]))
            });
        }
        
        return JSON.stringify(results.reverse());
    } catch (err) {
        return JSON.stringify([{
            href: "Error",
            number: "Error"
        }]);
    }
}

// 2026-12: player moved from anivideo/videohls.php?d=<m3u8> to a signed
// api.anivideo.net/cdn/v1.<token> iframe. That endpoint returns 403
// (x-ad-hls-block-reason: NOT_IFRAME) unless the request looks like an iframe
// navigation, so we send Sec-Fetch-Dest: iframe + a Referer. The iframe page
// then embeds the real m3u8 in a JW Player `sources: [{ file: "..." }]` block.
// The CDN is Referer-locked: m3u8 + every segment 403 without
// Referer: https://animesdigital.org/, so expose that header to the player.
const AD_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const AD_STREAM_HEADERS = {
    'User-Agent': AD_UA,
    'Referer': 'https://animesdigital.org/'
};

function adUnescapeStream(s) {
    return String(s).replace(/\\\//g, '/').replace(/&amp;/g, '&');
}

async function extractStreamUrl(url) {
    try {
        const pageHeaders = {
            'User-Agent': AD_UA,
            'Referer': url
        };
        const response = await fetchv2(url, pageHeaders);
        const html = await response.text();

        // New player: <iframe src="https://api.anivideo.net/cdn/v1.<token>?i=...">
        const cdnMatch = html.match(/https:\/\/api\.anivideo\.net\/cdn\/v1\.[^"'\s<>]+/i);
        if (cdnMatch) {
            const cdnUrl = adUnescapeStream(cdnMatch[0]);
            const cdnRes = await fetchv2(cdnUrl, {
                'User-Agent': AD_UA,
                'Referer': url,
                'Sec-Fetch-Dest': 'iframe',
                'Sec-Fetch-Site': 'cross-site',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            });
            const cdnHtml = await cdnRes.text();
            const fileMatch = cdnHtml.match(/file\s*:\s*["']([^"']*?\.m3u8[^"']*)["']/i);
            if (fileMatch) {
                const streamUrl = adUnescapeStream(fileMatch[1]);
                return JSON.stringify({ streams: [{ title: "AnimesDigital", streamUrl: streamUrl, headers: AD_STREAM_HEADERS }] });
            }
        }

        // Legacy player: anivideo.net/videohls.php?d=<url-encoded m3u8>
        const dMatch = html.match(/anivideo\.net\/videohls\.php\?d=([^&"'\s]+)/i);
        if (dMatch && dMatch[1]) {
            const streamUrl = decodeURIComponent(adUnescapeStream(dMatch[1]));
            if (streamUrl.indexOf(".m3u8") !== -1) {
                return JSON.stringify({ streams: [{ title: "AnimesDigital", streamUrl: streamUrl, headers: AD_STREAM_HEADERS }] });
            }
        }

        return JSON.stringify({ streams: [] });

    } catch (err) {
        console.error('Error extracting stream URL:', err);
        return JSON.stringify({ streams: [] });
    }
}