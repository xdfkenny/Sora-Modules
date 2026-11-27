/* AnimeUnity — archivio (search) + Inertia anime page (details) + episodes API
 * + vixcloud embed (stream).
 *
 * Domain history: animeunity.so (2026-10, NXDOMAIN) → animeunity.to →
 * animeunity.co (2026-11-09 rotation) → animeunity.cx (2026-11-26, .co now
 * 301s here). The site was also rebuilt as a Laravel + Inertia (Vue) app:
 *
 *   GET /api/archive?query=<kw>          → paginated {data:[{id,slug,title,
 *                                          images:{poster},...}]}
 *   GET /anime/<id>-<slug>                → HTML with `data-page` JSON
 *                                          (props.anime.plot/year/genres)
 *   GET /api/anime/<id>/episodes          → {episodes:[{id,number,videos:
 *                                          [{id,language,scws_id}]}]}
 *   GET /anime/<id>-<slug>/<videoId>      → HTML with that episode's
 *                                          props.embedUrl (signed vixcloud URL)
 *
 * vixcloud.cc then serves window.masterPlaylist (url + token + expires); the
 * playlist only answers 200 with the extra `h=1` unlock param. Requests need
 * the AnimeUnity Referer.
 *
 * 2026-11-26 rewrite for the new site (old /archivio + info_api + <video-player>
 * markup is gone; that is why search returned 0 after the domain rotation).
 */

const AU_BASE = "https://animeunity.cx";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function decodeHtml(value) {
  return String(value || "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/* Pull the Inertia page payload out of `data-page="..."`. */
function readPageProps(html) {
  const match = /data-page="([^"]+)"/.exec(html || "");
  if (!match) return null;
  try {
    return JSON.parse(decodeHtml(match[1]));
  } catch (e) {
    return null;
  }
}

function animeUrl(anime) {
  return AU_BASE + "/anime/" + anime.id + "-" + anime.slug;
}

async function searchResults(keyword) {
  try {
    const response = await soraFetch(
      AU_BASE + "/api/archive?query=" + encodeURIComponent(keyword),
      { headers: { "User-Agent": UA, "Referer": AU_BASE + "/" } }
    );
    if (!response) return JSON.stringify([]);
    const data = await response.json();
    const items = data && Array.isArray(data.data) ? data.data : [];
    return JSON.stringify(
      items
        .map((item) => ({
          title: item.title || item.title_it || item.title_ja || "",
          image: (item.images && item.images.poster) || item.image || "",
          href: animeUrl(item),
        }))
        .filter((item) => item.title && item.href)
    );
  } catch (error) {
    console.log("search error:", error);
    return JSON.stringify([]);
  }
}

async function extractDetails(url) {
  try {
    const response = await soraFetch(url, {
      headers: { "User-Agent": UA, "Referer": AU_BASE + "/" },
    });
    if (!response) {
      return JSON.stringify([{ description: "", aliases: "N/A", airdate: "" }]);
    }
    const page = readPageProps(await response.text());
    const anime = (page && page.props && page.props.anime) || {};
    const genres = Array.isArray(anime.genres)
      ? anime.genres.map((g) => (typeof g === "string" ? g : g.name)).filter(Boolean)
      : [];
    return JSON.stringify([
      {
        description: anime.plot || "",
        aliases: genres.length ? genres.join(", ") : "N/A",
        airdate: anime.year ? String(anime.year) : "",
      },
    ]);
  } catch (error) {
    console.log("details error:", error);
    return JSON.stringify([{ description: "", aliases: "N/A", airdate: "" }]);
  }
}

async function extractEpisodes(url) {
  try {
    const idMatch = String(url).match(/\/anime\/(\d+)(?:-([^\/?#]+))?/);
    if (!idMatch) return JSON.stringify([]);
    const animeId = idMatch[1];
    const slug = idMatch[2] || "";
    const response = await soraFetch(AU_BASE + "/api/anime/" + animeId + "/episodes", {
      headers: { "User-Agent": UA, "Referer": AU_BASE + "/" },
    });
    if (!response) return JSON.stringify([]);
    const data = await response.json();
    const list = data && Array.isArray(data.episodes) ? data.episodes : [];
    const episodes = [];
    for (const episode of list) {
      const videos = Array.isArray(episode.videos)
        ? episode.videos.filter((v) => !v.is_hidden)
        : [];
      if (!videos.length) continue;
      // Prefer the Japanese/sub track, else the first published video.
      const video = videos.find((v) => v.language === "jpn") || videos[0];
      episodes.push({
        href: AU_BASE + "/anime/" + animeId + "-" + slug + "/" + video.id,
        number: parseInt(episode.number, 10),
      });
    }
    return JSON.stringify(episodes);
  } catch (error) {
    console.log("Error extracting episodes:", error);
    return JSON.stringify([]);
  }
}

/* vixcloud embed page: prefer window.masterPlaylist (HLS master, per-render
 * tokens inside the playlist), fall back to the legacy downloadUrl mp4.
 * The playlist edge only answers 200 with the `h=1` unlock param appended. */
async function extractStreamUrl(url) {
  try {
    const response1 = await soraFetch(url, {
      headers: { "User-Agent": UA, "Referer": AU_BASE + "/" },
    });
    if (!response1) return JSON.stringify({ streams: [], subtitle: "" });
    const html = await response1.text();

    const page = readPageProps(html);
    let vixcloudUrl =
      (page && page.props && page.props.embedUrl) ||
      html.match(/embed_url="(https:\/\/vixcloud\.[^"]+)"/)?.[1] ||
      html.match(/embedUrl\\?":\\?"(https:\/\/vixcloud\.[^"\\]+)/)?.[1] ||
      "";
    vixcloudUrl = decodeHtml(vixcloudUrl);
    if (!vixcloudUrl) {
      console.log("No vixcloud URL found in the HTML.");
      return JSON.stringify({ streams: [], subtitle: "" });
    }

    // The embed edge 403s without an AnimeUnity Referer.
    const response2 = await soraFetch(vixcloudUrl, {
      headers: { "User-Agent": UA, "Referer": AU_BASE + "/" },
    });
    if (!response2) return JSON.stringify({ streams: [], subtitle: "" });
    const embed = await response2.text();

    let streamUrl = null;

    const mpUrlMatch = embed.match(
      /window\.masterPlaylist\s*=\s*\{[\s\S]*?url:\s*['"]([^'"]+)['"]/
    );
    const mpTokenMatch = embed.match(
      /window\.masterPlaylist\s*=\s*\{[\s\S]*?token['"]?\s*[:=]\s*['"]?([^'",}\s]+)/
    );
    const mpExpiresMatch = embed.match(
      /window\.masterPlaylist\s*=\s*\{[\s\S]*?expires['"]?\s*[:=]\s*['"]?([^'",}\s]+)/
    );
    if (mpUrlMatch && mpTokenMatch && mpUrlMatch[1].includes("/playlist/")) {
      const sep = mpUrlMatch[1].includes("?") ? "&" : "?";
      streamUrl = mpUrlMatch[1] + sep + "token=" + encodeURIComponent(mpTokenMatch[1]);
      if (mpExpiresMatch) streamUrl += "&expires=" + encodeURIComponent(mpExpiresMatch[1]);
      streamUrl += "&h=1";
    }

    if (!streamUrl) {
      const downloadUrlMatch = embed.match(
        /window\.downloadUrl\s*=\s*['"]([^'"]+)['"]/
      );
      if (downloadUrlMatch && downloadUrlMatch[1]) streamUrl = downloadUrlMatch[1];
    }

    if (!streamUrl) {
      console.log("No stream URL found in vixcloud embed.");
      return JSON.stringify({ streams: [], subtitle: "" });
    }

    const qMatch = streamUrl.match(/rendition=(\d{3,4}p)/);
    return JSON.stringify({
      streams: [
        {
          title: "VixCloud" + (qMatch ? " " + qMatch[1] : ""),
          streamUrl: streamUrl,
          headers: { "User-Agent": UA, "Referer": AU_BASE + "/" },
        },
      ],
      subtitle: "",
    });
  } catch (error) {
    console.log("Fetch error:", error);
    return JSON.stringify({ streams: [], subtitle: "" });
  }
}

async function soraFetch(url, options = { headers: {}, method: "GET", body: null }) {
  try {
    return await fetchv2(
      url,
      options.headers ?? {},
      options.method ?? "GET",
      options.body ?? null
    );
  } catch (e) {
    try {
      return await fetch(url, options);
    } catch (error) {
      return null;
    }
  }
}
