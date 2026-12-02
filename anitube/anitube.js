async function searchResults(keyword) {
  const results = [];
  try {
    const response = await fetchv2("https://www.anitube.zip/?s=" + encodeURIComponent(keyword));
    const html = await response.text();

    const regex = /<div class="aniItem">\s*<a href="([^"]+)"[^>]*>[\s\S]*?<img src="([^"]+)"[^>]*>[\s\S]*?<div class="aniItemNome">\s*([^<]+)\s*<\/div>/g;

    let match;
    while ((match = regex.exec(html)) !== null) {
      results.push({
        href: match[1].trim(),
        image: match[2].trim(),
        title: match[3].trim()
      });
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

    const regex = /<div id="sinopse2">(.*?)<\/div>/s;
    const match = regex.exec(html);

    let description = "N/A";
    if (match) {
      description = match[1]
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<p[^>]*>/gi, "")
        .replace(/<\/p>/gi, "\n")
        .replace(/&nbsp;/g, " ")
        .replace(/<[^>]*>/g, "")
        .replace(/\n\s*\n+/g, "\n")
        .trim();
    }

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
  try {
    const response = await fetchv2(url);
    const html = await response.text();

    const episodes = [];
    const epRegex = /<a href="([^"]+)" title="([^"]+)">/g;

    let match;
    let counter = 1;
    while ((match = epRegex.exec(html)) !== null) {
      const href = match[1].trim();

      if (!href.includes("/video/")) continue;

      const title = match[2];
      const numMatch = /Episódio\s+(\d+)/.exec(title);
      const number = numMatch ? parseInt(numMatch[1], 10) : counter++;

      episodes.push({
        number: number,
        href: href
      });
    }

    if (episodes.length > 1 && episodes[0].number > episodes[1].number) {
      episodes.reverse();
    }

    return JSON.stringify(episodes);
  } catch (err) {
    return JSON.stringify([{
      number: -1,
      href: "Error"
    }]);
  }
}

async function extractStreamUrl(url) {
  try {
    const response = await fetchv2(url);
    const html = await response.text();

    const pageOrigin = (url.match(/^(https?:\/\/[^\/]+)/) || ["https://www.anitube.zip"])[0];
    const playerUA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";

    // Dec 2026 player: the episode page iframes api.anivideo.net/cdn/v1.<token>.
    // That endpoint 403s ("NOT_IFRAME") unless the request advertises an iframe
    // navigation, so the Sec-Fetch-* set below is required on the player fetch
    // only. The signed HLS URL inside the player body needs just a Referer.
    const iframeMatch = html.match(/<iframe[^>]+src="(https:\/\/api\.anivideo\.net\/cdn\/[^"]+)"/i);
    if (iframeMatch) {
      const playerUrl = iframeMatch[1].replace(/&amp;/g, '&');
      const playerResp = await fetchv2(playerUrl, {
        "User-Agent": playerUA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Referer": pageOrigin + "/",
        "Sec-Fetch-Dest": "iframe",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "cross-site"
      });
      const playerHtml = await playerResp.text();
      const fileMatch = playerHtml.match(/file:\s*["']([^"']*\.m3u8[^"']*)["']/i)
        || playerHtml.match(/sources:\s*\[\s*\{[^}]*?file:\s*["']([^"']+)["']/i);
      if (fileMatch) {
        const hlsUrl = fileMatch[1].replace(/\\\//g, '/');
        return JSON.stringify({
          streams: [{
            title: "Standard",
            streamUrl: hlsUrl,
            headers: {
              "Referer": "https://api.anivideo.net/",
              "User-Agent": playerUA
            }
          }],
          subtitle: ""
        });
      }
      console.log("anivideo player had no m3u8:", playerUrl.slice(0, 90));
    }

    // Legacy: videohls.php?d=....m3u8 embedded straight in the page.
    const regex = /src="https:\/\/api\.anivideo\.net\/videohls\.php\?d=([^"&]+\.m3u8)[^"]*"/;
    const match = regex.exec(html);

    if (!match) {
      return JSON.stringify({ streams: [], subtitle: "" });
    }

    const hlsUrl = decodeURIComponent(match[1]);

    return JSON.stringify({
      streams: [{
        title: "Standard",
        streamUrl: hlsUrl,
        headers: {
          "Referer": "https://api.anivideo.net/"
        }
      }],
      subtitle: ""
    });
  } catch (err) {
    console.log("anitube stream error:", err.message);
    return JSON.stringify({ streams: [], subtitle: "" });
  }
}
