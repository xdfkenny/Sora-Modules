<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/xdfkenny-modules-wordmark-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/xdfkenny-modules-wordmark-light.svg" />
    <img src="assets/brand/xdfkenny-modules-wordmark-dark.svg" alt="xdfkenny Modules — LIB" width="520" />
  </picture>

  <p><strong>Curated streaming modules for anime, movies, shows, manga, and novels.</strong></p>

  <p>
    <a href="https://modules.xdfke.me/"><img src="https://img.shields.io/badge/web%20library-modules.xdfke.me-0077D8?style=flat-square" alt="Web library" /></a>
    <a href="https://discord.com/invite/pTJvEHap7j"><img src="https://img.shields.io/badge/discord-join%20community-5865F2?style=flat-square&logo=discord&logoColor=white" alt="Discord" /></a>
    <a href="https://github.com/xdfkenny/Sora-Modules/issues/new/choose"><img src="https://img.shields.io/github/issues/xdfkenny/Sora-Modules?style=flat-square&color=2FA3FF" alt="GitHub Issues" /></a>
    <a href="LICENSE.txt"><img src="https://img.shields.io/badge/license-MITNC--1.0-1D3550?style=flat-square" alt="License: MITNC-1.0" /></a>
  </p>

  <p>
    <a href="#quick-install">Quick Install</a> •
    <a href="#highlights">Highlights</a> •
    <a href="#library-website">Website</a> •
    <a href="#host-apps">Host Apps</a> •
    <a href="#how-it-works">How It Works</a> •
    <a href="#developing">Developing</a> •
    <a href="#documentation">Docs</a>
  </p>
</div>

---

## Overview

A curated collection of lightweight JavaScript scraper modules for **Sora**, **Luna**, and **Shirox** — one manifest (`*.json`) plus one self-contained scraper (`*.js`) per module. No build step, no bundler, no runtime dependencies.

- The full registry lives in [`modules.json`](modules.json).
- Live health check results live in [`module-status.json`](module-status.json) (updated daily by GitHub Actions).
- Verified modules from Cufiy's original library appear in the web UI as clearly labeled external links, separate from this repository's modules.
- No hardcoded module totals here — the web library computes live counts, categories, and health status directly from [`modules.json`](modules.json) and [`module-status.json`](module-status.json).

## Quick Install

| Action | Link / Scheme |
| :--- | :--- |
| **Browse the library** | [modules.xdfke.me](https://modules.xdfke.me/) (served by a Cloudflare Worker) |
| **Install the full library** | `sora://default_page?url=<library URL>` |
| **Install a single module** | `sora://module?url=<manifest URL>` |
| **GitHub repository** | [xdfkenny/Sora-Modules](https://github.com/xdfkenny/Sora-Modules) |

> **Tip:** Open the library site and sort by **Recently Updated** (backed by per-entry `updated` fields in [`modules.json`](modules.json)) to see what changed last.

## Highlights

A sample of currently active modules across categories:

| Category | Module | Details | Source |
| :--- | :--- | :--- | :--- |
| Anime | [AllAnime](allmanga/allmanga.json) | EN sub/dub anime scraper; [Shirox variant](allmanga-shirox/allmanga-shirox.json) also included | [allmanga.to](https://allmanga.to/) |
| Anime / Movies | [HenaoJara](henaojara/henaojara.json) | Spanish (DUB/SUB) anime scraper with hex-decoded server resolution | [ww1.henaojara.net](https://ww1.henaojara.net/) |
| Anime | [AniDB](anidb/anidb.json) | EN sub/dub anime using AniList search with AniLibria HLS fallback | [anidb.app](https://anidb.app/) |
| Anime | [Anikoto](anikoto/anikoto.json) | English anime with host-agnostic search and signed HLS playback | [anikototv.bz](https://anikototv.bz/) |
| Movies / Shows / Anime | [KissAsian](kissasian/kissasian.json) | Asian dramas & shows (SUB — Korean, Chinese, Japanese, Thai) | [ww1.kissasian.ng](https://ww1.kissasian.ng/) |
| Manga | [MangaDex](mangadex/mangadex.json) | English manga reader backed by the MangaDex catalog | [mangadex.org](https://mangadex.org/) |
| Manga | [AllManga Manga](allmanga-novels/allmanga-novels.json) | English manga scraper; [Shirox variant](allmanga-novels-shirox/allmanga-novels-shirox.json) also included | [allmanga.to](https://allmanga.to/) |
| Manga | [WeebCentral](weebcentral/weebcentral.json) | English manga reader | [weebcentral.com](https://weebcentral.com/) |
| Novels | [NovelFire](novelfire/novelfire.json) | English light novel reader | [novelfire.net](https://novelfire.net/) |
| Novels | [ReadNovelFull](readnovelfull/readnovelfull.json) | English light novel reader | [readnovelfull.com](https://readnovelfull.com/) |

<sub>Some popular sources (such as HydraHD, FlixLatam, YFSP, and Comix) are currently blocked by upstream Cloudflare/Turnstile/WAF challenges or custom VM signing — check [`modules.json`](modules.json) and [`module-status.json`](module-status.json) for current per-module notes and health status.</sub>

## Library Website

The site ([`index.html`](index.html), [`script.js`](script.js), [`styles.css`](styles.css)) is a zero-build hash-routed SPA (`#/` landing, `#/library` browser):

- **Search & filters** — filter by category, supported app, language, or author; sort by **Recently Updated** or **Name A–Z**; toggle **Working only**; hit **Surprise me** for a random active module; press `/` anywhere in the library view to focus search.
- **Live health badges** — displays the latest automated smoke-test status (`Working` / `Broken`) and `lastChecked` timestamp from [`module-status.json`](module-status.json).
- **Saved list** — star any module to keep it in `localStorage` (`xdf.saved.v1`) and filter with the **Saved** pill.
- **Detail sheets** — open any card (or share `#/library?module=<id>` / `#/library?cufiy=<name>`) for manifest metadata, language flags, supported apps, install deep link, copy manifest/share URL, save toggle, and script link.
- **Self-hosted assets** — Inter, JetBrains Mono, and Material Symbols live under [`assets/fonts/`](assets/fonts/README.md); module, Cufiy, and author icons live under [`assets/module-icons/`](assets/module-icons/README.md) via `icon-map.js`; language flags live in `assets/flags/`.
- **Resilient metadata loading** — hydrates live manifests from `raw.githubusercontent.com` and falls back to the bundled [`manifest-index.json`](manifest-index.json) snapshot if GitHub raw is slow or unreachable.
- **Accessible & bilingual** — EN / ES UI, flash-free light/dark theme, reduced-motion support, and focus-trapped detail sheets (`Esc` / backdrop close).

## Host Apps

Modules target the Sora ecosystem based on per-entry support flags in [`modules.json`](modules.json):

- **Primary:** **Sora**, **Luna**, **Shirox**
- **Additional (per manifest):** **Eclipse**, **Hiyoku**, **Mojuru**, **Tsumi**, **Anymex**, **Dartotsu**

When a host runtime needs a different build (e.g. Shirox), variants ship as separate entries such as [`allmanga-shirox`](allmanga-shirox/allmanga-shirox.json) and [`hydrahd-shirox`](hydrahd/hydrahd-shirox.json).

### Tachimanga (iOS manga reader)

Tachimanga uses Tachiyomi/Mihon `.jar` extensions rather than Sora JS modules. For manga sources with a matching upstream extension, this repository publishes a Tachimanga-compatible extension index in [`tachimanga/`](tachimanga/README.md):

1. Open **Browse → Extensions → Extension Repos → +** in Tachimanga.
2. Paste:
   ```text
   https://raw.githubusercontent.com/xdfkenny/Sora-Modules/main/tachimanga/index.pb
   ```
3. Refresh and install the sources you want.

The index includes only the pure Kotlin/OkHttp/JSoup subset of matching Keiyoushi extensions (links only, signed by Keiyoushi) and is rebuilt by `tachimanga/build-index.js`. See [`tachimanga/README.md`](tachimanga/README.md) for coverage, exclusions, and schema details.

## How It Works

Host apps run modules inside bare **JavaScriptCore / QuickJS**, so each scraper is a single global-scope script with `async` entry points — no DOM, no `setTimeout`/`setInterval`, and no `require`/`import`.

```text
+-------------------+         +-----------------------+         +-----------------------+
|    Host Engine    |  JSON   |    xdfkenny Module    |  HTTP   |     Provider Site     |
|  (Sora / Luna /   | <-----> |  (regex + scrapers)   | <-----> |  (API / HTML / HLS)   |
|      Shirox)      |         |                       |         |                       |
+-------------------+         +-----------------------+         +-----------------------+
          |                               |                               |
          +-------------------------------+-------------------------------+
                    all network requests go through the fetchv2 bridge
```

- **Network:** only `fetchv2(url, headers, method, body)` (wrapped in a `soraFetch` helper for cookie/session handling).
- **Parsing:** regex, `indexOf`, and `substring` (no `DOMParser`).
- **Contracts** (all `async`; stringified JSON for video modules):
  - `searchResults(keyword)` → `[{ title, image, href }]`
  - `extractDetails(url)` → `[{ description, aliases, airdate }]`
  - `extractEpisodes(url)` → `[{ href, number }]`
  - `extractStreamUrl(url)` → `{ streams: [{ title, streamUrl, headers? }], subtitles? }`

Novels replace the last two with `extractChapters(url)` and `extractText(url)` (raw HTML); manga modules return plain objects/arrays rather than JSON strings.

## Support

- **Discord:** [Join the community server](https://discord.com/invite/pTJvEHap7j) for help and module status updates.
- **GitHub Issues:** [Report a broken module](https://github.com/xdfkenny/Sora-Modules/issues/new?template=broken-module.yml) or [request a new module](https://github.com/xdfkenny/Sora-Modules/issues/new?template=module-request.yml).

## Developing

Start by reading [`AGENTS.md`](AGENTS.md) for repository conventions, runtime constraints, and module contracts.

### Local test harness

```bash
node server.js
```

Open `http://localhost:8765` to test modules interactively, or hit `/api/test` directly:

```bash
curl -s -X POST http://localhost:8765/api/test \
  -H "Content-Type: application/json" \
  -d '{"id":"henaojara","keyword":"one piece"}'
```

### Scripts & automation

| Script / Workflow | Schedule / Trigger | Purpose |
| :--- | :--- | :--- |
| [`server.js`](server.js) | Local | Interactive test harness + static site server (`GET /api/health`, `POST /api/test`) |
| [`health-check.js`](health-check.js) · [`health-check.yml`](.github/workflows/health-check.yml) | Push to `main` & daily (`05:23 UTC`) | Smoke-tests active modules and updates [`module-status.json`](module-status.json) |
| [`refresh-updated.js`](refresh-updated.js) · [`refresh-updated.yml`](.github/workflows/refresh-updated.yml) | Push to `main` | Regenerates per-entry `updated` dates in [`modules.json`](modules.json) from git history |
| [`tachimanga/build-index.js`](tachimanga/build-index.js) · [`tachimanga-index.yml`](.github/workflows/tachimanga-index.yml) | Weekly (Mon `05:17 UTC`) | Rebuilds `tachimanga/index.{json,pb}` and `repo.json` from Keiyoushi |

**Deploy:** Push to `main`. The live site at [modules.xdfke.me](https://modules.xdfke.me/) is served directly from this repository by a Cloudflare Worker.

## Documentation

- [`SORA_MODULES_GUIDE.md`](SORA_MODULES_GUIDE.md) — full module specification, manifest fields, contracts, and `soraFetch` pattern
- [`AGENTS.md`](AGENTS.md) — runtime constraints, verification steps, gotchas, and known dead ends
- [`documentation/`](documentation/) — testing guides (video, novels, subtitles), compatibility notes, and post-mortems
- [`novel-examples/`](novel-examples/) — starter templates for novel and manga modules
- [`tachimanga/README.md`](tachimanga/README.md) — Tachimanga extension index documentation
- [`test/`](test/) — harness snapshots and frozen baselines

> **Disclaimer:** Scrapers depend on upstream HTML/API patterns and may break when providers change. Modules run inside host engines rather than directly in Node (use `server.js` to test). For educational and interoperability purposes only.

---

<p align="center">
  <sub>Built and maintained by xdfkenny · Licensed under <a href="LICENSE.txt">MITNC-1.0</a></sub>
</p>
