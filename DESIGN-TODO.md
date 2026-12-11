# TODO — Adopt the Gonzhome PnP Design Standard

- **Repo:** `pnpfinder-lite`
- **Status:** ⬜ Not adopted
- **Standard ratified:** 2026-12-10
- **Reference implementation:** [`card_extractor`](https://github.com/mgonzalvez/card_extractor) (commits `3357beb`, `d90b6a1`)
- **Site-specific guidance:** Biggest directory — tokens, intro band, de-glass; keep the theme toggle pattern.

## Adoption checklist

1. Replace the token block verbatim (standard §2); delete legacy gradient/violet tokens.
2. Audit surfaces: remove panel blur, flatten buttons, tighten radii (§3).
3. Typography pass: weight limits, mono readouts, `…`, balanced headings (§4).
4. Replace any marketing hero with the intro band (§5); add a domain diagram
   if the site has a visual workflow worth showing (§6).
5. Remove hover-lift; verify focus rings + forced-colors fallback (§7).
6. Run the accessibility baseline (§9) and the anti-pattern checklist (§11).
7. Version the stylesheet link; test light/dark, a 390px viewport, and a
   stale-CSS simulation (nothing may render as default-black geometry).

When adoption is complete, flip the status, delete this file, and note the
adoption in the repo's AGENTS.md/PROGRESS.md. The canonical standard lives at
the portfolio root and in the reference implementation.

---

*The remainder of this file is a copy of the canonical standard. Do not edit
it here — update `DESIGN-STANDARD.md` at the portfolio root and re-copy.*

# Gonzhome PnP Design Standard

**Status:** Active — ratified 2026-12-10.
**Reference implementation:** `card_extractor/` (full redesign, commit `3357beb` + `d90b6a1`).
**Scope:** All PnP sites (PnP tools, directories, and community sites). Non-PnP projects
(football, newswire, sim-cinema-deluxe, empire-apparently, vaporwave-test) keep their own
visual identities; they may still adopt the token block and accessibility baseline.

The goal: every PnP site should read as a **precision instrument for tabletop
prototyping**, hand-designed and domain-specific — never as a generated SaaS
landing page. When in doubt, ask: *would a print-shop designer who plays board
games draw this?*

---

## 1. Design philosophy

1. **Tools open with the tool.** No marketing heroes on utility sites. A compact
   intro band (one headline + one concrete sentence + optional domain diagram)
   is the maximum preamble before the working surface.
2. **Domain motifs over abstract decoration.** Print-and-play has a real visual
   language: crop marks, registration marks, dashed cut lines, card slots,
   alignment grids. Use it instead of gradient blobs and floating geometry.
3. **Ration every effect.** Blur, shadows, borders, and radii are budget items.
   If everything gets the triple treatment (border + shadow + glass + big
   radius), nothing does.
4. **Specificity beats symmetry.** Deliberate hierarchy: the working canvas and
   primary action get visual weight; stats, tips, and metadata stay quiet.
5. **Concrete copy.** "Your PDF never leaves this device," not
   "Private · precise · in browser." No tripled-adjective eyebrows.

## 2. Design tokens (canonical — copy verbatim)

```css
:root,
html[data-theme="light"] {
  color-scheme: light;
  --bg: #f4f7fb;
  --bg-deep: #e8eef8;
  --surface: #ffffff;
  --surface-solid: #ffffff;
  --surface-strong: #fbfcff;
  --surface-muted: rgba(235, 240, 248, 0.74);
  --control-bg: rgba(247, 249, 253, 0.94);
  --ink: #11141b;
  --text-secondary: #4f596a;
  --muted: #737d8e;
  --panel-border: rgba(23, 37, 61, 0.11);
  --border-strong: rgba(23, 37, 61, 0.19);
  --accent: #2456b8;            /* links, borders, icons, text accents */
  --accent-solid: #2456b8;      /* filled controls (buttons, toggles, active states) */
  --accent-solid-hover: #1c4494;
  --accent-soft: rgba(36, 86, 184, 0.08);
  --stage-grid: rgba(23, 37, 61, 0.055);
  --ok: #23874b;
  --warning: #9a5b00;
  --danger: #c23b43;
  --header-bg: rgba(249, 251, 255, 0.78);
  --stage: rgba(229, 235, 245, 0.75);
  --shadow-card: 0 1px 2px rgba(15, 23, 42, 0.04), 0 10px 28px rgba(15, 23, 42, 0.05);
  --shadow-control: 0 1px 2px rgba(15, 23, 42, 0.05);
  --focus: 0 0 0 4px rgba(36, 86, 184, 0.2);
  --radius-xl: 12px;
  --radius-lg: 9px;
  --radius-md: 8px;
  --radius-sm: 7px;
  --font: -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", sans-serif;
  --mono: ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
}

html[data-theme="dark"] {
  color-scheme: dark;
  --bg: #090b10;
  --bg-deep: #050609;
  --surface: #14171f;
  --surface-solid: #171a22;
  --surface-strong: #1c202a;
  --surface-muted: rgba(35, 40, 52, 0.72);
  --control-bg: rgba(12, 15, 21, 0.88);
  --ink: #f4f6fb;
  --text-secondary: #b7bfcc;
  --muted: #8e98a8;
  --panel-border: rgba(255, 255, 255, 0.09);
  --border-strong: rgba(255, 255, 255, 0.17);
  --accent: #8fb0ef;
  --accent-solid: #3f66c4;
  --accent-solid-hover: #4b74d6;
  --accent-soft: rgba(125, 158, 230, 0.13);
  --stage-grid: rgba(255, 255, 255, 0.05);
  --ok: #5bd686;
  --warning: #f0b35e;
  --danger: #ff7075;
  --header-bg: rgba(10, 12, 17, 0.78);
  --stage: rgba(4, 6, 10, 0.52);
  --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.4), 0 12px 30px rgba(0, 0, 0, 0.28);
  --shadow-control: 0 1px 2px rgba(0, 0, 0, 0.35);
  --focus: 0 0 0 4px rgba(143, 176, 239, 0.22);
}
```

Rules for the palette:

- **No gradients** on controls, brands, buttons, or backgrounds. Flat fills only.
- **No violet/indigo pairings.** The accent is a mature denim blue; the dark
  theme tunes it independently (`--accent` for text/strokes, `--accent-solid`
  for fills so white-on-accent contrast holds).
- **No `--accent-glow`-style colored shadow halos.** Shadows are neutral and small.
- Dark theme is *tuned*, not inverted: verify every token pair against its
  actual usage (fills vs. text vs. strokes) rather than reusing one accent.

## 3. Surfaces and geometry

- Panels are **opaque** (`--surface-solid`) with a single hairline
  `--panel-border`. No backdrop blur on content panels.
- **Translucency + blur is reserved for functional overlays only:** the sticky
  header and the Related Sites dropdown.
- Radius scale: 12 / 9 / 8 / 7 px (`--radius-xl` → `--radius-sm`). Never
  18px+ on content panels; pill shapes only for chips/badges/toggles.
- One elevation per element: border **or** shadow, not border + big shadow +
  blur together. `--shadow-card` is deliberately whisper-quiet.

## 4. Typography

- System font stack (`--font`). No webfont requests.
- **Weights limited to 400 / 500 / 600 / 700.** No fractional variable-font
  weights (730, 620, 560…).
- **System mono (`--mono`) for technical readouts:** status pills, dimension
  readouts, stat numerals, step numbers, anything a machinist would tabulate.
  Pair with `font-variant-numeric: tabular-nums` for numbers.
- `text-wrap: balance` on headings; `line-height` ~0.98 is banned (use ≥1.1).
- Display headings: `letter-spacing` no tighter than −0.03em; hero-scale
  `clamp()` type over 3rem is a landing-page tell — tools don't need it.
- Ellipses are `…`, never `...` — including loading labels ("Building ZIP…").

## 5. Layout

- **No marketing hero on tool sites.** Compact intro band: headline ≤ ~2.5rem,
  one-sentence concrete value prop, optional inline SVG domain diagram on the
  right (stacks below on narrow viewports).
- Sticky header frame is the shared family trait (see §8) — keep it.
- Full-bleed chrome honors `env(safe-area-inset-*)` (header inline padding,
  footer bottom padding).
- The decorative background grid pattern is **banned** site-wide. Alignment
  grids belong only on editing canvases/stages, where they are functional
  (`--stage-grid`, ~24px).

## 6. Domain motifs (the print-and-play language)

Use these instead of abstract decoration:

- **Crop/registration marks** as corner ornaments (thin `--muted` strokes).
- **Dashed cut lines** (`border: 1.5px dashed` accent-mixed border on drop
  zones; `stroke-dasharray` in diagrams).
- **Step-number badges** on section headings: small mono numeral in a bordered
  chip (`<h2><span class="step-num">1</span>Upload PDF</h2>`).
- **Card-shaped swatches** for size presets where applicable.
- Inline SVG diagrams of the actual workflow (sheet → grid → sliced card) beat
  any stock illustration. **Every SVG shape must carry presentation-attribute
  fill/stroke fallbacks** (light-theme values) so a stale/missing stylesheet
  can never render default-black geometry.

## 7. Interaction and motion

- **No universal hover-lift.** `translateY(-1px)` on everything is a template
  tell. Hover feedback = color, border, or background change; reserve
  transforms for `:active` press states (`scale(0.98)`).
- Visible focus everywhere: `:focus-visible` ring via `--focus`, plus a
  `@media (forced-colors: active)` outline fallback.
- Touch: `touch-action: manipulation` on controls; `touch-action: none` only
  on drag surfaces; tap-highlight set intentionally; 44px targets (48px coarse
  pointer).
- Animate `transform`/`opacity` only — never `width`/`height` (progress bars
  use `transform: scaleX()` with `transform-origin: left center`).
- Honor `prefers-reduced-motion` globally.
- Toggle groups (zoom levels, view modes) expose `aria-pressed`.

## 8. The shared header frame (family trait)

The sticky translucent header with gradient-free flat brand mark, compact
product name/subtitle, Related Sites `<details>` dropdown, and icon theme
switch remains the connective tissue across the PnP family. Below the header,
sites are free (encouraged) to diverge per this standard. Theme handling:

- Pre-render bootstrap script sets `data-theme` + `color-scheme` before CSS
  loads (no flash).
- `applyTheme()` keeps `<html>` dataset, `theme-color` meta, toggle
  `aria-label`, and `localStorage` in sync.
- `color-scheme` declared on `:root` and both theme scopes (fixes native
  select/scrollbar theming on Windows).

## 9. Accessibility baseline (minimum for every PnP site)

- Skip link → `#main-content` (with `scroll-margin-top` for the sticky header).
- `role="status"` / `aria-live="polite"` on async readouts (engine status,
  progress text, result counts).
- Every form control: wrapping `<label>` or `aria-label`; checkbox rows are a
  single hit target; hidden-but-focusable patterns (visually-hidden inputs +
  `:focus-within` ring) instead of `display:none`.
- Canvas elements: `role="img"` + `aria-label` describing live state.
- Semantic `<button>`/`<a>` only; `type="button"` on non-submit buttons.
- Icon-only buttons carry `aria-label`; decorative SVGs `aria-hidden="true"`.
- `beforeunload` guard when a session has unrecoverable work in progress.
- No `user-scalable=no`; headings hierarchical; footer outside `<main>`.

## 10. Engineering guardrails

- Zero build step, vanilla HTML/CSS/JS; CDN libs only (portfolio convention).
- `<link rel="preconnect">` for CDN/analytics domains.
- **Version asset links** (`styles.css?v=YYYYMMDD`) whenever design tokens or
  markup structure change together — prevents stale-CSS/new-HTML mismatches
  on GitHub Pages' 10-minute cache.
- No work-machine artifacts (`.npmrc` registry rules per repo AGENTS.md).

## 11. Anti-pattern checklist (reject on review)

- [ ] Tripled-adjective eyebrow ("Private · precise · in browser")
- [ ] Blue→violet gradients, glow halos, or `--accent-2` violet tokens
- [ ] Backdrop blur on content panels
- [ ] 18px+ panel radii, marshmallow geometry
- [ ] Decorative page-background grid/texture
- [ ] Fractional font weights
- [ ] Hover-lift on every interactive element
- [ ] Marketing hero on a tool page
- [ ] SVG shapes without fill/stroke fallback attributes
- [ ] `transition: all`, width/height animations, `outline:none` without replacement
- [ ] `...` instead of `…`, passive voice, "Click here" links

## 12. Adoption guide

Apply in this order (highest traffic / most visible first):

| Site | Notes |
|---|---|
| `gonzhome` | Hub page — adopt tokens + header refresh; keep its gateway identity |
| `pnpfinder-lite` | Biggest directory — tokens, intro band, de-glass; keep theme toggle pattern |
| `launchpad` | Crowdfunding tracker — tokens + typography; card/list density stays |
| `boardsplitter` | Shares the BoardSplitter/Formatter frame; swap tokens + de-glass below header |
| `card_formatter` | Already shares the frame; swap tokens + de-glass below header |
| `prototyper` | Editor-heavy; stage grid + mono readouts fit naturally |
| `tokenmaker` / `dicemaker` | Shared layout conventions; adopt tokens together |
| `pnptools` | Directory; tokens + intro band |
| `pnpdaily` | Content site; tokens + typography, keep editorial layout |
| `pnphideaway` | Jekyll catalog; tokens where templates allow |
| `pnp_geeklist` | Single-page tool; full adoption is cheap |
| `card_extractor` | ✅ Reference implementation |

React/Vite projects (`dealwithit`, `empire-apparently`) should adopt the token
block, typography rules, and accessibility baseline; framework-specific
patterns (focus rings, motion) map to their styling systems directly.

### Per-site adoption checklist

1. Replace token block verbatim (§2); delete legacy gradient/violet tokens.
2. Audit surfaces: remove panel blur, flatten buttons, tighten radii (§3).
3. Typography pass: weights, mono readouts, `…`, balanced headings (§4).
4. Replace any marketing hero with the intro band (§5); add a domain diagram
   if the site has a visual workflow worth showing (§6).
5. Remove hover-lift; verify focus rings + forced-colors (§7).
6. Run the accessibility baseline (§9) and the anti-pattern checklist (§11).
7. Version the stylesheet link; test light/dark, 390px viewport, and a
   stale-CSS simulation (load HTML without the stylesheet — nothing may
   render as default-black geometry).