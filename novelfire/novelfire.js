// NovelFire's reader network moved to Novel Phoenix (novelphoenix.com);
// novelfire.net is behind a Cloudflare challenge / dead origin from most
// egresses. Novel Phoenix serves the same catalogue and page markup.
const NF_BASE = 'https://novelphoenix.com';

function nfStrip(html) {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#0?39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/[ \t]+/g, ' ')
        .replace(/\s*\n\s*/g, '\n')
        .trim();
}

async function searchResults(keyword) {
    try {
        const encodedKeyword = encodeURIComponent(keyword);
        const response = await soraFetch(`${NF_BASE}/search?keyword=${encodedKeyword}`);
        if (!response) throw new Error('no response');
        const html = await response.text();
        const results = [];
        const seen = {};
        const re = /<li class="novel-item">[\s\S]*?<a href="([^"]+)"[\s\S]*?<img[^>]+src="([^"]+)"[\s\S]*?<h4 class="novel-title[^>]*>([^<]+)<\/h4>/g;
        let match;
        while ((match = re.exec(html)) !== null) {
            const href = match[1].startsWith('http') ? match[1] : NF_BASE + match[1];
            if (seen[href]) continue;
            seen[href] = true;
            let image = match[2].trim();
            if (image && !image.startsWith('http')) image = NF_BASE + image;
            results.push({
                title: nfStrip(match[3]),
                image: image,
                href: href
            });
        }
        if (!results.length) {
            // Legacy JSON autocomplete (still answers on some mirrors).
            const responseText = await soraFetch(`https://novelfire.net/ajax/searchLive?keyword=${encodedKeyword}&type=title`);
            const data = await responseText.json();
            (data && data.data || []).forEach(item => results.push({
                title: item.title,
                image: item.image ? `https://novelfire.net/${item.image}` : '',
                href: `${NF_BASE}/novel/${item.slug}`
            }));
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

        // Extract description (Novel Phoenix: .summary > .content.expand-wrapper)
        let description = 'No description available';
        const summaryMatch = htmlText.match(/<div class="summary">[\s\S]*?<div class="content[^"]*">([\s\S]*?)<\/div>/i);
        if (summaryMatch) {
            description = nfStrip(summaryMatch[1]) || description;
        } else {
            const descriptionMatch = htmlText.match(/<p class="description">([\s\S]*?)<\/p>/);
            if (descriptionMatch) description = nfStrip(descriptionMatch[1]);
        }

        // Author(s)
        const authorMatch = htmlText.match(/<div class="author">[\s\S]*?<span>Author:<\/span>([\s\S]*?)<\/div>/);
        let authors = 'Unknown';
        if (authorMatch) {
            const authorRegex = /<span itemprop="author">([^<]+)<\/span>/g;
            const authorList = [];
            let aMatch;
            while ((aMatch = authorRegex.exec(authorMatch[1])) !== null) {
                authorList.push(aMatch[1].trim());
            }
            authors = authorList.join(', ');
        }

        // Rank
        const rankMatch = htmlText.match(/<div class="rank"><i class="icon-crown"><\/i>\s*<strong>RANK (\d+)<\/strong>/);
        const rank = rankMatch ? rankMatch[1] : 'Unknown';

        // Rating
        const ratingMatch = htmlText.match(/<strong class="nub">([\d.]+)<\/strong>/);
        const rating = ratingMatch ? ratingMatch[1] : 'Unknown';

        // Chapters
        const chaptersMatch = htmlText.match(/(\d+)\s*<\/strong>\s*<small>\s*Chapters/i);
        const chapters = chaptersMatch ? chaptersMatch[1] : 'Unknown';

        // Views
        const viewsMatch = htmlText.match(/<i class="icon-eye"><\/i>\s*([\d.,Kk]+)\s*<\/strong><small>Views<\/small>/);
        const views = viewsMatch ? viewsMatch[1] : 'Unknown';

        // Status
        const statusMatch = htmlText.match(/<strong class="completed">([^<]+)<\/strong>\s*<small>Status<\/small>/);
        const status = statusMatch ? statusMatch[1] : 'Unknown';

        // Genres
        const genresMatch = htmlText.match(/<div class="categories">[\s\S]*?<ul>([\s\S]*?)<\/ul>/);
        let genres = 'Unknown';
        if (genresMatch) {
            const genreRegex = /<a [^>]+title="([^"]+)"[^>]*>/g;
            const genreList = [];
            let gMatch;
            while ((gMatch = genreRegex.exec(genresMatch[1])) !== null) {
                genreList.push(gMatch[1].trim());
            }
            genres = genreList.join(', ');
        }

        const aliases = `
Author(s): ${authors}
Rank: ${rank}
Rating: ${rating}
Chapters: ${chapters}
Views: ${views}
Status: ${status}
Genres: ${genres}
        `.trim();

        const transformedResults = [{
            description,
            aliases,
            airdate: ''
        }];

        console.log(transformedResults);
        return JSON.stringify(transformedResults);
    } catch (error) {
        console.log('Details error: ' + error);
        return JSON.stringify([{
            description: 'Error loading description',
            aliases: 'Unknown',
            airdate: ''
        }]);
    }
}

async function extractChapters(url) {
    try {
        const response = await soraFetch(url);
        const htmlText = await response.text();

        // Novel Phoenix: <strong><i class="icon-book-open"></i> 635</strong><small>Chapters</small>
        const chaptersMatch = htmlText.match(/(\d+)\s*<\/strong>\s*<small>\s*Chapters/i);
        const chaptersNumber = chaptersMatch ? parseInt(chaptersMatch[1], 10) : 0;

        let chapters = [];

        for (let i = 1; i <= chaptersNumber; i++) {
            const chapterUrl = `${url}/chapter-${i}`;
            const chapter = {
                href: chapterUrl,
                number: i,
                title: `Chapter ${i}`
            };

            chapters.push(chapter);
        }

        console.log(chapters);
        return JSON.stringify(chapters);
    } catch (error) {
        console.log('Fetch error in extractChapters: ' + error);
        return JSON.stringify([]);
    }
}

// novelfire.net intermittently 302s chapter pages to readnovel.site, which serves
// a ~2.3KB JS "Loading..." page that JS-redirects to novelphoenix.com. Follow the
// chain (up to 3 hops) until we land on a page with real content markup.
function unescapeJsUrl(raw) {
    return raw.replace(/\\+/g, '').trim();
}

function extractRedirectTarget(htmlText) {
    // meta http-equiv="refresh" content="0;url='https://...'"
    const metaMatch = htmlText.match(/http-equiv=["']?refresh["']?[^>]*url=['"]([^'"]+)['"]/i);
    if (metaMatch) return unescapeJsUrl(metaMatch[1]);
    // window.location.href = "https:\/\/..."
    const jsMatch = htmlText.match(/window\.location\.href\s*=\s*["']([^"']+)["']/i);
    if (jsMatch) return unescapeJsUrl(jsMatch[1]);
    // <title>Redirecting to https://...</title> / <a href="https://...">
    const titleMatch = htmlText.match(/Redirecting to (https?:\/\/[^\s'"<>]+)/i);
    if (titleMatch) return titleMatch[1];
    return null;
}

function hasRealContent(htmlText) {
    return /<div id="content"[^>]*>/i.test(htmlText) ||
           /<h3 class="chapter-title"/i.test(htmlText) ||
           /<meta property="og:title"[^>]*chapter/i.test(htmlText);
}

async function extractText(url) {
    try {
        let htmlText = '';
        let currentUrl = url;
        for (let hop = 0; hop < 4; hop++) {
            const response = await soraFetch(currentUrl);
            if (!response) throw new Error('Fetch returned null');
            htmlText = await response.text();
            if (hasRealContent(htmlText)) break;
            const next = extractRedirectTarget(htmlText);
            if (!next) break;
            currentUrl = next;
        }
        // Known final home: novelphoenix.com mirrors the /book/<slug> → /novel/<slug> layout.
        if (!hasRealContent(htmlText) && /novelfire\.net/.test(currentUrl)) {
            currentUrl = currentUrl.replace(/https?:\/\/novelfire\.net\/book\//, 'https://novelphoenix.com/novel/');
            const response = await soraFetch(currentUrl);
            if (response) htmlText = await response.text();
        }

        // --- Capture entire #content block ---
        const contentMatch = htmlText.match(/<div id="content"[^>]*>([\s\S]*)<\/div>/i);
        if (!contentMatch) {
            throw new Error("Content block not found");
        }

        let content = contentMatch[1];

        // Remove notification boxes
        content = content.replace(/<p class="box-notification[^"]*">[\s\S]*?<\/p>\s*/gi, '');

        // Remove junk tags like <azxxxx>...</azxxxx>
        content = content.replace(/<az[a-z0-9]+>[\s\S]*?<\/az[a-z0-9]+>/gi, '');

        // Remove unwanted <div class="free-support-top"> ... </div>
        content = content.replace(/<div class="free-support-top"[^>]*>[\s\S]*?<\/div>/gi, '');

        // Extract only <p>...</p> blocks
        let paragraphs = [...content.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
            .map(m => m[0].trim());

        // Filter out junk paragraphs (ads, disclaimers, login, etc.)
        paragraphs = paragraphs.filter(p => {
            return !/Novel Fire|Disclaimer|Login|Sign Up|Privacy Policy|Terms of Service|Latest Novels|Userful links|ads redirect|broken links|spam, social, or other folders/i.test(p);
        });

        const cleaned = paragraphs.join("\n");

        console.log(cleaned);
        return cleaned;
    } catch (error) {
        console.log("Fetch error in extractText: " + error);
        return JSON.stringify({ text: 'Error extracting text' });
    }
}

// searchResults('mushoku');
// extractDetails('https://novelfire.net/book/mushoku-tensei');
// extractChapters('https://novelfire.net/book/mushoku-tensei');
// extractText('https://novelfire.net/book/mushoku-tensei/chapter-1');

// searchResults('my long');
// extractDetails('https://novelfire.net/book/my-longevity-simulation');
// extractChapters('https://novelfire.net/book/my-longevity-simulation');
// extractText('https://novelfire.net/book/my-longevity-simulation/chapter-1');

async function soraFetch(url, options = { headers: {}, method: 'GET', body: null }) {
    const headers = Object.assign({ "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36" }, options.headers ?? {});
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