async function searchResults(keyword) {
    try {
        const encodedKeyword = encodeURIComponent(keyword);
        const responseText = await soraFetch(`https://uaserial.tv/search?query=${encodedKeyword}`);
        const html = await responseText.text();

        const regex = /<a\s+href="([^"]+)"\s+title="([^"]+)">\s*<div class="img-wrap">[\s\S]*?<img[^>]+src="([^"]+)"/g;

        const results = [];
        let match;

        while ((match = regex.exec(html)) !== null) {
            const href = match[1].trim();
            // genre/selection tiles are not titles
            if (href.indexOf('/selection/') === 0) continue;
            results.push({
                title: match[2].trim(),
                image: `https://uaserial.tv${match[3].trim()}`,
                href: `https://uaserial.tv${href}`
            });
        }

        console.log(results);
        return JSON.stringify(results);
    } catch (error) {
        console.log('Fetch error in searchResults: ' + error);
        return JSON.stringify([]);
    }
}

async function extractDetails(url) {
    try {
        const response = await soraFetch(url);
        const htmlText = await response.text();

        const descriptionMatch = htmlText.match(/<div class="player__description description bordered">[\s\S]*?<div class="text">([\s\S]*?)<\/div>/);
        const description = descriptionMatch ? descriptionMatch[1].replace(/<br\s*\/?>/g, '\n').trim() : 'No description available';

        const airdateMatch = htmlText.match(/<div class="movie-data-item movie-data-item--date flex start">[\s\S]*?<span>(\d{1,2}\s[^\s<]+)<\/span>[\s\S]*?selection\/anime\/year-(\d{4})/);
        const airdate = airdateMatch ? `Дата релізу: ${airdateMatch[1]} ${airdateMatch[2]}` : 'Дата релізу: Unknown';

        const countryMatch = htmlText.match(/<div class="type color-text">Країна:<\/div>\s*<div class="value">\s*<a [^>]+>(.*?)<\/a>/);
        const studioMatch = htmlText.match(/<div class="type color-text">Студія:<\/div>\s*<div class="value">(.*?)<\/div>/);
        const timeMatch = htmlText.match(/<div class="type color-text">Час:<\/div>\s*<div class="value">(.*?)<\/div>/);
        const statusMatch = htmlText.match(/<div class="type color-text">Статус:<\/div>\s*<div class="value">(.*?)<\/div>/);
        const ratingMatch = htmlText.match(/<div class="type color-text">Рейтинг:<\/div>\s*<div class="value">(.*?)<\/div>/);

        const aliases = `
Країна: ${countryMatch ? countryMatch[1] : 'Unknown'}
Студія: ${studioMatch ? studioMatch[1] : 'Unknown'}
Час: ${timeMatch ? timeMatch[1] : 'Unknown'}
Статус: ${statusMatch ? statusMatch[1] : 'Unknown'}
Рейтинг: ${ratingMatch ? ratingMatch[1] : 'Unknown'}
        `.trim();

        const transformedResults = [{
            description,
            aliases,
            airdate
        }];

        console.log(transformedResults);
        return JSON.stringify(transformedResults);
    } catch (error) {
        console.log('Details error: ' + error);
        return JSON.stringify([{
            description: 'Error loading description',
            aliases: 'Unknown',
            airdate: 'Unknown'
        }]);
    }
}

async function extractEpisodes(url) {
    try {
        const response = await soraFetch(url);
        const html = await response.text();

        // Legacy player: <option data-series-number="N" value="embed-url">
        const episodeOptions = [];
        const legacyOptionRegex = /<option\b([^>]*)>([\s\S]*?)<\/option>/g;
        let legacyOption;
        while ((legacyOption = legacyOptionRegex.exec(html)) !== null) {
            const attrs = legacyOption[1];
            const numberMatch = attrs.match(/data-series-number="(\d+)"/);
            const valueMatch = attrs.match(/value="([^"]+)"/);
            if (!numberMatch || !valueMatch) continue;
            episodeOptions.push([null, numberMatch[1], valueMatch[1], legacyOption[2]]);
        }

        if (episodeOptions.length > 0) {
            const episodes = episodeOptions.map(([, number, value, label]) => ({
                href: value.startsWith('http') ? value : (value.startsWith('//') ? 'https:' + value : `https://uaserial.tv${value}`),
                number: parseInt(number, 10),
                title: label.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
            }));

            console.log('Show episodes:', episodes);
            return JSON.stringify(episodes);
        }

        // Current site: server-rendered rows
        // <div data-episode-id="N" ...><div class="div--table__cell name">Title</div>
        const pageUrl = url.split('#')[0].split('?')[0];
        const episodes = [];
        const seen = {};
        const rowRegex = /<div[^>]*data-episode-id="(\d+)"[\s\S]*?<div class="div--table__cell name">([\s\S]*?)<\/div>/g;
        let row;
        while ((row = rowRegex.exec(html)) !== null) {
            const number = parseInt(row[1], 10);
            if (!number || seen[number]) continue;
            seen[number] = true;
            const title = row[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
            episodes.push({
                href: pageUrl + '?e=' + number,
                number: number,
                title: title
            });
        }

        if (episodes.length > 0) {
            episodes.sort((a, b) => a.number - b.number);
            console.log('Show episodes:', episodes.length);
            return JSON.stringify(episodes);
        }

        // A real embed iframe (ignore the empty placeholder iframe)
        const iframeMatch = html.match(/<iframe[^>]+(?:data-src|src)="((?:https?:\/\/|\/)[^"]+)"[^>]*>/i);

        if (iframeMatch) {
            const iframeSrc = iframeMatch[1];
            const movieEpisode = {
                href: iframeSrc.startsWith('http') ? iframeSrc : (iframeSrc.startsWith('//') ? 'https:' + iframeSrc : `https://uaserial.tv${iframeSrc}`),
                number: 1,
                title: "Серія 1"
            };

            console.log('Movie episode:', movieEpisode);
            return JSON.stringify([movieEpisode]);
        }

        // Movie pages have no episode table: expose the page itself as episode 1
        // so the player step can still attempt the embed.
        if (/class="[^"]*player__wrap/i.test(html)) {
            console.log('Movie page, single episode');
            return JSON.stringify([{ href: url, number: 1, title: 'Фільм' }]);
        }

        console.log('No episodes or iframe found');
        return JSON.stringify([]);
    } catch (error) {
        console.log('Fetch error in extractEpisodes: ' + error);
        return JSON.stringify([]);
    }
}

async function extractStreamUrl(url) {
    try {
        let embedUrl = '';
        let episodeNumber = '';

        const legacyMatch = url.match(/uaserial\.(?:me|tv|online)\/embed\/([^\/?#]+)\/season-([^\/?#]+)\/episode-([^\/?#]+)/i);

        if (legacyMatch) {
            embedUrl = url;
            episodeNumber = legacyMatch[3];
        } else {
            // Current pages deep-link an episode with ?e=N. The player is only
            // rendered for allowed regions, so read the embed from the select
            // options or the iframe when the site provides one.
            const pageRes = await soraFetch(url);
            if (!pageRes) return JSON.stringify({ streams: [], subtitles: '' });
            const pageHtml = await pageRes.text();

            const epMatch = url.match(/[?&]e=(\d+)/);
            if (epMatch) episodeNumber = epMatch[1];

            const optionRegex = /<option\b([^>]*)>[\s\S]*?<\/option>/g;
            const options = [];
            let option;
            while ((option = optionRegex.exec(pageHtml)) !== null) {
                const numberMatch = option[1].match(/data-series-number="(\d+)"/);
                const valueMatch = option[1].match(/value="([^"]+)"/);
                if (numberMatch && valueMatch) {
                    options.push({ number: numberMatch[1], value: valueMatch[1] });
                }
            }

            if (options.length > 0) {
                if (episodeNumber) {
                    const match = options.find(o => o.number === episodeNumber);
                    embedUrl = match ? match.value : options[0].value;
                } else {
                    embedUrl = options[0].value;
                }
            }

            if (!embedUrl) {
                const iframeMatch = pageHtml.match(/<iframe[^>]+(?:data-src|src)="((?:https?:\/\/|\/)[^"]+)"[^>]*>/i);
                if (iframeMatch) embedUrl = iframeMatch[1];
            }

            if (!embedUrl) {
                console.log('No embed player on page (geo-restricted or backend unavailable).');
                return JSON.stringify({ streams: [], subtitles: '' });
            }

            if (/^\/\//.test(embedUrl)) embedUrl = 'https:' + embedUrl;
            else if (!/^https?:/i.test(embedUrl)) embedUrl = 'https://uaserial.tv' + (embedUrl.charAt(0) === '/' ? '' : '/') + embedUrl;
        }

        const response = await soraFetch(embedUrl);
        if (!response) return JSON.stringify({ streams: [], subtitles: '' });
        const htmlText = await response.text();

        // Direct player markup: file: "https://....m3u8"
        const directMatch = htmlText.match(/file\s*:\s*"([^"]+)"/) ||
            htmlText.match(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/);
        const directSubtitle = htmlText.match(/subtitle\s*:\s*"([^"]*)"/);

        if (directMatch) {
            const directUrl = directMatch[1] || directMatch[0];
            const result = {
                streams: [{
                    title: 'UAserial',
                    streamUrl: directUrl.replace(/\\\//g, '/'),
                    headers: { "Referer": "https://uaserial.tv/" }
                }],
                subtitles: ''
            };
            if (directSubtitle && directSubtitle[1]) {
                const cleanSub = directSubtitle[1].match(/https?:\/\/[^\s"\]]+/);
                if (cleanSub) result.subtitles = cleanSub[0];
            }
            console.log(result);
            return JSON.stringify(result);
        }

        // Legacy ashdi payload: episodes: [{ title, src: [{ name, link }] }]
        const episodesMatch = htmlText.match(/episodes\s*:\s*(\[[\s\S]*?\])\s*,?\s*\n/);
        if (!episodesMatch) {
            console.log("No episodes block found.");
            return JSON.stringify({ streams: [], subtitles: '' });
        }

        let rawJson = episodesMatch[1]
            .replace(/\\'/g, "'")
            .replace(/,\s*}/g, '}')
            .replace(/,\s*]/g, ']');

        const episodes = JSON.parse(rawJson);
        const resultStreams = [];
        let subtitleUrl = "";

        let targetEpisode = episodes.find(ep => {
            const title = ep.title || "";
            return episodeNumber && (title.includes(`Серія ${episodeNumber}`) || title.includes(`Серия ${episodeNumber}`));
        });

        if (!targetEpisode) {
            targetEpisode = episodes.find(ep => {
                const sources = Array.isArray(ep.src) ? ep.src : ep.src?.ashdi ?? [];
                return sources.some(s => s.link && s.link.includes("ashdi.vip"));
            });

            if (!targetEpisode) {
                console.log(`Episode ${episodeNumber} or ashdi sources not found.`);
                return JSON.stringify({ streams: [], subtitles: '' });
            }
        }

        const srcArray = Array.isArray(targetEpisode.src)
            ? targetEpisode.src
            : targetEpisode.src?.ashdi ?? [];

        for (const source of srcArray) {
            if (!source.link || !source.link.includes("ashdi.vip")) continue;

            const streamRes = await soraFetch(source.link);
            if (!streamRes) continue;
            const streamHtml = await streamRes.text();

            const fileMatch = streamHtml.match(/file\s*:\s*"([^"]+\.m3u8[^"]*)"/);
            const subtitleMatch = streamHtml.match(/subtitle\s*:\s*"([^"]*)"/);

            if (fileMatch) {
                resultStreams.push({
                    title: source.name || targetEpisode.title || "",
                    streamUrl: fileMatch[1],
                    headers: { "Referer": "https://uaserial.tv/" }
                });

                if (!subtitleUrl && subtitleMatch && subtitleMatch[1]) {
                    const fullSubtitle = subtitleMatch[1];
                    const cleanedSubtitle = fullSubtitle.match(/https?:\/\/[^\s"\]]+/)?.[0] || "";
                    subtitleUrl = cleanedSubtitle;
                }
            }
        }

        if (resultStreams.length === 0) {
            console.log("No ashdi.vip links found.");
            return JSON.stringify({ streams: [], subtitles: '' });
        }

        const result = {
            streams: resultStreams,
            subtitles: subtitleUrl
        };

        console.log(result);
        return JSON.stringify(result);
    } catch (error) {
        console.log('Fetch error in extractStreamUrl: ' + error);

        const result = {
            streams: [],
            subtitles: ""
        };

        console.log(result);
        return JSON.stringify(result);
    }
}


// extractStreamUrl('https://uaserial.tv/embed/naruto/season-1/episode-2');
// extractStreamUrl('https://uaserial.tv/embed/naruto-legend-of-the-stone-of-gelel/season-1/episode-1');

async function soraFetch(url, options = { headers: {}, method: 'GET', body: null }) {
    const headers = Object.assign({
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "uk-UA,uk;q=0.9,en;q=0.8",
        "Referer": "https://uaserial.tv/"
    }, options.headers ?? {});
    try {
        return await fetchv2(url, headers, options.method ?? 'GET', options.body ?? null);
    } catch(e) {
        try {
            return await fetch(url, Object.assign({}, options, { headers }));
        } catch(error) {
            return null;
        }
    }
}
