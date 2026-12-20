//Thanks ibro for the TMDB search!

async function searchResults(keyword) {
    try {
        let transformedResults = [];

        const keywordGroups = {
            trending: ["!trending", "!hot", "!tr", "!!"],
            topRatedMovie: ["!top-rated-movie", "!topmovie", "!tm", "??"],
            topRatedTV: ["!top-rated-tv", "!toptv", "!tt", "::"],
            popularMovie: ["!popular-movie", "!popmovie", "!pm", ";;"],
            popularTV: ["!popular-tv", "!poptv", "!pt", "++"],
        };

        const skipTitleFilter = Object.values(keywordGroups).flat();

        const shouldFilter = !matchesKeyword(keyword, skipTitleFilter);

        const encodedKeyword = encodeURIComponent(keyword);
        let baseUrlTemplate = null;

        if (matchesKeyword(keyword, keywordGroups.trending)) {
            baseUrlTemplate = (page) => `https://api.themoviedb.org/3/trending/all/week?api_key=9801b6b0548ad57581d111ea690c85c8&include_adult=false&page=${page}`;
        } else if (matchesKeyword(keyword, keywordGroups.topRatedMovie)) {
            baseUrlTemplate = (page) => `https://api.themoviedb.org/3/movie/top_rated?api_key=9801b6b0548ad57581d111ea690c85c8&include_adult=false&page=${page}`;
        } else if (matchesKeyword(keyword, keywordGroups.topRatedTV)) {
            baseUrlTemplate = (page) => `https://api.themoviedb.org/3/tv/top_rated?api_key=9801b6b0548ad57581d111ea690c85c8&include_adult=false&page=${page}`;
        } else if (matchesKeyword(keyword, keywordGroups.popularMovie)) {
            baseUrlTemplate = (page) => `https://api.themoviedb.org/3/movie/popular?api_key=9801b6b0548ad57581d111ea690c85c8&include_adult=false&page=${page}`;
        } else if (matchesKeyword(keyword, keywordGroups.popularTV)) {
            baseUrlTemplate = (page) => `https://api.themoviedb.org/3/tv/popular?api_key=9801b6b0548ad57581d111ea690c85c8&include_adult=false&page=${page}`;
        } else {
            baseUrlTemplate = (page) => `https://api.themoviedb.org/3/search/multi?api_key=9801b6b0548ad57581d111ea690c85c8&query=${encodedKeyword}&include_adult=false&page=${page}`;
        }

        let dataResults = [];

        if (baseUrlTemplate) {
            const pagePromises = Array.from({ length: 5 }, (_, i) =>
                soraFetch(baseUrlTemplate(i + 1)).then(r => r.json())
            );
            const pages = await Promise.all(pagePromises);
            dataResults = pages.flatMap(p => p.results || []);
        }

        if (dataResults.length > 0) {
            transformedResults = transformedResults.concat(
                dataResults
                    .map(result => {
                        if (result.media_type === "movie" || result.title) {
                            return {
                                title: result.title || result.name || result.original_title || result.original_name || "Untitled",
                                image: result.poster_path ? `https://image.tmdb.org/t/p/w500${result.poster_path}` : "",
                                href: `movie/${result.id}`,
                            };
                        } else if (result.media_type === "tv" || result.name) {
                            return {
                                title: result.name || result.title || result.original_name || result.original_title || "Untitled",
                                image: result.poster_path ? `https://image.tmdb.org/t/p/w500${result.poster_path}` : "",
                                href: `tv/${result.id}/1/1`,
                            };
                        }
                    })
                    .filter(Boolean)
                    .filter(result => result.title !== "Overflow")
                    .filter(result => result.title !== "My Marriage Partner Is My Student, a Cocky Troublemaker")
                    .filter(r => !shouldFilter || r.title.toLowerCase().includes(keyword.toLowerCase()))
            );
        }

        console.log("Transformed Results: " + JSON.stringify(transformedResults));
        return JSON.stringify(transformedResults);
    } catch (error) {
        console.log("Fetch error in searchResults: " + error);
        return JSON.stringify([{ title: "Error", image: "", href: "" }]);
    }
}

function matchesKeyword(keyword, commands) {
    const lower = keyword.toLowerCase();
    return commands.some(cmd => lower.startsWith(cmd.toLowerCase()));
}

async function extractDetails(url) {
    try {
        if (url.includes('movie')) {
            const match = url.match(/movie\/([^\/]+)/);
            if (!match) throw new Error("Invalid URL format");

            const movieId = match[1];
            const responseText = await soraFetch(`https://api.themoviedb.org/3/movie/${movieId}?api_key=ad301b7cc82ffe19273e55e4d4206885`);
            const data = await responseText.json();

            const transformedResults = [{
                description: data.overview || 'No description available',
                aliases: `Duration: ${data.runtime ? data.runtime + " minutes" : 'Unknown'}`,
                airdate: `Released: ${data.release_date ? data.release_date : 'Unknown'}`
            }];

            return JSON.stringify(transformedResults);
        } else if (url.includes('tv')) {
            const match = url.match(/tv\/([^\/]+)/);
            if (!match) throw new Error("Invalid URL format");

            const showId = match[1];
            const responseText = await soraFetch(`https://api.themoviedb.org/3/tv/${showId}?api_key=ad301b7cc82ffe19273e55e4d4206885`);
            const data = await responseText.json();

            const transformedResults = [{
                description: data.overview || 'No description available',
                aliases: `Duration: ${data.episode_run_time && data.episode_run_time.length ? data.episode_run_time.join(', ') + " minutes" : 'Unknown'}`,
                airdate: `Aired: ${data.first_air_date ? data.first_air_date : 'Unknown'}`
            }];

            console.log(JSON.stringify(transformedResults));
            return JSON.stringify(transformedResults);
        } else {
            throw new Error("Invalid URL format");
        }
    } catch (error) {
        console.log('Details error: ' + error);
        return JSON.stringify([{
            description: 'Error loading description',
            aliases: 'Duration: Unknown',
            airdate: 'Aired/Released: Unknown'
        }]);
    }
}

async function extractEpisodes(url) {
    try {
        if (url.includes('movie')) {
            const match = url.match(/movie\/([^\/]+)/);

            if (!match) throw new Error("Invalid URL format");

            const movieId = match[1];

            const movie = [
                { href: `/movie/${movieId}`, number: 1, title: "Full Movie" }
            ];

            console.log(movie);
            return JSON.stringify(movie);
        } else if (url.includes('tv')) {
            const match = url.match(/tv\/([^\/]+)\/([^\/]+)\/([^\/]+)/);

            if (!match) throw new Error("Invalid URL format");

            const showId = match[1];

            const showResponseText = await soraFetch(`https://api.themoviedb.org/3/tv/${showId}?api_key=ad301b7cc82ffe19273e55e4d4206885`);
            const showData = await showResponseText.json();

                        // Parallel season fetches: big shows (One Piece: ~20 seasons) took
            // 40s+ when sequential and bust the 25s step timeout. A 404 season
            // used to abort the whole thing; guard it so one bad season can't
            // kill the list.
            let allEpisodes = [];
            const seasonPromises = (showData.seasons || [])
                .filter(season => season.season_number !== 0)
                .map(async (season) => {
                    const seasonNumber = season.season_number;
                    try {
                        const seasonResponseText = await soraFetch(`https://api.themoviedb.org/3/tv/${showId}/season/${seasonNumber}?api_key=ad301b7cc82ffe19273e55e4d4206885`);
                        const seasonData = await seasonResponseText.json();
                        if (seasonData.episodes && seasonData.episodes.length) {
                            return seasonData.episodes.map(episode => ({
                                href: `/tv/${showId}/${seasonNumber}/${episode.episode_number}`,
                                number: episode.episode_number,
                                title: episode.name || ""
                            }));
                        }
                        return [];
                    } catch (e) {
                        return [];
                    }
                });
            const seasonBatches = await Promise.all(seasonPromises);
            for (const batch of seasonBatches) allEpisodes = allEpisodes.concat(batch);

            console.log(allEpisodes);
            return JSON.stringify(allEpisodes);
        } else {
            throw new Error("Invalid URL format");
        }
    } catch (error) {
        console.log('Fetch error in extractEpisodes: ' + error);
        return JSON.stringify([]);
    }
}

async function extractStreamUrl(ID) {
    const startTime = Date.now();
    const cleanId = String(ID || '').replace(/^\/+/, '');
    const parts = cleanId.split('/');
    let isMovie = parts[0] === 'movie' || cleanId.includes('movie');
    let tmdbID, seasonNumber = "1", episodeNumber = "1";
    let isSeries = false;

    if (parts[0] === 'movie') {
        tmdbID = parts[1];
    } else if (parts[0] === 'tv') {
        tmdbID = parts[1];
        seasonNumber = parts[2] || '1';
        episodeNumber = parts[3] || '1';
        isSeries = true;
    } else if (isMovie) {
        tmdbID = cleanId.replace('movie/', '').split('/')[0];
    } else {
        return JSON.stringify({ streams: [] });
    }

    try {
        const streamResponse = await ilovefeet(tmdbID, isSeries, seasonNumber, episodeNumber, 'm3u8');
        const streams = [];

        if (streamResponse && Array.isArray(streamResponse.streams)) {
            for (const s of streamResponse.streams) {
                streams.push({
                    title: s.title,
                    streamUrl: s.url,
                    headers: {
                        "Referer": "https://vidfast.vc/",
                        "Origin": "https://vidfast.vc"
                    }
                });
            }
        }

        if (streams.length === 0) {
            const fallbackUrl = isSeries ? `https://vidlink.pro/tv/${tmdbID}/${seasonNumber}/${episodeNumber}` : `https://vidlink.pro/movie/${tmdbID}`;
            streams.push({
                title: "VidFast Backup",
                streamUrl: fallbackUrl,
                headers: { "Referer": "https://vidlink.pro/" }
            });
        }

        const final = {
            streams,
            subtitles: streamResponse ? streamResponse.subtitles || "" : ""
        };

        const endTime = Date.now();
        const elapsed = ((endTime - startTime) / 1000).toFixed(2);
        console.log(`Stream fetched in ${elapsed}s`);
        return JSON.stringify(final);
    } catch (e) {
        console.log("Error in extractStreamUrl: " + e.message);
        const fallbackUrl = isSeries ? `https://vidlink.pro/tv/${tmdbID}/${seasonNumber}/${episodeNumber}` : `https://vidlink.pro/movie/${tmdbID}`;
        return JSON.stringify({
            streams: [{ title: "VidFast Backup", streamUrl: fallbackUrl, headers: { Referer: "https://vidlink.pro/" } }],
            subtitles: ""
        });
    }
}

async function soraFetch(url, options = { headers: {}, method: 'GET', body: null }) {
    const headers = options.headers || {};
    if (!headers["User-Agent"]) {
        headers["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
    }
    try {
        return await fetchv2(url, headers, options.method || 'GET', options.body || null);
    } catch (e) {
        try { 
            return await fetch(url, options); 
        } catch (error) { 
            return null; 
        }
    }
}

async function ilovearmpits(m3u8Url) {
    try {
        const headers = {
            "Accept": "*/*",
            "User-Agent": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36",
            "Referer": "https://vidfast.vc/",
            "X-Requested-With": "XMLHttpRequest"
        };

        const response = await fetchv2(m3u8Url, headers);
        const playlistContent = await response.text();

        const has4K = playlistContent.includes('RESOLUTION=3840x2160');

        if (!has4K) {
            console.log(`4K Check for ${m3u8Url}: NO`);
            return { available: false, url: null };
        }

        const lines = playlistContent.split('\n');
        let fourKPath = null;
        let fourKCount = 0;

        for (let i = 0; i < lines.length; i++) {
            if (lines[i].includes('RESOLUTION=3840x2160')) {
                fourKCount++;
                if (fourKCount === 2 && i + 1 < lines.length) {
                    fourKPath = lines[i + 1].trim();
                    break;
                }
            }
        }

        if (!fourKPath && fourKCount === 1) {
            for (let i = 0; i < lines.length; i++) {
                if (lines[i].includes('RESOLUTION=3840x2160')) {
                    if (i + 1 < lines.length) {
                        fourKPath = lines[i + 1].trim();
                        break;
                    }
                }
            }
        }

        if (!fourKPath) {
            console.log('4K resolution found but could not extract path');
            return { available: false, url: null };
        }

        let baseUrl = '';
        if (m3u8Url.startsWith('https://')) {
            const afterProtocol = m3u8Url.substring(8);
            const hostEnd = afterProtocol.indexOf('/');
            const host = hostEnd !== -1 ? afterProtocol.substring(0, hostEnd) : afterProtocol;
            baseUrl = 'https://' + host;
        } else if (m3u8Url.startsWith('http://')) {
            const afterProtocol = m3u8Url.substring(7);
            const hostEnd = afterProtocol.indexOf('/');
            const host = hostEnd !== -1 ? afterProtocol.substring(0, hostEnd) : afterProtocol;
            baseUrl = 'http://' + host;
        }

        const full4KUrl = fourKPath.startsWith('http') ? fourKPath : `${baseUrl}${fourKPath}`;

        return { available: true, url: full4KUrl };
    } catch (error) {
        console.log('Error checking 4K availability: ' + error);
        return { available: false, url: null };
    }
}

async function ilovefeet(imdbId, isSeries = false, season = null, episode = null, preferredFormat = null) {
    let baseUrl;
    if (isSeries) {
        baseUrl = `https://vidfast.vc/tv/${imdbId}/${season}/${episode}`;
    } else {
        baseUrl = `https://vidfast.vc/movie/${imdbId}`;
    }

    const pageHeaders = {
        "Accept": "*/*",
        "User-Agent": "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Mobile Safari/537.36",
        "Referer": baseUrl
    };
    const headers = Object.assign({ "X-Requested-With": "XMLHttpRequest" }, pageHeaders);

    console.log(`Requesting Base URL: ${baseUrl}`);
    const pageResponse = await fetchv2(baseUrl, pageHeaders);
    const pageText = await pageResponse.text();

    let match = pageText.match(/\\"(?:en|token)\\":\\"([^"]+)\\"/) ||
        pageText.match(/"(?:en|token)":"([^"]+)"/) ||
        pageText.match(/'(?:en|token)':'([^']+)'/) ||
        pageText.match(/["'](?:en|token)["']:\s*["']([^"']+)["']/);

    if (!match) {
        throw new Error('Could not find data in page');
    }
    const rawData = match[1];
    console.log("Raw Data extracted:", rawData);

    // enc-dec.app now requires the two-stage flow (samples/vidfast.py):
    // stage=1 returns {stage1, token}; POST stage1 -> stage=2 -> {servers, stream, token}.
    const stage1Url = `https://enc-dec.app/api/enc-vidfast?text=${encodeURIComponent(rawData)}&stage=1`;
    console.log(`Requesting Decrypt API: ${stage1Url}`);
    const stage1Res = await soraFetch(stage1Url);
    if (!stage1Res) throw new Error('Failed to call enc-vidfast stage 1');
    const stage1Json = await stage1Res.json();
    if (stage1Json.status !== 200 || !stage1Json.result || !stage1Json.result.stage1) {
        throw new Error('Failed to decrypt data via enc-dec.app API');
    }
    const stage1 = stage1Json.result;
    headers["X-CSRF-Token"] = stage1.token;
    const stage1Headers = Object.assign({}, headers);

    const stage1Post = await fetchv2(stage1.stage1, stage1Headers, "POST", null);
    const stage1Text = await stage1Post.text();

    const stage2Url = `https://enc-dec.app/api/enc-vidfast?text=${encodeURIComponent(stage1Text)}&stage=2`;
    const stage2Res = await soraFetch(stage2Url);
    if (!stage2Res) throw new Error('Failed to call enc-vidfast stage 2');
    const stage2Json = await stage2Res.json();
    const stage2 = stage2Json.result;
    if (stage2Json.status !== 200 || !stage2 || !stage2.servers) {
        throw new Error('Failed to decrypt servers token via enc-dec.app API');
    }

    const apiServers = stage2.servers;
    const streamBase = stage2.stream;
    const csrfToken = stage2.token;

    if (csrfToken) {
        headers["X-CSRF-Token"] = csrfToken;
    }

    console.log(`Requesting Servers URL: ${apiServers}`);
    const serversPost = await fetchv2(apiServers, headers, "POST", null);
    const serversEncrypted = await serversPost.text();

    const decServersResponse = await soraFetch('https://enc-dec.app/api/dec-vidfast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: serversEncrypted })
    });
    if (!decServersResponse) throw new Error('Failed to decrypt servers data via enc-dec.app API');
    const decServersData = await decServersResponse.json();

    if (decServersData.status !== 200 || !decServersData.result) {
        throw new Error('Failed to decrypt servers data via enc-dec.app API');
    }
    const serverList = decServersData.result;

    if (!serverList || serverList.length === 0) {
        throw new Error('No servers available');
    }

    const testServer = async (serverObj, index) => {
        const server = serverObj.data;
        const apiStream = streamBase + '/' + server;

        try {
            console.log(`Requesting Stream URL for server ${index}: ${apiStream}`);
            const streamResponse = await soraFetch(apiStream, { method: 'POST', headers: headers });
            if (!streamResponse) return null;

            const streamEncrypted = await streamResponse.text();
            if (!streamEncrypted || streamEncrypted.includes("Attention Required") || streamEncrypted.includes("Cloudflare")) {
                return null;
            }

            const decStreamResponse = await soraFetch('https://enc-dec.app/api/dec-vidfast', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: streamEncrypted })
            });
            if (!decStreamResponse) return null;
            const decStreamData = await decStreamResponse.json();

            if (decStreamData.status !== 200 || !decStreamData.result) {
                return null;
            }

            let data = decStreamData.result;
            if (!data.url) {
                return null;
            }

            const format = data.url.includes('.m3u8') ? 'm3u8' : data.url.includes('.mpd') ? 'mpd' : 'unknown';

            let englishSubtitles = null;
            if (data.tracks && Array.isArray(data.tracks)) {
                const englishTrack = data.tracks.find(track =>
                    track.label && track.label.toLowerCase().includes('english') && track.file
                );
                if (englishTrack) {
                    englishSubtitles = englishTrack.file;
                }
            }

            return {
                name: serverObj.name || `Server ${index}`,
                url: data.url,
                format,
                subtitles: englishSubtitles
            };
        } catch (error) {
            console.log(`Server ${index} failed: ${error.message}`);
            return null;
        }
    };

    const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), ms));

    // In-app there are no timers, so race the server directly (the app's own
    // overall timeout bounds it); in Node/browser keep the per-server cutoff.
    const raceServer = (serverObj, index) => {
        if (typeof setTimeout !== 'function') return testServer(serverObj, index);
        return Promise.race([testServer(serverObj, index), timeout(4000)]);
    };

    const serverPromises = serverList.map(async (serverObj, index) => {
        try {
            return await raceServer(serverObj, index);
        } catch (e) {
            console.log(`Server ${index} timed out or failed`);
            return null;
        }
    });

    const results = await Promise.all(serverPromises);
    const workingStreams = results.filter(r => r !== null);

    const workingStreamsMapped = [];
    let englishSubs = null;

    for (const item of workingStreams) {
        let streamUrl = item.url;
        if (item.name === 'vFast') {
            const fourKResult = await ilovearmpits(streamUrl);
            if (fourKResult.available && fourKResult.url) {
                streamUrl = fourKResult.url;
            }
        }

        workingStreamsMapped.push({
            title: item.name,
            url: streamUrl
        });

        if (item.subtitles && !englishSubs) {
            englishSubs = item.subtitles;
        }
    }

    return {
        streams: workingStreamsMapped,
        subtitles: englishSubs
    };
}

