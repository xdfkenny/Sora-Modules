# Bundled module icons + flags

Generated **2026-12-23** to fix module cards that showed only their letter fallback
because remote favicon hosts were dead / hotlink-blocked / unreachable
(`git.luna-app.eu`, `files.catbox.moe`, `raw.githubusercontent.com`, `hydrahd.gd` 403/ORB, …).

- `assets/module-icons/*` — snapshotted icons for the URLs in `modules.json`,
  `cufiy-bridge.json` and manifest author avatars (186 URLs, ~2.3 MB; large raster
  icons capped at 128 px with `sips`). Sources, in order: local repo file →
  original URL → icon.horse → favicon.im → generated monogram SVG (only 2 author
  avatars still use a monogram; all 176 module and 58 cufiy primaries have a real icon).
- `icon-map.js` (repo root) maps each original URL to its local file.
  `script.js` `resolveIcon()` applies the map wherever icons are rendered
  (card icon + fallback chain, detail sheet, Cufiy cards/detail, author avatars).
  Unmapped URLs pass through unchanged, so newly added modules keep working.
- `assets/flags/*.png` — 21 language flags (80 px PNG from flagcdn.com, ~7 KB total)
  used by `flagImgs()` instead of `img.passportindex.org`.

To add a module: drop its icon at `assets/module-icons/<id>.<ext>` and add
`"<original iconUrl>": "assets/module-icons/<id>.<ext>"` to `icon-map.js`
(or leave it unmapped to hotlink the remote URL as before).
