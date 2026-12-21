# PnPFinder UI Update — Home Page, Filters, Ratings Spotlight

**Status:** COMPLETE — D1–D7 all decided (D4 deferred) · Phases 1–2 + D3 + D5-C
LIVE on pnpfinder.com (`96cec84` markers verified) · Project wrapped 2026-12-20
**Date:** 2026-12-20
**Scope:** `index.html` (home page), `css/style.css`, `js/script.js`, small touchpoints in
`game.html` / `js/vote.js` / page footers. No data-pipeline, Functions, or env changes.
**Companion docs:** `voting-plan.md` (ratings design, locked), `PENDING-TASKS.md` (live ops).

---

## 1. Goals / non-goals

**Goals**

- A new visitor sees **games — the good ones — before they see a single control.**
- **Top-rated games are the home page's headline**, not a sort option you have to discover.
- The **wall of filter dropdowns** becomes something a person can actually read and use.
- The new **ratings feature is announced by doing**, not by banner: the shelf, the chips,
  and the invite copy all point at "rate a game, no account needed."
- Everything stays inside the Gonzhome PnP Design Standard (flat, opaque, mono numerals,
  no gradients/glows/hover-lift) and reads as **hand-built, no-nonsense, never SaaS-template**.

**Non-goals**

- No new data pipeline, no Functions changes, no accounts, no review text.
- No carousel machinery, no animation work beyond what the standard allows.
- No re-brand: wordmark, tagline, palette, and header frame stay.

---

## 2. Current state (what I saw on the live site, 2026-12-20)

Verified against pnpfinder.com and the repo (`index.html`, `js/script.js`, `css/style.css`,
`data/games.csv` = 774 games, `data/vote-counts.csv` = 22 rated games, 24 ratings).

1. **The fold shows zero games.** Above the fold on a 1440×900 screen: header + nav +
   search row, then the **Filters panel (open by default) with 12 dropdowns + 1 checkbox**,
   then a results-count line. Only the top pixels of the first card row peek in. A newcomer's
   first impression is a control surface, not the catalog.
2. **The filter wall is undifferentiated.** Eleven sheet-derived dropdowns plus a rating
   select, all identical weight, all reading "Any," no grouping, no ordering logic that maps
   to how people actually ask ("what can I play with 2 people in 30 minutes?"). High-frequency
   filters (players, playtime, free/paid) sit next to sheet-jargon ones (Crafting Challenge
   Level, Curated Lists).
3. **The Apply button is a lie.** Filters already apply live on `change`
   (`handleFilterChange` in `script.js`); Apply re-runs the same thing. It trains users to
   distrust the UI.
4. **Collapsed panel = amnesia.** Close the `<details>` and there is no summary of what's
   active. You can end up with 12 results and no idea why.
5. **Ratings are invisible as a feature.** Launched Dec 19. Today: a small badge on some
   cards, a sort option, a filter. Nothing on the home page says "the community rates games
   here." 22 rated games is a newborn signal — the design must make it **honest and visible
   at once** (show counts, frame it as early, invite participation).
6. **Card inconsistencies:** player-count badges sometimes overlay the image, sometimes sit
   in the meta row; "1 players" grammar; descriptions clamp at different lengths; playtime
   (a great PnP discovery signal) exists only as a filter, never on the card.

---

## 3. Design direction

**Principles**

1. **Content leads, controls follow.** The catalog *is* the product; the first screenful
   shows the product. Filters serve people who know what they want; the top-rated shelf
   serves everyone else.
2. **Curation carries "find the good stuff fast."** Search and filters stay for refinement;
   a curated shelf does the discovering.
3. **Prominence through scale and type, never effects.** The standard bans glow/gradients;
   the shelf earns attention with a larger tabular score, gold `--star` tokens (already in
   the CSS), rank numerals, and cover art. This is the same precedent as the existing
   `rating-display` component.
4. **Honest data, always.** Vote counts sit next to every average. The small numbers are
   the invitation ("22 games rated so far" reads as *join in*, not *give up*).
5. **Plain, concrete copy.** "Top rated." "Found a game worth printing? Rate it." No hype
   words, no exclamation marks, no emojis in UI strings.

**The anti-cliché contract** (your "nothing that reads AI-generated" ask — note this is
nearly identical to DESIGN-STANDARD.md §11, which the family already ratified; the standard's
litmus test applies: *would a print-shop designer who plays board games draw this?*)

We will **not** ship any of these:

- Eyebrow/kicker text above headings ("INTRODUCING…", "NEW FEATURE")
- A marketing hero ("Welcome to the future of print-and-play")
- Gradient text, mesh/blob backgrounds, decorative page grids
- Emoji in headings or buttons; icon-in-a-rounded-square feature grids
- Stat-counter cards ("774+ Games! ★ 4.9 Average Rating!")
- "Get Started" / "Explore Now" CTA buttons; testimonial or press sections
- Pulsing NEW ribbons; carousel arrows/dots; hover-lift on everything
- Tripled-adjective copy ("Fast · Free · Focused")

What we *will* use when we need ornament: the sanctioned domain motifs (DESIGN-STANDARD §6)
— crop/registration marks as whisper-thin corner strokes, mono step-number chips — and only
where they mark something functional (see §4.1).

---

## 4. Proposed changes

### 4.1 The top-rated shelf (the new first thing on the page)

A curated, content-driven band directly under the header, **above** search/filters/catalog.
This is not a marketing hero (standard §1/§5): it is the directory's own curated output —
the intro band's job done with real games instead of a pitch sentence.

**Layout**

- Plain `<h2>` "Top rated" — no eyebrow, no icon.
- Beside/below it, a quiet mono meta line, computed live:
  `22 games rated · 24 ratings` (dynamic from `vote-counts.csv`).
- **One row of 6 shelf cards** (see decision D1 for shape). Card contents:
  - rank chip — small mono numeral in a bordered chip (`01`–`06`), the §6 step-number motif;
  - cover image (same lazy-load + onerror-removal pattern as catalog cards);
  - title (2-line clamp, real `<a>` — the whole card is one anchor, no JS click-hijack);
  - **enlarged rating display**: bigger stars + large tabular score (`5.0`) + quiet
    mono count (`(2 votes)`) — a `.rd-lg` variant of the existing `rating-display`
    semantics (`role="img"` + aria-label kept);
  - one mono meta line: `1 player · up to 90 min`.
- Below the row: the invite line + one link:
  > Found a game worth printing? Rate it — takes 10 seconds, no account needed.
  > **See all rated games →**

**Behavior**

- Selection: games with ≥1 vote, sorted avg desc → votes desc → title
  (same comparator as the existing Top-rated sort). Gate stays at 1 vote for now;
  revisit when games average ~5 votes (Bayesian average is the pre-planned fix,
  `voting-plan.md` §6.1).
- "See all rated games →" applies Top-rated sort + Rated-only and scrolls to the catalog
  (mechanism = decision D7).
- **Degradation:** fewer than 3 rated games → the shelf hides itself and the invite line
  stands alone. (Not a real scenario today: 22 rated.)
- Data: client-side join of the two CSVs the page already fetches. Zero new requests.

**Optional stretch (deferred, not in phases):** crop-mark corner ornaments on the shelf
band — the one place ornament is allowed, marking "curated" vs "catalog." Whisper-thin
`--muted` strokes. Say the word and it's in; otherwise restraint wins.

### 4.2 Filter wall → toolbar + grouped panel + chips

Replace the always-open 12-dropdown panel with three pieces:

1. **A results toolbar** (one row, directly above the results meta):
   - `Filters` disclosure button (native `<details>/<summary>` styled as a button) with a
     mono count badge when active: `Filters · 2`. **Default: closed.**
   - Right side: sort select + Cards/List toggle, **moved out of the sticky header**
     (decision D2). Header keeps brand, nav, search, theme — search is the global
     action; refinement lives next to the results it refines.
2. **The panel** opens inline below the toolbar (desktop and mobile — no modal, no
   focus-trap machinery; the summary stays visible with its count). The same 11 filters,
   regrouped under plain sentence-case group labels (bold, small, `--text-secondary`;
   not letter-spaced uppercase — that's the SaaS tell), plus a **Quality** group
   holding the rating controls until D3 decides their fate:
   - **Players & time** — Number of players, Playtime, Age range
   - **Game type** — Curated lists, Main mechanism, Gameplay complexity, Theme
   - **Craft & access** — PnP crafting challenge level, Free or paid, Release year, Languages
   - ~~**Quality**~~ — shipped conservatively as plain controls in phase 2, then
     removed when D3 confirmed: Minimum rating + Rated games only became always-visible
     toolbar toggles (`4★ & up`, `Rated only`), self-state via `aria-pressed`

   Responsive grid inside the panel (4 cols desktop / 2 tablet / 1 mobile).
3. **Active-filter chips** above the grid: every applied filter renders as a removable
   pill (`Players: 2–4 ×`, `Free ×`, `4★ & up ×`, `Rated only ×`) plus a trailing
   `Clear all`. Removing a chip resets that control. This is what makes a collapsible
   panel safe — collapsed state never loses you.

**Removed:**

- **Apply button** — deleted. Live-apply is already the behavior; Apply is a no-op button.
- **The 12-dropdown grid as the default view** — the single biggest fold win: ~300px of
  controls become a ~48px toolbar.

**Rating controls become chips** (decision D3): `4★ & up` and `Rated only` move out of
the panel entirely and sit in the toolbar as always-visible toggle chips — ratings stay
present while people refine, which doubles as feature promotion. The 1–5+ granularity
select is dropped (consequence noted in D3). *Status (2026-12-20): D3 confirmed and
implemented — the Quality group is gone; `4★ & up` + `Rated only` are always-visible
toolbar toggles. They stay out of the chips row and the Filters badge (panel filters
only) and carry their own `aria-pressed` state.*

**Gap filled on the way:** the index has no empty state. Zero results → one line,
"No games match these filters." + Clear all. (Cheap, and the chips make it possible to
land there.)

### 4.3 Ratings promotion (announce by doing)

Touchpoints, ordered by leverage:

1. **The shelf itself** (§4.1) — the announcement. Live counts, invite line, no banner.
2. **Toolbar chips** `4★ & up` / `Rated only` (§4.2) — ratings visible during refinement.
3. **Game page** (`game.html` + `vote.js`):
   - after a successful rating, the done message gains a link:
     "Thanks — rating recorded. **Browse top rated →**"
   - `#rate` deep-link: `vote.js` scrolls to `#ratePanel` and focuses the first star
     when the URL carries `#rate` (enables card-level rate links later, if D4 says yes).
4. **Footer line on every page** (one line, above the Ko-fi note):
   > Community ratings are new — rate the PnP games you print. No account needed.
5. **Card-level "Rate" links** — deferred by recommendation (D4); cards stay clean,
   the game page remains the rating venue.
   *Status (2026-12-20): touchpoints 1–4 built — shelf (phase 1), toolbar toggles
   (D3), done-state link + `#rate` deep link + footer invite (D5-C,
   live). Footer copy is evergreen by design ("Found a game worth printing? Rate it
   — community ratings, no account needed."); the time-boxed "new" signal lives on
   the shelf meta, where it expires on schedule.*

Intensity is decision D5 (quiet vs. quiet + one-time dismissible announcement bar).

### 4.4 Card cleanup (small fixes, big "designed" payoff)

- Pluralization: "1 player" / "2–4 players" (currently "1 players").
- **Playtime badge added** to the meta row next to players (`up to 20 minutes` →
  clamped for display). "What can I play tonight?" answered without opening a game.
- **One badge pattern only:** players + playtime live in the meta row as quiet mono
  badges. Note (2026-12-20): the overlay seen on Poll & Write 2024 is baked into that
  game's cover artwork, not a DOM component — nothing to remove in code; the guidance
  stands for future covers (no text baked into art).
- Descriptions clamp consistently to 2 lines.
- Long slash-joined category/mechanism strings clamp to one line with `…`.
- Rating slot stays directly under the title (unchanged); only shelf cards get the
  enlarged variant.

### 4.5 Results meta, kept factual

`774 games · sorted by Top rated · Page 1 of 33` — sort context added, `aria-live` kept.
No "results found!" energy. Numbers only.

---

## 5. What this does to the fold (the point of the whole exercise)

**Before (1440×900):** header → nav → search row → 300px filter wall → meta line → top
pixels of cards. **Zero games visible.**

**After:** header (slimmer) → **Top rated shelf: 6 real games with covers and scores
visible above the fold** → toolbar row → chips/meta → catalog grid begins within the
first screenful. On 390px mobile: header → shelf (one swipeable row, ~300px) → toolbar →
grid.

---

## 6. Data & engineering notes

- **No pipeline changes.** The shelf joins `data/games.csv` + `data/vote-counts.csv`,
  both already fetched by `script.js`. No new CSVs, no Functions, no env vars, no secrets.
- **Files touched:** `index.html`, `css/style.css` (version bump `?v=`), `js/script.js`
  (shelf render, toolbar/chips, card fixes), `js/vote.js` + `game.html` (done-link,
  `#rate`), footers on all 7 pages (one line each).
- **CSS:** ~150–200 new lines (shelf, toolbar, chips, panel groups, card tweaks). All
  flat fills, existing tokens, `--star` for gold. Radii per scale (12/9/8/7; pills only
  for chips). No `transition: all`, no hover-lift, `:active` scale(0.98) only.
- **A11y:** shelf cards are real anchors; rating displays keep `role="img"` + aria-label;
  chips are `<button>` with `aria-pressed`; panel is native `<details>` (summary carries
  the count, screen readers get it); results meta stays `aria-live="polite"`;
  `:focus-visible` rings + forced-colors fallback per standard §9; 44px touch targets.
- **Read-only URL params** (if D7 recommends): `?sort=top-rated&rated=1` honored on
  load — makes "See all rated games" a shareable link. Full filter-state-in-URL is
  future work, not this project.
- **Testing:** existing dependency-free smoke pattern in `tests/`; manual browser pass
  light + dark at 1440 and 390; stale-CSS check per standard §11.7; verify deploy with
  the curl-and-grep marker recipe after push.
- **Known adjacency (not fixed here):** `game.html?id=N` row-index fragility
  (`voting-plan.md` §4.3 option B) — the shelf links use the same scheme as today's
  cards, so no new fragility is introduced.

---

## 7. Phasing (each phase ships independently)

| Phase | Contents | Rough size |
|---|---|---|
| **1 — Shelf + card cleanup** ✅ | Top-rated shelf, invite line, card fixes (§4.1, §4.4) — built + browser-verified 2026-12-20, commit `52e4b58`, push pending | done |
| **2 — Filter rebuild** ✅ | Toolbar, grouped panel, chips, Apply removal, header slim-down, empty state (§4.2, §4.5) — built + browser-verified 2026-12-20, commit `4997853`, push pending | done |
| **3 — Ratings touchpoints** | Done-link, `#rate` deep-link, footer line (§4.3) | small; can ride phase 1 |

Per phase: implement → verify (light/dark, 1440/390) → commit locally → **push only on
your explicit go-ahead** → verify live deploy marker.

---

## 8. Open decisions (to lock one at a time)

| # | Decision | Recommendation | Alternatives / consequences |
|---|---|---|---|
| D1 | Shelf shape | **DECIDED: A — snap-scroll row** (2026-12-20; shipped in phase 1) | 3×2 grid (taller fold cost, reads as "more cards" not "curated"); BGG-style ranked list (familiar to board gamers, hides the cover art) |
| D2 | Sort + view toggle location | **DECIDED: move to results toolbar** (2026-12-20; shipped in phase 2) | Keep in header (status quo: 4 competing clusters up top, worse on mobile) |
| D3 | Rating filter granularity | **DECIDED: chips** (2026-12-20) — `4★ & up` + `Rated only` as always-visible toolbar toggles; 1–5+ select dropped; Quality group removed | Keep select inside panel's Quality group (more granular, less visible) |
| D4 | Card-level "Rate" links | **DECIDED: deferred** (2026-12-20) — game page is the rating venue; cards stay clean. The `#rate` deep link exists, so adding links later is trivial | List-view only, or every card |
| D5 | Announcement intensity | **DECIDED: C** (2026-12-20) — quiet package + date-gated "Ratings just launched —" prefix on the shelf meta (gold `--star`, until 2027-01-10), then reverts on its own | A: quiet only ("new" footer-only); B: + one-time dismissible bar (loudest, banner-ish tell) |
| D6 | Shelf vote gate | **DECIDED — ratified** (2026-12-20): ≥1 vote + visible counts + honest framing (shipped in phase 1) | Require ≥3 votes (shelf looked empty at 22 rated; gate can rise later in one constant) |
| D7 | "See all rated games" mechanism | **DECIDED — ratified** (2026-12-20): read-only URL params `?sort=top-rated&rated=1` (shipped in phase 1) | JS button that sets state + scrolls (works, but not shareable) |

---

## 9. Explicitly out of scope

- Accounts, review text, moderation UI, vote changes (governed by `voting-plan.md`).
- Sidebar-layout experiment, full URL filter state, per-filter result counts.
- Spotlight/curation synergy (a future "Editor's pick" slot could rotate with Top rated —
  one signal per surface for now).
- Bayesian/damped average (pre-planned in `voting-plan.md` §6.1; revisit when votes thicken).
- Any change to the submission pipeline (Google Form → sheet → sync).

---

## 10. Phase 1 verification notes (2026-12-20, local dev server + browser)

- Shelf renders from live data: 6 cards, ranks 01–06, correct order (avg desc → votes
  desc → title), meta "22 games rated • 25 ratings", invite line + deep link present.
- `?sort=top-rated&rated=1`: sort select + Rated-only checkbox seed correctly, meta shows
  "sorted by Top rated", 22/22 results rated; localStorage untouched (session-only, as
  designed).
- Card cleanup verified: playtime badge on cards, "1 player" singular (13 instances,
  zero "1 players"), desc/subtitle clamps in place.
- Layout: shelf block 329px at 1440px width, all six cards fit without scrolling; at
  390px the row is scroll-snap swipeable. Shelf card click → `game.html?id=0` loads
  Agent Decker with the rating panel.
- Covers: six shelf + 24 catalog thumbnails all load within ~14 s (googleapis hotlinks
  are slow on this link — pre-existing, identical for shelf and catalog; the
  repo-hosting migration list remains the real fix).
- Light theme: verified correct via clean reload (search/nav/cards/stars all resolve
  light tokens). An earlier "dark values in light mode" reading was a stale
  computed-style artifact in a throttled tab (elements with background/color
  transitions) — not a bug, on this site or on live.
- `tests/vote-smoke.mjs`: 22/22 pass (untouched by phase 1; run as a baseline).

## 11. Phase 2 verification notes (2026-12-20, local dev server + browser)

- Header now carries search + theme only; toolbar row = Filters button + sort + view
  toggle (44px tall, single row at 1440; wraps at 390).
- Panel: closed by default, `aria-expanded` toggles; 4 groups with 12 selects +
  1 checkbox — identical control count to the old wall (no dropped filters).
- Live apply: setting Players → badge "1" + chip "Players: 1"; +Rated only → badge "2";
  chip × removes one; Clear all resets everything (filters + rated-only + search).
- Sort in toolbar writes "sorted by Top rated" into the meta; view toggle switches
  cards/list with aria-pressed.
- Empty state: nonsense search → "0 games" (no "Page 1 of 0"), dashed-border message +
  working Clear all.
- `?sort=top-rated&rated=1` deep link still seeds checkbox + sort; panel stays closed;
  chip "Rated only" + badge "1" visible.
- Shelf regression clean (6 cards, meta intact). vote-smoke 22/22.
- Light/dark/mobile screenshots verified; badge + chips resolve correct tokens per theme.
- Process note: the first edit pass silently skipped `css/style.css` (the file had no
  entries in the edit list, so the CSS-append branch never ran). Caught by a
  `flex-wrap` computed-style probe reading `nowrap`. Lesson: assert every target file
  appears in the edit script's output. CSS appended + version bumped to `.3` so no
  browser caches the unstyled `.2` intermediate.

## 12. D3 verification notes (2026-12-20, local dev server + browser)

- Toolbar row: Filters button + `★4 & up` + `Rated only` + sort + view toggle;
  old `#RatedOnly` checkbox and `#Minimum_rating` select removed.
- Panel: three groups, 11 selects, 0 checkboxes.
- `Rated only` → 30 rated games, `aria-pressed=true`, badge/chips untouched (not
  panel filters). `+4★ & up` → 29 (the single 3.0-rated game drops out).
- Rating threshold survives panel-filter changes (`readFiltersFromUI` preserves the
  entry); badge counts panel filters only.
- Clear all / empty-state Clear resets both toggles; `?rated=1` deep link seeds the
  toggle's pressed state on load.
- Shelf meta updated live mid-session as the sync cron picked up new votes
  (22→30 rated games, 25→33 ratings) — the shelf is fully data-driven.
- Pressed-state colors verified light + dark (initial probe readings were stale
  transition reads in the throttled tab; reduced-motion probe + screenshots confirm
  accent-soft fill / accent border when pressed, gold `--star` glyph).
- vote-smoke 22/22; shelf regression clean (6 cards).
- Push note: the phase-2 push was initially rejected (non-fast-forward) — the 30-min
  sheet-sync cron had pushed data commits to main. Resolved with
  `git pull --rebase --autostash` (the working tree also carried Martin's uncommitted
  `.gitignore` PII entry for `DEAD-LINK-REPORTS.md`, preserved untouched); phase 2
  deployed as `2e0aa6e` and live markers verified on pnpfinder.com.

## 13. D5-C verification notes (2026-12-20, local dev server + browser)

- Shelf meta renders "Ratings just launched — 30 games rated • 33 ratings"; prefix in
  gold `--star` (#f2c14e dark), window active until 2027-01-10, then it disappears on
  its own (single date-gated constant, no cleanup needed).
- Footer ratings invite present on all six footer-bearing pages (curl-grepped);
  evergreen copy chosen over "are new" so the footer never goes stale.
- Done state (pre-seeded `rated:agent_decker`): message + "Browse top rated →" link;
  clicking lands on `/?sort=top-rated&rated=1` with the Rated-only toggle pressed —
  the rate → browse loop closes.
- `#rate` deep link: panel scrolls to top=120px (scroll-margin-top clears the sticky
  header), first star input focused, reduced-motion respected (behavior: auto).
- vote-smoke 22/22; shelf regression clean (6 cards); vision QA confirmed the prefix
  reads as an intentional understated accent, not a badge or banner.
