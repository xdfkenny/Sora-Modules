// AnimeDefenders v1.0.8 — anibd.app now redirects to mmani.com.
// Public JSON endpoints live behind an X-KF-Req token embedded in the home page.
const MMANI_BASE = 'https://mmani.com';
const MMANI_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
let mmaniToken = '';

function mmaniClean(value) {
    return String(value == null ? '' : value)
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#0?39;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
}

async function mmaniFetch(url, extraHeaders) {
    try {
        const headers = Object.assign({
            'User-Agent': MMANI_UA,
            'Accept': 'application/json, text/plain, */*',
            'Referer': MMANI_BASE + '/',
            'X-Requested-With': 'XMLHttpRequest'
        }, extraHeaders || {});
        for (const key in headers) {
            if (headers[key] === '' || headers[key] == null) delete headers[key];
        }
        if (mmaniToken) headers['X-KF-Req'] = mmaniToken;
        const res = await fetchv2(url, headers, 'GET', null);
        if (!res) return null;
        return await res.text();
    } catch (e) {
        return null;
    }
}

async function mmaniEnsureToken() {
    if (mmaniToken) return mmaniToken;
    const html = await mmaniFetch(MMANI_BASE + '/', {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'X-Requested-With': ''
    });
    if (html) {
        const match = html.match(/\)\(window\.fetch,\s*["']([^"']+)["']\)/);
        if (match) mmaniToken = match[1];
    }
    return mmaniToken;
}

async function mmaniJson(pathAndQuery) {
    await mmaniEnsureToken();
    for (let attempt = 0; attempt < 2; attempt++) {
        const text = await mmaniFetch(MMANI_BASE + pathAndQuery);
        if (text != null) {
            try {
                const parsed = JSON.parse(text);
                // The token can rotate; a Forbidden JSON body means re-read it.
                if (!(parsed && parsed.status === false && /forbidden/i.test(String(parsed.msg || '')))) {
                    return parsed;
                }
            } catch (e) {}
        }
        if (attempt === 0) {
            mmaniToken = '';
            await mmaniEnsureToken();
        }
    }
    return null;
}

function mmaniPostId(url) {
    const match = String(url || '').match(/\/(?:up|watch)\/(\d+)/) || String(url || '').match(/[?&]postid=(\d+)/);
    return match ? match[1] : '';
}

function mmaniResolve(streamUrl, baseUrl) {
    let value = String(streamUrl || '').replace(/\\\//g, '/').replace(/&amp;/g, '&').trim();
    if (!value) return '';
    if (/^\/\//.test(value)) return 'https:' + value;
    if (!/^https?:/i.test(value)) {
        const origin = (String(baseUrl || '').match(/^(https?:\/\/[^\/]+)/) || [])[1] || MMANI_BASE;
        value = origin + (value.charAt(0) === '/' ? '' : '/') + value;
    }
    return value;
}

function mmaniFindStream(body, baseUrl) {
    const text = String(body || '');
    if (!text) return '';

    // The player pages embed: window.PLAYER_CONFIG = {"videoUrl":"/hls/...","tracks":[...]}
    const configMatch = text.match(/PLAYER_CONFIG\s*=\s*(\{[\s\S]*?\})\s*;/);
    if (configMatch) {
        try {
            const config = JSON.parse(configMatch[1]);
            if (config && typeof config.videoUrl === 'string' && config.videoUrl) {
                return mmaniResolve(config.videoUrl, baseUrl);
            }
        } catch (e) {}
    }

    // Many player endpoints answer with JSON; walk it for the first playable URL.
    try {
        const data = JSON.parse(text);
        const queue = [data];
        const keys = ['securedLink', 'videoSource', 'videoUrl', 'file', 'url', 'source', 'src', 'link'];
        while (queue.length) {
            const node = queue.shift();
            if (!node || typeof node !== 'object') continue;
            for (const key of keys) {
                if (typeof node[key] === 'string' && /\.(m3u8|mp4)(\?|#|$)/i.test(node[key])) {
                    return mmaniResolve(node[key], baseUrl);
                }
            }
            for (const key in node) {
                if (node[key] && typeof node[key] === 'object') queue.push(node[key]);
            }
        }
    } catch (e) {}

    const direct = text.match(/https?:\/\/[^"'\s\\<>]+\.(?:m3u8|mp4)[^"'\s\\<>]*/i);
    if (direct) return direct[0].replace(/\\\//g, '/');

    const labelled = text.match(/(?:videoUrl|file|source|src|securedLink|videoSource)\s*[:=]\s*["']([^"']+)["']/i);
    if (labelled && /\.(m3u8|mp4)(\?|#|$)/i.test(labelled[1])) {
        return mmaniResolve(labelled[1], baseUrl);
    }

    return '';
}

function mmaniFindSubtitle(body, baseUrl) {
    const text = String(body || '');
    if (!text) return '';
    const configMatch = text.match(/PLAYER_CONFIG\s*=\s*(\{[\s\S]*?\})\s*;/);
    if (configMatch) {
        try {
            const config = JSON.parse(configMatch[1]);
            const tracks = config && Array.isArray(config.tracks) ? config.tracks : [];
            for (const track of tracks) {
                if (track && typeof track.file === 'string' && track.file) {
                    return mmaniResolve(track.file, baseUrl);
                }
            }
        } catch (e) {}
    }
    const direct = text.match(/https?:\/\/[^"'\s\\<>]+\.vtt[^"'\s\\<>]*/i);
    return direct ? direct[0].replace(/\\\//g, '/') : '';
}

async function extractAnilistId(postid) {
    const single = await mmaniJson('/ajax.php?single&postid=' + encodeURIComponent(postid));
    return single && single.data && single.data.anilist ? String(single.data.anilist) : '';
}

async function searchResults(keyword) {
    try {
        const data = await mmaniJson('/ajax.php?search&keyword=' + encodeURIComponent(keyword));
        if (!data || !Array.isArray(data.data)) return JSON.stringify([]);

        const results = [];
        for (const item of data.data) {
            if (!item || !item.postid || !item.postname) continue;
            results.push({
                title: mmaniClean(item.postname),
                image: item.ani_cover_large || item.ani_cover_medium || '',
                href: MMANI_BASE + '/up/' + item.postid + '/'
            });
        }
        return JSON.stringify(results);
    } catch (err) {
        return JSON.stringify([]);
    }
}

async function extractDetails(url) {
    const fallback = [{ description: 'N/A', aliases: 'N/A', airdate: 'N/A' }];
    try {
        const postid = mmaniPostId(url);
        if (!postid) return JSON.stringify(fallback);

        const data = await mmaniJson('/ajax.php?single&postid=' + encodeURIComponent(postid));
        const series = data && data.data;
        if (!series) return JSON.stringify(fallback);

        const aliases = [series.anisynonyms, series.romaji, series.english, series.native]
            .filter(function (v) { return v && String(v).trim(); })
            .join(', ');

        return JSON.stringify([{
            description: mmaniClean(series.postcontent) || 'N/A',
            aliases: aliases || 'N/A',
            airdate: (series.ani_start_date || (series.postyear ? String(series.postyear) : '')) || 'N/A'
        }]);
    } catch (err) {
        return JSON.stringify(fallback);
    }
}

async function extractEpisodes(url) {
    try {
        const postid = mmaniPostId(url);
        if (!postid) return JSON.stringify([]);

        const anilist = await extractAnilistId(postid);
        if (!anilist) return JSON.stringify([]);

        const servers = await mmaniJson('/ajax.php?episodes&epid=' + encodeURIComponent(anilist));
        if (!Array.isArray(servers)) return JSON.stringify([]);

        const byNumber = {};
        for (const server of servers) {
            if (!server || !Array.isArray(server.server_data)) continue;
            for (const ep of server.server_data) {
                if (!ep || !ep.link) continue;
                const number = parseInt(ep.name, 10);
                if (!isFinite(number)) continue;
                // One row per episode number; the player returns every server
                // source for the chosen link, so extra rows would just duplicate.
                if (byNumber[number]) continue;
                byNumber[number] = {
                    href: MMANI_BASE + '/up/' + postid + '/watch/?server=' + encodeURIComponent(server.id) +
                        '&slug=' + encodeURIComponent(ep.slug || ep.name || '') +
                        '&data=' + encodeURIComponent(ep.link),
                    number: number,
                    title: String(ep.name || '')
                };
            }
        }

        const numbers = Object.keys(byNumber).map(Number).sort(function (a, b) { return a - b; });
        const episodes = numbers.map(function (n) { return byNumber[n]; });
        return JSON.stringify(episodes);
    } catch (err) {
        return JSON.stringify([]);
    }
}

async function extractStreamUrl(url) {
    try {
        let dataLink = '';
        const dataMatch = String(url || '').match(/[?&]data=([^&]+)/);
        if (dataMatch) dataLink = decodeURIComponent(dataMatch[1]);

        // Fall back to the site's own server/slug params when no stored link.
        if (!dataLink) {
            const postid = mmaniPostId(url);
            const slugMatch = String(url || '').match(/[?&]slug=([^&]+)/);
            const slug = slugMatch ? decodeURIComponent(slugMatch[1]) : '';
            if (postid && slug) {
                const anilist = await extractAnilistId(postid);
                if (anilist) {
                    const servers = await mmaniJson('/ajax.php?episodes&epid=' + encodeURIComponent(anilist));
                    if (Array.isArray(servers)) {
                        for (const server of servers) {
                            const found = (server.server_data || []).find(function (ep) {
                                return ep && String(ep.slug) === slug;
                            });
                            if (found && found.link) {
                                dataLink = found.link;
                                break;
                            }
                        }
                    }
                }
            }
        }

        if (!dataLink) return JSON.stringify({ streams: [], subtitles: '' });

        const links = await mmaniJson('/ajax.php?eplink&data=' + encodeURIComponent(dataLink));
        if (!Array.isArray(links)) return JSON.stringify({ streams: [], subtitles: '' });

        const streams = [];
        const seen = {};
        let subtitle = '';
        for (const source of links) {
            if (!source || !source.link || seen[source.link]) continue;
            seen[source.link] = true;

            const body = await mmaniFetch(source.link, { 'Referer': MMANI_BASE + '/' });
            if (!body) continue;
            const streamUrl = mmaniFindStream(body, source.link);
            if (!subtitle) subtitle = mmaniFindSubtitle(body, source.link);
            if (!streamUrl) continue;

            streams.push({
                title: 'MMani ' + (source.server || 'Player'),
                streamUrl: streamUrl,
                headers: { 'Referer': MMANI_BASE + '/' }
            });
        }

        return JSON.stringify({ streams: streams, subtitles: subtitle });
    } catch (err) {
        return JSON.stringify({ streams: [], subtitles: '' });
    }
}
