const ANIMENOSUB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

function anAesSbox() {
    return [0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
        0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
        0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
        0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
        0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
        0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
        0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
        0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
        0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
        0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
        0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
        0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
        0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
        0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
        0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
        0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16];
}

function anAesInvSboxByte(b) {
    var sbox = anAesSbox();
    for (var i = 0; i < 256; i++) {
        if (sbox[i] === b) return i;
    }
    return 0;
}

function anAesSboxByte(b) { return anAesSbox()[b & 0xff]; }

function anXtime(a) {
    a <<= 1;
    if (a & 0x100) a = (a ^ 0x1b) & 0xff;
    return a & 0xff;
}

function anMul(a, b) {
    var r = 0;
    while (b) {
        if (b & 1) r ^= a;
        a = anXtime(a);
        b >>= 1;
    }
    return r & 0xff;
}

function anAesKeyExpansion(keyBytes) {
    var nk = 8, nr = 14, w = [], i;
    for (i = 0; i < nk; i++) w.push([keyBytes[4*i], keyBytes[4*i+1], keyBytes[4*i+2], keyBytes[4*i+3]]);
    var rcon = 1;
    for (i = nk; i < 4 * (nr + 1); i++) {
        var t = w[i-1].slice();
        if (i % nk === 0) {
            var rot = [t[1], t[2], t[3], t[0]];
            for (var k4 = 0; k4 < 4; k4++) rot[k4] = anAesSboxByte(rot[k4]);
            rot[0] ^= rcon;
            t = rot;
            rcon = anXtime(rcon);
        } else if (i % nk === 4) {
            for (var k5 = 0; k5 < 4; k5++) t[k5] = anAesSboxByte(t[k5]);
        }
        var prev = w[i-nk];
        w.push([prev[0]^t[0], prev[1]^t[1], prev[2]^t[2], prev[3]^t[3]]);
    }
    return w;
}

function anAesDecryptBlock(w, block) {
    var nr = 14;
    var s = [[block[0],block[4],block[8],block[12]],
             [block[1],block[5],block[9],block[13]],
             [block[2],block[6],block[10],block[14]],
             [block[3],block[7],block[11],block[15]]];
    function addRoundKey(rnd) {
        for (var c = 0; c < 4; c++)
            for (var r = 0; r < 4; r++) s[r][c] ^= w[rnd*4+c][r];
    }
    function invShiftRows() {
        for (var r = 1; r < 4; r++) {
            var row = s[r].slice();
            for (var c = 0; c < 4; c++) s[r][(c + r) % 4] = row[c];
        }
    }
    function invSubBytes() {
        for (var r = 0; r < 4; r++)
            for (var c = 0; c < 4; c++) s[r][c] = anAesInvSboxByte(s[r][c]);
    }
    function invMixColumns() {
        for (var c = 0; c < 4; c++) {
            var a0=s[0][c], a1=s[1][c], a2=s[2][c], a3=s[3][c];
            s[0][c] = anMul(a0,14)^anMul(a1,11)^anMul(a2,13)^anMul(a3,9);
            s[1][c] = anMul(a0,9)^anMul(a1,14)^anMul(a2,11)^anMul(a3,13);
            s[2][c] = anMul(a0,13)^anMul(a1,9)^anMul(a2,14)^anMul(a3,11);
            s[3][c] = anMul(a0,11)^anMul(a1,13)^anMul(a2,9)^anMul(a3,14);
        }
    }
    addRoundKey(nr);
    for (var rnd = nr - 1; rnd >= 1; rnd--) {
        invShiftRows(); invSubBytes(); addRoundKey(rnd); invMixColumns();
    }
    invShiftRows(); invSubBytes(); addRoundKey(0);
    var out = [];
    for (var c = 0; c < 4; c++)
        for (var r = 0; r < 4; r++) out.push(s[r][c]);
    return out;
}

function anAesCbcDecrypt(keyStr, ivStr, dataBytes) {
    var key = [], iv = [];
    for (var i = 0; i < 32; i++) key.push(i < keyStr.length ? (keyStr.charCodeAt(i) & 0xff) : 0);
    for (var j = 0; j < 16; j++) iv.push(j < ivStr.length ? (ivStr.charCodeAt(j) & 0xff) : 0);
    var w = anAesKeyExpansion(key);
    var out = "", prev = iv.slice();
    for (var off = 0; off + 16 <= dataBytes.length; off += 16) {
        var blk = dataBytes.slice(off, off + 16);
        var dec = anAesDecryptBlock(w, blk);
        for (var k = 0; k < 16; k++) out += String.fromCharCode(dec[k] ^ prev[k]);
        prev = blk;
    }
    return out;
}

function anB64ToBytes(input) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    var str = String(input).replace(/-/g, "+").replace(/_/g, "/").replace(/[^A-Za-z0-9+/=]/g, "");
    while (str.length % 4 !== 0) str += "=";
    var out = [], bits = 0, acc = 0;
    for (var i = 0; i < str.length; i++) {
        var c = chars.indexOf(str.charAt(i));
        if (c === -1) continue;
        acc = (acc << 6) | c;
        bits += 6;
        if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 0xff); }
    }
    return out;
}

function anDecryptMegaplay(encStr) {
    try {
        var plain = anAesCbcDecrypt("i?LMTAx0Q6,:}50U", "W0;27ToaUpl_P%'c", anB64ToBytes(encStr));
        if (plain.length > 0) {
            var pad = plain.charCodeAt(plain.length - 1);
            if (pad >= 1 && pad <= 16) plain = plain.substring(0, plain.length - pad);
        }
        var start = plain.indexOf("{"), end = plain.lastIndexOf("}");
        if (start === -1 || end === -1) return null;
        return JSON.parse(plain.substring(start, end + 1));
    } catch (e) {
        return null;
    }
}

async function anResolveMegaplay(playerUrl, label) {
    try {
        var pageResp = await fetchv2(playerUrl, { "Referer": "https://animenosub.to/", "User-Agent": ANIMENOSUB_UA });
        var pageHtml = await pageResp.text();
        var cidMatch = pageHtml.match(/cid\s*:\s*['"]([^'"]+)['"]/);
        if (!cidMatch) return null;
        var api = "https://megaplay.buzz/stream/getSources?id=" + encodeURIComponent(cidMatch[1]) + "&platform=other&st=other";
        var apiResp = await fetchv2(api, {
            "Referer": playerUrl,
            "X-Requested-With": "XMLHttpRequest",
            "Accept": "application/json, text/javascript, */*; q=0.01",
            "User-Agent": ANIMENOSUB_UA
        });
        var data = null;
        try { data = JSON.parse(await apiResp.text()); } catch (e) { return null; }
        if (!data || data.error) return null;

        var file = null;
        if (data.enc) {
            var payload = anDecryptMegaplay(data.enc);
            if (payload && typeof payload.file === "string") file = payload.file;
        } else if (data.sources && data.sources.length > 0 && data.sources[0].file) {
            file = data.sources[0].file;
        }
        if (!file) return null;

        var subtitle = "";
        if (data.tracks) {
            for (var i = 0; i < data.tracks.length; i++) {
                if (data.tracks[i] && data.tracks[i].kind === "captions" && data.tracks[i].file) {
                    subtitle = data.tracks[i].file;
                    break;
                }
            }
        }
        return {
            title: label || "MegaPlay",
            streamUrl: file,
            headers: { "Referer": "https://megaplay.buzz/", "User-Agent": ANIMENOSUB_UA },
            subtitle: subtitle
        };
    } catch (e) {
        return null;
    }
}

async function searchResults(keyword) {
    try {
        const results = [];
        const response = await fetchv2(`https://animenosub.to/?s=${encodeURIComponent(keyword)}`);
        const html = await response.text();

        const regex = /<article class="bs"[^>]*>.*?<a href="([^"]+)"[^>]*>.*?<img src="([^"]+)"[^>]*>.*?<h2[^>]*>(.*?)<\/h2>/gs;

        let match;
        while ((match = regex.exec(html)) !== null) {
            results.push({
                title: match[3].trim(),
                image: match[2].trim(),
                href: match[1].trim()
            });
        }

        const norm = (str) => String(str || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
        const q = norm(keyword);
        if (q) {
            results.sort((a, b) => {
                const ta = norm(a.title);
                const tb = norm(b.title);
                const sa = ta === q ? 0 : (ta.startsWith(q) ? 1 : (ta.includes(q) ? 2 : 3));
                const sb = tb === q ? 0 : (tb.startsWith(q) ? 1 : (tb.includes(q) ? 2 : 3));
                return (sa - sb) || (ta.length - tb.length);
            });
        }

        return JSON.stringify(results);
    } catch (error) {
        return JSON.stringify([]);
    }
}

async function extractDetails(url) {
    try {
        const results = [];
        const response = await fetchv2(url);
        const html = await response.text();

        const match = html.match(/<div class="entry-content"[^>]*>([\s\S]*?)<\/div>/);

        let description = "N/A";
        if (match) {
            description = match[1]
                .replace(/<[^>]+>/g, '')
                .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(code))
                .replace(/&quot;/g, '"')
                .replace(/&apos;/g, "'")
                .replace(/&amp;/g, "&")
                .trim();
        }

        results.push({
            description: description,
            aliases: 'N/A',
            airdate: 'N/A'
        });

        return JSON.stringify(results);
    } catch (e) {
        return JSON.stringify([{ description: 'N/A', aliases: 'N/A', airdate: 'N/A' }]);
    }
}

async function extractEpisodes(url) {
    try {
        const results = [];
        const response = await fetchv2(url);
        const html = await response.text();

        const regex = /<a href="([^"]+)">\s*<div class="epl-num">([\d.]+)<\/div>/g;

        let match;
        while ((match = regex.exec(html)) !== null) {
            results.push({
                href: match[1].trim(),
                number: parseFloat(match[2])
            });
        }
        results.reverse();
        return JSON.stringify(results);
    } catch (e) {
        return JSON.stringify([]);
    }
}

async function extractStreamUrl(url) {
    try {
        const response = await fetchv2(url);
        const html = await response.text();
        const streams = [];
        let subtitle = "";

        const optionRegex = /<option\s+value="([^"]+)"[^>]*>\s*([^<]+?)\s*<\/option>/gi;
        let optionMatch;
        while ((optionMatch = optionRegex.exec(html)) !== null) {
            const base64Value = optionMatch[1];
            const label = optionMatch[2].trim();
            if (!base64Value || /select video server/i.test(label)) continue;

            try {
                const decodedHtml = atob(base64Value);
                const iframeMatch = decodedHtml.match(/<iframe[^>]+src=["']([^"']+)["']/i);
                if (!iframeMatch) continue;
                let iframeUrl = iframeMatch[1];
                if (iframeUrl.startsWith("//")) iframeUrl = "https:" + iframeUrl;

                // animenosub.to/play.php wraps megaplay.buzz/stream/...
                if (/play\.php/i.test(iframeUrl)) {
                    const playResp = await fetchv2(iframeUrl, { "Referer": url, "User-Agent": ANIMENOSUB_UA });
                    const playHtml = await playResp.text();
                    const mpMatch = playHtml.match(/<iframe[^>]+src=["'](https?:\/\/[^"']*megaplay\.buzz[^"']+)["']/i);
                    if (mpMatch) {
                        const mp = await anResolveMegaplay(mpMatch[1], label);
                        if (mp) {
                            streams.push({ title: mp.title, streamUrl: mp.streamUrl, headers: mp.headers });
                            if (!subtitle && mp.subtitle) subtitle = mp.subtitle;
                        }
                        continue;
                    }
                }

                if (/megaplay\.buzz/i.test(iframeUrl)) {
                    const mp = await anResolveMegaplay(iframeUrl, label);
                    if (mp) {
                        streams.push({ title: mp.title, streamUrl: mp.streamUrl, headers: mp.headers });
                        if (!subtitle && mp.subtitle) subtitle = mp.subtitle;
                    }
                    continue;
                }

                // Legacy Omega / vidmoly direct m3u8 path
                if (/omega|vidmoly/i.test(label) || /vidmoly/i.test(iframeUrl)) {
                    const responseTwo = await fetchv2(iframeUrl, { "Referer": url, "User-Agent": ANIMENOSUB_UA });
                    const htmlTwo = await responseTwo.text();
                    const m3u8Match = htmlTwo.match(/sources\s*:\s*\[\s*\{\s*file\s*:\s*['"]([^'"]+master\.m3u8[^'"]*)['"]/i) ||
                                      htmlTwo.match(/file\s*:\s*['"]([^'"]+\.m3u8[^'"]*)['"]/i);
                    if (m3u8Match) {
                        streams.push({
                            title: label,
                            streamUrl: m3u8Match[1],
                            headers: {
                                "Referer": "https://vidmoly.biz/",
                                "User-Agent": ANIMENOSUB_UA
                            }
                        });
                    }
                }
            } catch (innerErr) {
                // skip failed server option and try next
            }
        }

        return JSON.stringify({
            streams: streams,
            subtitle: subtitle
        });
    } catch (err) {
        return JSON.stringify({
            streams: [],
            subtitle: ""
        });
    }
}
