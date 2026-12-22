# Bundled webfonts

Self-hosted so the library renders without any third-party font CDN (Google Fonts
times out on some networks and blocks first paint).

| File | Family | Weight | License |
|---|---|---|---|
| `inter-latin-400/500/600/700-normal.woff2` | Inter (latin subset) | 400–700 | SIL Open Font License 1.1 — https://rsms.me/inter/ |
| `jetbrains-mono-latin-400/500/600-normal.woff2` | JetBrains Mono (latin subset) | 400–600 | SIL Open Font License 1.1 — https://www.jetbrains.com/lp/mono/ |
| `material-symbols-outlined-latin-400-normal.woff2` | Material Symbols Outlined | 400 | Apache License 2.0 — https://fonts.google.com/icons |

Files were taken from the `@fontsource/*` npm packages (`@fontsource/inter`,
`@fontsource/jetbrains-mono`, `@fontsource/material-symbols-outlined`) and are loaded by
`fonts.css`. Icons previously fetched from the Iconify CDN are now an inline SVG sprite
in `index.html`.
