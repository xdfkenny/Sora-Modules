# Goal: Sync upstream, update AllAnime, and fix all failing modules

## Objective
Sync `main` with `origin/main`, update all AllAnime/AllManga modules (`allmanga`, `allmanga-shirox`, `allmanga-novels`, `allmanga-novels-shirox`, `eclipse/allmanga-novels`) with the latest upstream AllAnime changes, and fix every fixable failing local module in `modules.json` while accurately documenting hard upstream walls.

## Iteration Log
- 2026-12-25: Fast-forwarded `main` from `10d952b` to `015389d` (`origin/main`, 2026-12-24).
- 2026-12-25: Local baseline on 51 GH-broken local modules + 5 AllAnime variants: 18 working locally, 38 broken locally.
- 2026-12-25: Live `mkissa.to` crypto chunk `_fndRr3w.js` confirmed still on build 194, epoch 5, `EPISODE_QUERY` hash `670bbf38...`, bootstrap HTTP 200 with unchanged `partB`. Propagated `sortBy: Popular` + exact/prefix relevance ranking + `api.mkissa.net` primary host from `allmanga` v1.16.0 to `allmanga-novels` (v1.6.2), `allmanga-novels-shirox` (v1.8.2), and `eclipse/allmanga-novels` (v1.8.2-e2).
- 2026-12-25: Fixed and live-verified 5 broken local modules:
  1. `onepace` (v2.0.14): cache + retry `onepaceListId` `/go/` redirect, try/catch in `extractDetails`/`extractEpisodes`.
  2. `topcinema` (v1.1.6): `web.topcinema.to` host + cap search to 2 pages.
  3. `toontales` (v1.2.0): rebuilt for Astro/static `/search/` `DATA` + `/series/` + `/short/` `<video src>` MP4 (`sampleQuery: "tom and jerry"`).
  4. `otakutsu` (v1.2.2): updated rotated `loadStreamSourcesAction` id (`78151945b545bab03d0559d839042d75d54e04b5fd`) + fixed `(0,Q.createServerReference)(...)` discovery regex.
  5. `animenosub` (v1.2.0): URL-encoded search + exact/prefix ranking + `play.php` -> `megaplay.buzz` AES-CBC resolver.
- 2026-12-25: Verified and documented upstream walls/dead sites in `modules.json`: `aniwave` (parked -> `discontinued: true`), `123anime` (NXDOMAIN/parked), `flixlatam` (Cloudflare WAF on `embed69.org` + `xupalace.org`), `comix` / `comix-eclipse` (`secure-*.js` 213 KB JSVMP VM), `kaliscan` / `kaliscan-eclipse` (`kaliscan.org` 503), `streamcloud` (404/timeout upstream hosters).
- 2026-12-25: Ran `node refresh-updated.js`, `node --check` on all 8 modified scripts (8/8 pass), and unguarded timer check (0 hits).
