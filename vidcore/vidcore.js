// VidCore Media Source Module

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
                soraFetch(baseUrlTemplate(i + 1)).then(r => r ? r.json() : { results: [] })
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
                    .filter(r => !shouldFilter || r.title.toLowerCase().includes(keyword.toLowerCase()))
            );
        }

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
    try {
        const cleanId = String(ID || '').replace(/^\/+/, '');
        const idParts = cleanId.split('/');
        let isMovie = idParts[0] === 'movie' || cleanId.includes('movie');
        let tmdbID, seasonNumber = "1", episodeNumber = "1";
        let mediaType = "";

        if (idParts[0] === 'movie') {
            tmdbID = idParts[1];
            mediaType = "movie";
        } else if (idParts[0] === 'tv') {
            tmdbID = idParts[1];
            seasonNumber = idParts[2] || '1';
            episodeNumber = idParts[3] || '1';
            mediaType = "tv";
        } else if (isMovie) {
            tmdbID = cleanId.replace('movie/', '').split('/')[0];
            mediaType = "movie";
        } else {
            return JSON.stringify({ streams: [] });
        }

        const targetPageUrl = mediaType === "movie"
            ? `https://vidcore.io/movie/${tmdbID}/`
            : `https://vidcore.io/tv/${tmdbID}/${seasonNumber}/${episodeNumber}/`;

        const response = await soraFetch(targetPageUrl);
        if (!response) throw new Error("Failed to fetch vidcore page");
        const html = await response.text();

        const match = html.match(/\\"(?:en|token)\\":\\"(.*?)\\"/) || html.match(/"(?:en|token)":"(.*?)"/);
        if (!match) throw new Error("Could not find payload text on vidcore page");
        const text = match[1];

        // enc-dec.app now requires a two-stage flow (see smy778/EncDecEndpoints
        // samples/vidcore.py): stage=1 returns {stage1: url, token}; POST to
        // stage1, feed the response into stage=2 to get {servers, stream, token}.
        const encVidcoreUrl = `https://enc-dec.app/api/enc-vidcore?text=${encodeURIComponent(text)}&stage=1`;
        const encRes = await soraFetch(encVidcoreUrl);
        if (!encRes) throw new Error("Failed to call enc-vidcore API");
        const encJson = await encRes.json();
        const stage1 = encJson.result;
        if (!stage1 || !stage1.stage1) throw new Error("enc-vidcore stage 1 failed");

        const headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
            "Referer": "https://vidcore.io/",
            "X-Requested-With": "XMLHttpRequest",
            "X-CSRF-Token": stage1.token
        };

        const serversRes = await fetchv2(stage1.stage1, headers, "POST", null);
        const serversEncrypted = await serversRes.text();

        const stage2Res = await soraFetch(`https://enc-dec.app/api/enc-vidcore?text=${encodeURIComponent(serversEncrypted)}&stage=2`);
        if (!stage2Res) throw new Error("Failed to call enc-vidcore stage 2");
        const stage2Json = await stage2Res.json();
        const parts = stage2Json.result;
        if (!parts || !parts.servers) throw new Error("enc-vidcore stage 2 failed");

        const { servers, stream, token } = parts;
        headers["X-CSRF-Token"] = token;

        const decRes = await fetchv2("https://enc-dec.app/api/dec-vidcore", { "Content-Type": "application/json" }, "POST", JSON.stringify({
            text: serversEncrypted
        }));
        const decJson = await decRes.json();
        const serversDecrypted = decJson.result || [];

        let streamObjects = [];
        let allSubtitles = [];

        const serverPromises = serversDecrypted.map(async (server) => {
            try {
                const streamUrl = `${stream}/${server.data}`;
                const streamRes = await fetchv2(streamUrl, headers, "POST", null);
                const streamEncrypted = await streamRes.text();

                const decStreamRes = await fetchv2("https://enc-dec.app/api/dec-vidcore", { "Content-Type": "application/json" }, "POST", JSON.stringify({
                    text: streamEncrypted
                }));
                const decStreamJson = await decStreamRes.json();
                const streamDecrypted = decStreamJson.result;

                if (streamDecrypted && streamDecrypted.url) {
                    return {
                        name: server.name,
                        url: streamDecrypted.url,
                        tracks: streamDecrypted.tracks || []
                    };
                }
            } catch (err) {
                console.log(`Error fetching/decrypting stream for VidCore server ${server.name}: ` + err.message);
            }
            return null;
        });

        const results = await Promise.all(serverPromises);

        results.forEach(res => {
            if (!res) return;
            streamObjects.push({
                title: `[VidCore] ${res.name}`,
                streamUrl: res.url,
                headers: {
                    "Referer": "https://vidcore.io/",
                    "Origin": "https://vidcore.io"
                }
            });

            res.tracks.forEach(track => {
                if (track.file && !allSubtitles.some(existing => existing.url === track.file)) {
                    allSubtitles.push({
                        url: track.file,
                        language: track.label || "English"
                    });
                }
            });
        });

        if (streamObjects.length === 0) {
            let fallbackUrl = "https://vidlink.pro/";
            if (ID.includes('movie')) {
                const mId = ID.replace('/movie/', '').replace('/', '');
                fallbackUrl = `https://vidlink.pro/movie/${mId}`;
            } else if (ID.includes('tv')) {
                const parts = ID.split('/');
                fallbackUrl = `https://vidlink.pro/tv/${parts[2]}/${parts[3]}/${parts[4]}`;
            }
            streamObjects.push({
                title: "VidCore Backup",
                streamUrl: fallbackUrl,
                headers: { "Referer": "https://vidlink.pro/" }
            });
        }

        const englishSubtitle = allSubtitles.find(sub => sub.language.toLowerCase() === 'english');
        let subtitleUrl = englishSubtitle ? englishSubtitle.url : "";

        return JSON.stringify({
            streams: streamObjects,
            subtitles: subtitleUrl
        });
    } catch (e) {
        console.log("Error in extractStreamUrl: " + e.message);
        let fallbackUrl = "https://vidlink.pro/";
        if (ID.includes('movie')) {
            const mId = ID.replace('/movie/', '').replace('/', '');
            fallbackUrl = `https://vidlink.pro/movie/${mId}`;
        } else if (ID.includes('tv')) {
            const parts = ID.split('/');
            fallbackUrl = `https://vidlink.pro/tv/${parts[2]}/${parts[3]}/${parts[4]}`;
        }
        return JSON.stringify({ streams: [{ title: "VidCore Backup", streamUrl: fallbackUrl, headers: { Referer: "https://vidlink.pro/" } }], subtitles: "" });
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
