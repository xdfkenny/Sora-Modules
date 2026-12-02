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

        // --- TMDB Section ---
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

function getQualityWeight(title) {
    if (title.includes("2160p") || title.includes("4K")) return 2160;
    if (title.includes("1080p")) return 1080;
    if (title.includes("720p")) return 720;
    if (title.includes("480p")) return 480;
    if (title.includes("360p")) return 360;
    if (title.includes("Auto")) return 1;
    return 0;
}

async function extractStreamUrl(ID) {
    try {
        let isMovie = ID.includes('movie');
        let tmdbID = "";
        let seasonNumber = "1";
        let episodeNumber = "1";
        let mediaType = "";

        if (isMovie) {
            const m = ID.match(/movie\/(\d+)/);
            if (!m) return JSON.stringify({ streams: [], subtitles: "" });
            tmdbID = m[1];
            mediaType = "movie";
        } else if (ID.includes('tv')) {
            const parts = ID.split('/').filter(Boolean);
            const idx = parts.indexOf('tv');
            tmdbID = parts[idx + 1];
            seasonNumber = parts[idx + 2] || "1";
            episodeNumber = parts[idx + 3] || "1";
            mediaType = "tv";
        } else {
            return JSON.stringify({ streams: [], subtitles: "" });
        }

        if (!tmdbID) return JSON.stringify({ streams: [], subtitles: "" });

        // 2026-12: player.videasy.net -> player.videasy.to is dead (the .to zone
        // refuses AXFR/queries upstream). videasy.xyz is the current site and its
        // /embed pages now iframe vidspark.to, whose keyless API serves the
        // original multi-language library. Endpoint + x-player-key are the ones
        // the vidspark bundle itself calls.
        const VSPARK = 'https://vidspark.to';
        const VSPARK_KEY = '3a67e8866ae1d2bb9e81fe7f73315a56eb3bdf5e3e755c7554c8be6910aa6b13';
        const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36';
        const baseHeaders = {
            "Accept": "application/json",
            "Referer": VSPARK + "/",
            "Origin": VSPARK,
            "User-Agent": UA
        };

        const apiPath = mediaType === 'movie'
            ? `/api/vidora/v1/movie/${tmdbID}`
            : `/api/vidora/v1/tv/${tmdbID}/${seasonNumber}/${episodeNumber}`;

        const res = await soraFetch(VSPARK + apiPath, { headers: Object.assign({}, baseHeaders, { "x-player-key": VSPARK_KEY }) });
        if (!res) throw new Error("Failed to reach VidSpark API");

        let data = null;
        try { data = await res.json(); } catch (e) { data = null; }
        if (!data || data.result !== true || !Array.isArray(data.sources) || data.sources.length === 0) {
            console.log("VidSpark: no source for " + apiPath + (data && data.message ? " (" + data.message + ")" : ""));
            return JSON.stringify({ streams: [], subtitles: "" });
        }

        const playbackHeaders = {
            "Referer": VSPARK + "/",
            "Origin": VSPARK,
            "User-Agent": UA
        };

        // The API's master.m3u8 302s to a signed /cdn/... path that rejects every
        // Referer except vidspark.to (verified: 200 with it, 403 without).
        const streamObjects = [];
        for (let i = 0; i < data.sources.length && streamObjects.length < 5; i++) {
            const src = data.sources[i];
            if (!src || !src.url) continue;
            const quality = await probeQuality(src.url, playbackHeaders);
            streamObjects.push({
                title: "[VidSpark] " + (src.source || "Auto") + (quality ? " " + quality : ""),
                streamUrl: src.url,
                headers: playbackHeaders
            });
        }

        let subtitleUrl = "";
        try {
            const subRes = await soraFetch(VSPARK + `/api/vidora/v1/subtitles/${apiPath.replace('/api/vidora/v1/', '').replace(/^\//, '')}`, {
                headers: Object.assign({}, baseHeaders, { "x-player-key": VSPARK_KEY })
            });
            if (subRes) {
                const subData = await subRes.json();
                const tracks = (subData && subData.tracks) || [];
                const english = tracks.filter(t => String(t.language || "").toLowerCase() === "en")[0]
                    || tracks.filter(t => String(t.label || "").toLowerCase().indexOf("english") !== -1)[0]
                    || tracks[0];
                if (english && english.src) {
                    subtitleUrl = VSPARK + "/api/vidora/" + String(english.src).replace(/^\/+/, '');
                }
            }
        } catch (e) {
            console.log("VidSpark subtitles failed: " + e.message);
        }

        return JSON.stringify({
            streams: streamObjects,
            subtitles: subtitleUrl
        });
    } catch (error) {
        console.log('Fetch error in extractStreamUrl: ' + error);
        return JSON.stringify({ streams: [], subtitles: "" });
    }
}

// Reads the master playlist once to label the stream with its top resolution.
// Returns "" if the playlist cannot be read (the stream is still returned).
async function probeQuality(url, headers) {
    try {
        const r = await soraFetch(url, { headers: headers });
        if (!r) return "";
        const text = await r.text();
        const heights = [];
        const widths = [];
        const re = /RESOLUTION=(\d+)x(\d+)/gi;
        let m;
        while ((m = re.exec(text)) !== null) {
            widths.push(parseInt(m[1], 10));
            heights.push(parseInt(m[2], 10));
        }
        if (!heights.length) return "";
        // Widescreen film masters report 1920x800; the width is the class.
        const topW = Math.max.apply(null, widths);
        const topH = Math.max.apply(null, heights);
        const cls = topW >= 1800 ? topW : topH;
        if (cls >= 2000) return "2160p";
        if (cls >= 1700) return "1080p";
        if (cls >= 1100) return "720p";
        if (cls >= 700) return "480p";
        return topH + "p";
    } catch (e) {
        return "";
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
