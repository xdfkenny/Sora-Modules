# DESIGN.md — xdfkenny modules (Soft Cryo v3)

Captured from `styles.css` (2026-11-26). One shared stylesheet for the landing page and the `#/library` SPA. The v3 pass moves the visual system toward the Ami-style sky-blue product surface while keeping the "Soft Cryo" identity.

## Theme & Color

Two themes via `html[data-theme="light|dark"]` (auto by default; pre-paint bootstrap in `<head>`; `localStorage.theme` override). Tokens are hex; do not invent new greens/reds outside the status set.

### Light tokens
| Token | Value | Use |
|---|---|---|
| `--bg` | `#F6FAFF` | page base (sky white) |
| `--bg-2` / `--bg-3` | `#EAF4FF` / `#D7EAFF` | sky washes |
| `--surface` | `#FFFFFF` | cards, inputs, nav pill |
| `--surface-sunk` | `#F1F7FE` | tinted chips, wells |
| `--fg` | `#0B1B2B` | display + body ink |
| `--fg-muted` | `#4C6A85` | secondary text (≥4.5:1) |
| `--fg-faint` | `#6E88A1` | tertiary labels only |
| `--accent` | `#0099FF` | decorative ice, orbs, glows |
| `--accent-solid` | `#0077D8` | text-bearing fills (white text AA) |
| `--accent-ink` | `#0665B4` | accent text/links on light surfaces |
| `--accent-soft` | `#E7F3FF` | tinted fills, active chips |
| `--border` / `--border-strong` | `#D8E8F8` / `#BFDCF5` | hairlines and dividers |
| `--mint` / `--mint-ink` | `#BFDFC9` / `#0B4A3A` | Cufiy origin badge |
| `--status-ok/warn/fail` | `#1C8742` / `#E17100` / `#D9394F` | state colors |

### Dark tokens
`--bg #06111F`, `--surface #0D1C2E`, `--surface-sunk #0A1728`, `--fg #E9F2FB`, `--fg-muted #9CB4CB`, `--fg-faint #7B95AF`, `--accent #2FA3FF`, `--accent-solid #2FA3FF` with `--on-accent #05131F`, `--accent-ink #8ED0F0`, `--border #1D3550`. Dark rules live at the bottom of `styles.css`.

Color strategy: **Restrained** with one sky-blue accent. Bright `#0099FF` is decorative (orbs, snow, spotlight); `#0077D8` carries white text. Mint is reserved for Cufiy. Two-tone headings use `#0B1B2B` + `#517AA3` (dark: `#E9F2FB` + `#8EB8D8`).

## Typography

| Role | Family | Notes |
|---|---|---|
| Display + body | Inter 400–700 (`--font-display` / `--font-body`) | one family, weight contrast |
| Mono | JetBrains Mono 400–600 (`--font-mono`) | module ids, chips, labels |

- Hero: `clamp(42px, 6.1vw, 72px)` / 600 / line-height 1.02 / tracking -0.038em, two lines.
- Section h2: `clamp(30px, 4.2vw, 48px)` / 600 / tracking -0.032em.
- Card title 15.5px 600; body 14–16px; micro labels 10.5–12px.
- `text-wrap: balance` on headings, `pretty` on prose. No gradient text.

## Components

- **Buttons**: pill radius, 44px default. `.btn-primary` solid `--accent-solid` + inner highlight + blue ambient glow + hover sheen; press `scale(.97)`. Secondary = white pill + ring shadow; ghost = 1px ring.
- **Nav**: transparent at top, becomes a floating glass pill after 12px scroll (`.is-scrolled`). Mobile dropdown is an absolute glass panel under the bar.
- **Glass**: used only for the nav pill, hero notification pill and hero art chips. Not a card treatment.
- **Module card**: 22px radius, `--shadow-sm` ring + ambient; cursor spotlight (`--mx/--my`) on hover; 54px icon, version pill, mono branch id, meta row, author + app pills, split install/copy button.
- **Split button**: 12px radius; install segment = light ice gradient (`#9AD9FF → #4FB3FF`) with navy text, copy segment = pale blue with blue icon; Cufiy variant mint. The lighter split keeps the card from turning into a heavy blue bar.
- **Filters**: 34px pills, active = `--accent-solid` + white; scrollable category row with drag-to-scroll; app filters cover Sora, Luna, Shirox and Eclipse.
- **Search**: 54px pill, focused = ring + 4px blue halo; 16px font on mobile to prevent iOS zoom.
- **Stats**: one frosted strip with 4 cells and 1px dividers (not a grid of cards).
- **Features**: 3 columns separated by vertical hairlines, no boxes.
- **Flow section**: sky mega-card (28–32px radius) with a numbered 3-step list and a CSS phone mockup; a single Genshin card image is used quietly as the in-app poster.
- **States**: skeleton shimmer cards; empty state with icon + copy; toast pill; mobile donation modal now delayed 9s and limited to once per 14 days.
- **FAQ**: hairline accordion rows, chevron rotates on open.

## Layout

Max width 1180px (site) / 900px (FAQ); section rhythm `clamp(72px,10vh,112px)`. Hero = 2-column grid (copy + art panel) collapsing at 860px. Card grid `repeat(auto-fill, minmax(min(100%,310px),1fr))`. Breakpoints: 1024, 860, 820 (nav), 680, 400.

## Motion

- Easing: `--ease-out cubic-bezier(.22,1,.36,1)`; press 0.1s, hover 0.16–0.28s.
- Entrances: 8–14px rise + optional 6px blur, 0.7–0.9s, staggered only on cards.
- Ambient: app-tile float, chip float, phone float, snow drift. All are transform/opacity and disabled under `prefers-reduced-motion`.
- No bounce/elastic curves. No layout-property animation.

## Hero art

The right panel is a compatibility hub: a glowing ice orb in the middle, four app icon tiles (Sora, Luna, Shirox, Eclipse) around it, faint orbit rings, and two small status chips. This replaces the earlier character-led hero so the page reads as a module library first.

## Imagery

- `assets/apps/sora.webp`, `luna.webp`, `shirox.webp`, `eclipse.webp` — app icons used in the hero orbit and the OG image. Sources: cranci1/Sora, cranci1/Luna, xibrox/Shirox, Soupy-dev/Eclipse.
- `assets/chongyun-card.webp` — a single vertical Genshin card, used only as the in-app poster inside the phone mockup.
- All imagery is decorative (`aria-hidden`). Footer notes app-icon ownership and the HoYoverse artwork credit.

## Iconography

Material Symbols Outlined (ligatures) + Iconify `mdi:*` in filters/cards; 16–20px; flags via Passport Index SVG. All decorative icons are `aria-hidden="true"`.

## Verification

- Lighthouse (light): Accessibility 100, Best Practices 100, SEO 100 on both `/` and `#/library`.
- Tested at 1440, 1024, 768, 390 (light + dark), no horizontal overflow.
