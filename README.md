<p align="center"><img src="assets/banner.png" width="45%" /></p>

<h1 align="center">xdfkenny modules</h1>

<p align="center"><b>Streaming modules for anime, movies, manga and novels.</b></p>

<p align="center">
  <a href="#library">Library</a> •
  <a href="#hosts">Host Apps</a> •
  <a href="#how-it-works">How It Works</a> •
  <a href="#support">Support</a> •
  <a href="#developing">Developing</a> •
  <a href="#documentation">Documentation</a>
</p>

<p align="center">
  <a href="https://discord.com/invite/pTJvEHap7j"><b>Join the Discord</b></a> •
  <a href="https://github.com/xdfkenny/Sora-Modules/issues/new/choose"><b>Report a broken module / request one</b></a>
</p>

---

## Library

A curated, growing collection of JavaScript scraper modules for Sora, Luna and Shirox — one manifest (`*.json`) plus one self-contained scraper (`*.js`) per module, no build step, no dependencies. The full registry lives in [`modules.json`](modules.json); the web library ([`index.html`](index.html)) hydrates cards live from each manifest so versions, languages and "Recently Updated" chips always reflect reality. Live counts, categories and per-module health are computed from [`modules.json`](modules.json) and [`module-status.json`](module-status.json) and shown on the site — no stale hardcoded totals here. The site also surfaces verified modules from Cufiy's original library as clearly labeled external links, separate from this repository's modules.

Browse and install one-tap from the library site — search by name, category, language or supported app:

- Web library: [sora-modules.xdfke.me](https://sora-modules.xdfke.me/) (served by a Cloudflare Worker)
- GitHub: [xdfkenny/Sora-Modules](https://github.com/xdfkenny/Sora-Modules)
- Sora deep link: `sora://default_page?url=<library URL>` — one tap installs the whole set

Highlights:

| Module | What it does | Source |
| :--- | :--- | :--- |
| [HydraHD](hydrahd/hydrahd.json) | Movies & TV in 1080p (EN sub/dub) — embed servers + vidfast.vc HLS/MP4 pipeline | [HydraHD](https://hydrahd.ws/) |
| [AniDB](anidb/anidb.json) | Anime (sub/dub) on the anidb.app backend, with AniLibria HLS fallback so the whole catalog stays playable | [AniDB](https://anidb.app/) |
| [FlixLatam](flixlatam/flixlatam.json) | Movies, series & anime (LAT/SUB) up to 1080p — pure-JS SHA-256 PoW + AES-256-CBC, HLS unpacked from VidHide | [FlixLatam](https://flixlatam.com/) |
| [YFSP](yfsp/yfsp.json) | Movies, series, variety & anime in Chinese via the signed iYifan API (rotating vv+pub MD5 keys) | [YFSP](https://www.yfsp.tv/) |
| [Comix](comix/comix.json) | Comics & manga in English — pure-JS reimplementation of the X-Scramble anti-scraping client | [Comix](https://comix.to/) |
| [AllManga / AllManga Novels](allmanga-novels/allmanga-novels.json) | Manga + novels in English, classic no-impersonation builds; Shirox variants ([`allmanga-shirox`](allmanga-shirox/allmanga-shirox.json), [`allmanga-novels-shirox`](allmanga-novels-shirox/allmanga-novels-shirox.json)) add impersonated fetch with plain-`fetchv2` retry on 4xx | AllManga |
| [AnimeJara](henaojara/henaojara.json) | Feature-rich anime scraper with Spanish LAT localization and multi-server resolution | [AnimeJara](https://animejara.com/) |

> Tip: the library's "Recently Updated" sort (backed by the per-entry `updated` fields in `modules.json`) is the fastest way to see what moved last.

## Library website

`index.html` + `script.js` + `styles.css` (hash-routed SPA: landing at `#/`, library at `#/library`):

- **Search + filters** — category, supported app, language/author text search, sort by Recently Updated or Name A–Z, **Working only** (show just modules whose latest automated health check passed), and **Surprise me** (opens a random non-discontinued module from the current filters in the detail sheet); `/` focuses search from anywhere on the library view.
- **Live health badges** — cards show the latest automated smoke-test result (`Working` / `Broken`, with last-checked time in the detail sheet) from `module-status.json`; the library counts keep this repo's modules and the labeled Cufiy reference modules separate.
- **Saved list** — star any card (or use the Save button in its detail sheet) to keep it in a personal list stored in `localStorage` (`xdf.saved.v1`); the **Saved** pill filters the grid to just those modules.
- **Module detail sheet** — click any card title (or share `#/library?module=<id>`): description, manifest fields, language flags, supported apps, install deep link, copy manifest URL, copy share link, save toggle, script link. Cufiy cards open the same sheet (`#/library?cufiy=<name>`) with their harness verification result and an **Open in Cufiy** action.
- **Self-contained assets** — Inter, JetBrains Mono and Material Symbols are self-hosted under `assets/fonts/` (see `assets/fonts/README.md` for licenses) and the category/app icons are an inline SVG sprite, so the page renders offline and on networks where Google Fonts / icon CDNs are slow or blocked.
- **Self-hosted icons & flags** — module, Cufiy and author icons are snapshotted in `assets/module-icons/` and resolved through `icon-map.js` → `resolveIcon()`, and the language flags are 80 px PNGs in `assets/flags/`. No card icon depends on dead or hotlink-blocked favicon hosts anymore; unmapped URLs still fall back to the remote URL then the letter/monogram. See `assets/module-icons/README.md`.
- **Resilient hydration** — cards first fetch each live manifest from `raw.githubusercontent.com`; if that is slow/unreachable they fall back to the bundled metadata snapshot `manifest-index.json`, so versions, languages and descriptions still render. Regenerate it with the manifests when publishing new modules.
- **EN / ES** UI, light/dark theme with no flash, reduced-motion support, focus-trapped detail sheet (Esc / backdrop close), and Discord / GitHub Issues links instead of a personal inbox.

## Host Apps

Modules target the Sora family of hosts. `modules.json` carries per-entry support flags:

- **Sora**, **Luna**, **Shirox** — primary targets
- **Eclipse**, **Hiyoku**, **Mojuru**, **Tsumi**, **Anymex**, **Dartotsu** — where the manifest says so

The library UI filters by app, and Shirox variants get their own entries (e.g. [`hydrahd-shirox`](hydrahd/hydrahd-shirox.json)) when the host's runtime needs a different build.

### Tachimanga (iOS manga reader)

Tachimanga uses Tachiyomi/Mihon `.jar` extensions, not Sora JavaScript modules. For manga sources that have a matching upstream extension, this repo publishes a Tachimanga-compatible extension repository in [`tachimanga/`](tachimanga/README.md):

- Repository URL for Tachimanga: `https://raw.githubusercontent.com/xdfkenny/Sora-Modules/main/tachimanga/index.pb`
- Open **Browse → Extensions → Extension Repos → +**, paste the URL, refresh, then install the sources.
- The index aggregates only the Tachimanga-compatible subset of matching Keiyoushi extensions (pure Kotlin/OkHttp/JSoup; links only, signed by Keiyoushi) and is regenerated by `tachimanga/build-index.js`. Extensions dependent on Android WebView/Cronet (Comix, MangaFire, BatCave) or pending device verification are excluded and documented with reasons.
- See [`tachimanga/README.md`](tachimanga/README.md) for architecture limits, coverage, the modern `index.pb`/`index.json` schema, the legacy `index.min.json` format, and rebuild instructions.

## How It Works

The host engine runs bare JavaScriptCore/QuickJS, so each module is a single global-scope script with `async` entry points — no DOM, no `setTimeout`, no `require`.

```text
    +-------------------+         +-----------------------+         +-----------------------+
    |   Sora Player     |  JSON   |   xdfkenny Module     |  HTTP   |   Provider Data       |
    |   (Host Engine)   | <-----> |   (Regex + Scraper)   | <-----> |   (Streaming Sites)   |
    +-------------------+         +-----------------------+         +-----------------------+
              |                               |                             |
              +-------------------------------+ ---------------------------+
                     all network calls go through the fetchv2 bridge
```

- **Network**: only `fetchv2(url, headers, method, body)` — the browser `fetch` fails (CORS), so scrapers wrap it in a `soraFetch` helper with cookie/session handling.
- **Parsing**: regex / `indexOf` / `substring` — no DOMParser in the runtime.
- **Contracts** (all async, all stringified JSON for video modules):
  - `searchResults(keyword)` → `[{title, image, href}]`
  - `extractDetails(url)` → `[{description, aliases, airdate}]`
  - `extractEpisodes(url)` → `[{href, number}]`
  - `extractStreamUrl(url)` → `{streams: [{title, streamUrl, headers?}], subtitles?}`

  Novels swap the last two for `extractChapters(url)` and `extractText(url)` (raw HTML); manga modules return plain objects, not strings.

## Support

- **Discord:** [join the community server](https://discord.com/invite/pTJvEHap7j) for quick help and module status chatter.
- **GitHub Issues:** [report a broken module](https://github.com/xdfkenny/Sora-Modules/issues/new?template=broken-module.yml) or [request a new module](https://github.com/xdfkenny/Sora-Modules/issues/new?template=module-request.yml). Both templates are in `.github/ISSUE_TEMPLATE/`, and the site links to Discord and GitHub Issues instead of listing a personal email address.

## Developing

- `AGENTS.md` — repo conventions, runtime constraints and module contracts (read this first)
- `server.js` — local test harness: `node server.js` → `http://localhost:8765`, click a module card and run a media test; or `curl` the `/api/test` endpoint directly
- `health-check.js` — automated smoke test used by `.github/workflows/health-check.yml`; writes `module-status.json` (`working` / `broken` + `lastChecked` per module)
- `refresh-updated.js` — regenerates every `updated` field in `modules.json` from git history; `.github/workflows/refresh-updated.yml` runs it automatically on every push to `main` (you can still run it locally after touching a module)
- Deploy: push to `main` — the live site at [sora-modules.xdfke.me](https://sora-modules.xdfke.me/) is served from this repository by a Cloudflare Worker. The legacy FTP deploy workflow and its secrets were retired.

## Documentation

- [SORA_MODULES_GUIDE.md](SORA_MODULES_GUIDE.md) — the full spec: manifest fields, scraper contracts, the `soraFetch` pattern
- [`documentation/`](documentation/) — how-to-test guides (video, novels, subtitles), client compatibility notes, and post-mortems
- [`novel-examples/`](novel-examples/) — ready-to-fork novel and manga-reader templates
- [`tachimanga/`](tachimanga/README.md) — Tachimanga/Tachiyomi extension repository index (`index.pb` + `index.json`), mapping and format guide
- [`test/`](test/) — harness snapshots and frozen baselines

> **Caveats**: scrapers depend on fixed HTML/API patterns — provider updates can break them and need regex follow-ups. They run inside the host engine, not directly in Node (use the `server.js` shim to test). Use responsibly — these modules are for educational and interoperability purposes only.

---

<p align="center"><sub>Built and maintained by xdfkenny</sub></p>
