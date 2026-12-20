const OT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
    "Origin": "https://onetouchtv.xyz",
    "Referer": "https://onetouchtv.xyz/"
};
const OT_API_HEADERS = Object.assign({ "Content-Type": "application/json" }, OT_HEADERS);

async function otFetch(url) {
    return await fetchv2(url, OT_HEADERS);
}

async function otDecrypt(encrypted) {
    const postData = JSON.stringify({ text: encrypted });
    const decryptedResponse = await fetchv2("https://enc-dec.app/api/dec-onetouchtv", OT_API_HEADERS, "POST", postData);
    const decryptedText = await decryptedResponse.text();
    return JSON.parse(decryptedText);
}

async function searchResults(keyword) {
    const results = [];
    try {
        const response = await otFetch("https://api3.devcorp.me/vod/search?page=1&keyword=" + encodeURIComponent(keyword.toLowerCase()));
        const encrypted = await response.text();
        const decryptedData = await otDecrypt(encrypted);
        console.log(JSON.stringify(decryptedData));
        if (decryptedData.status === 200 && Array.isArray(decryptedData.result)) {
            const sortedItems = decryptedData.result.sort((a, b) => {
                const aUp = a.status === 'upcoming' ? 1 : 0;
                const bUp = b.status === 'upcoming' ? 1 : 0;
                return aUp - bUp;
            });
            for (const item of sortedItems) {
                results.push({
                    title: item.title || "Unknown",
                    image: item.image || "",
                    href: item.id
                });
            }
        }
        return JSON.stringify(results);
    } catch (err) {
        console.error(err);
        return JSON.stringify([]);
    }
}

async function extractDetails(ID) {
    try {
        const response = await otFetch("https://api3.devcorp.me/web/vod/" + ID + "/detail");
        const encrypted = await response.text();
        const decryptedData = await otDecrypt(encrypted);
        const result = decryptedData.result || {};

        return JSON.stringify([{
            description: result.description || "N/A",
            aliases: Array.isArray(result.otherTitles) ? result.otherTitles.join(", ") : "N/A",
            airdate: result.year || "N/A"
        }]);
    } catch (err) {
        return JSON.stringify([{
            description: "Error",
            aliases: "Error",
            airdate: "Error"
        }]);
    }
}

async function extractEpisodes(ID) {
    const results = [];
    try {
        const response = await otFetch("https://api3.devcorp.me/web/vod/" + ID + "/detail");
        const encrypted = await response.text();
        const decryptedData = await otDecrypt(encrypted);
        const episodes = (decryptedData.result && decryptedData.result.episodes) || [];

        for (const ep of episodes) {
            results.push({
                href: ep.id,
                number: parseInt(ep.episode, 10)
            });
        }

        return JSON.stringify(results.reverse());
    } catch (err) {
        return JSON.stringify([]);
    }
}

async function extractStreamUrl(href) {
    try {
        const parts = String(href || "").split("-episode-");
        const id = parts[0];
        const episodeNumber = parts[1];

        const response = await otFetch("https://api3.devcorp.me/web/vod/" + id + "/episode/" + episodeNumber);
        const encrypted = await response.text();
        const decryptedData = await otDecrypt(encrypted);

        const result = decryptedData.result || {};
        const sources = Array.isArray(result.sources) ? result.sources : [];
        const tracks = Array.isArray(result.track) ? result.track : [];

        const stream = sources.find(s => s && s.url && (s.url.includes(".mp4") || s.url.includes(".m3u8")));
        const subtitle = tracks.find(t => t && t.name && t.name.toLowerCase().includes("english"));

        return JSON.stringify({
            streams: stream ? [{
                title: "Default",
                streamUrl: stream.url,
                headers: stream.headers || OT_HEADERS
            }] : [],
            subtitles: subtitle ? subtitle.file : null
        });
    } catch (err) {
        return JSON.stringify({
            streams: [],
            subtitles: null
        });
    }
}
