# PnP Finder Lite Maintenance Notes

## Stack

Two origins, one repo:

- **pnpfinder.com** — GitHub Pages (static only; DNS at Hover). The public face.
- **pnpfinder-lite.pages.dev** — Cloudflare Pages: serves the same static site **and**
  runs `functions/api/*` (vote/comment/submit/echo/ping) with Pages env vars + the
  `VOTES_KV` binding. The rating + comment APIs are called cross-origin from
  pnpfinder.com (CORS-enabled; see `RATE_ENDPOINT` in `js/vote.js` and
  `COMMENT_ENDPOINT` in `js/comments.js`).

Vanilla HTML/CSS/JS. No build step. (`pnpfinder.gonzhome.us` is dead — stale refs.)

## Key files

| File | Role |
|---|---|
| `index.html`, `game.html`, `find.html`, `spotlight.html`, `tutorials.html`, `resources.html`, `crowdfunding.html`, `submit.html` | Pages |
| `data/` | CSV/JSON game records — source of truth for listings |
| `js/`, `css/`, `img/` | App code, styling, artwork |
| `functions/` | Cloudflare Functions (vote/comment/submit/echo/ping) |
| `tests/` | dependency-free smokes: `vote` (22) / `comments` (23) / `related` (16) / `gamedata` (52) / `find` (51) / `generator` (31) + `dev-server.mjs` (local site+API E2E) |
| `voting-plan.md`, `ui-update-plan.md`, `game-details-plan.md`, `game-sharing-plan.md`, `game-finder-plan.md`, `PENDING-TASKS.md` | design records: ratings · UI update · game-detail phases 1–3 · pretty URLs · game finder + filters · live task tracker |
| `.nojekyll` | Required so GitHub Pages doesn't strip underscore paths |

## Critical rules

1. Data lives in `data/` as CSV/JSON. Update the data, not the rendered markup.
   **But `data/*.csv` are regenerated from the Google Sheet by scheduled Actions syncs —
   repo-side CSV edits get overwritten. Fix the sheet** (directly via the Sheets API,
   or manually), not the repo copy.
2. New images must be committed (`git add`) — untracked images 404 on the live site.
3. This repo is the canonical finder; `pnpfinder-beta` is the experimental branch.
   Keep the two schemas compatible.

## Data pipeline

- **Google Sheet "PnPFinder" is the master** for games/tutorials/resources/crowdfunding
  (plus the submission-intake tabs, the `AI Games Removed` log, and the private
  `Votes` + `Comments` tabs). Sheet headers are raw
  (e.g. `GAME TITLE`, `IMAGE`); sync workflows normalize them to the canonical names.
  - **Spreadsheet ID:** `1ZqjOa0p7zfnwHqTtQox7zVoL4M5yJ4lu4Cw8zavkAzY`
    (edit URL: `docs.google.com/spreadsheets/d/<id>/edit`; same value as the
    `VOTES_SPREADSHEET_ID` GitHub secret / Pages env).
  - Key tab IDs: `games`=0, `Game submissions`=688552781, `AI Games Removed`=929951148,
    `Votes`=348120586, `Comments`=200471095.
  - Direct access: service-account JSON at `~/.secrets/pnpfinder-sheets.json`
    (Sheets API scope, Editor on the workbook). `gspread` is NOT installed —
    use `google.oauth2.service_account` + urllib against `sheets.googleapis.com/v4`.
- Per-tab **published CSVs** feed scheduled GitHub Actions syncs (all `*/30` cron,
  but GitHub delays scheduled runs on this repo — observed effective gap 6–8 h across
  Dec 20–23; a sync not firing within an hour is not broken) that normalize and
  **replace** `data/*.csv` wholesale (diff-gated commits). Resources + crowdfunding
  syncs are manually disabled in the Actions UI (those pages are redirect/legacy).
- **User submissions:** the nav's Submit opens a **Google Form** → "Game submissions"
  tab → Martin processes rows into the games tab manually → sync carries them live.
  The in-site `submit.html` + `/api/submit` + `uploads/` flow is **orphaned legacy**
  (nothing links to it, and it cannot work on GitHub Pages).
- **Submission processing (AI review, 2026-12-23):** batches are AI-reviewed against the
  Hermes `pnpfinder-ai-review` skill rubric before Martin decides. Record-keeping rule:
  approved games are **copied** to `games` and **stay** in `Game submissions` (the tab is
  the submission record); only AI-flagged games are **moved** to the `AI Games Removed`
  tab (copy-then-delete; that tab has a header row since 2026-12-23). Approvals with
  Google Drive cover images: repo-host the cover (`img/<slug>.jpg`, committed + pushed)
  and point the sheet at `pnpfinder.com/img/...` — Drive hotlinks render broken in
  browsers (PENDING-TASKS Known issues). Runbook: the skill's
  `references/execution-workflow.md`.
- **Direct sheet edits:** the ratings service account has Editor on the whole
  workbook (credentials + ID: see Data pipeline above; API via google-auth +
  urllib). Used 2026-12-19 to fix 7 broken Game Image URLs at the source and
  retire the workflow's image-fix bridge.

## Design standard

Adopted the Gonzhome PnP Design Standard on 2026-12-16 (full adoption; reference
implementation: `card_extractor`). Canonical token block in `css/style.css`, opaque
surfaces, flat denim-blue fills, no hover-lift, mono/tabular badges and counters,
skip link + forced-colors focus fallback, pre-render theme bootstrap (no flash),
and a versioned stylesheet link (`style.css?v=YYYYMMDD`) — bump the version
whenever tokens or markup structure change together. No intro band was added:
the index opens straight with the working surface (search + filters + cards),
which already satisfies §1/§5. The sticky translucent header is the family trait;
below 900px it goes static and stacks.

## Voting / ratings system

No-login 1–5 star ratings (see `voting-plan.md`, decisions locked 2026-12-16). One
submission per (email, game), enforced server-side. Architecture: `functions/api/vote.js`
(Turnstile → IP rate limits → KV dup check → append to the **private Votes sheet** via
Google service account) + `js/vote.js` (star picker on `game.html`) + `sync-votes.yml`
(aggregates only → `data/vote-counts.csv`, **never PII in the repo**).

- **PII rule:** voter names/emails live ONLY in the private Votes sheet. Never publish
  that tab, never commit vote rows to the repo.
- **Setup (COMPLETED 2026-12-19 — kept for reference):**
  1. Cloudflare Turnstile widget → site key in `game.html`'s
     `turnstile-sitekey` meta; secret key → Pages env `TURNSTILE_SECRET_KEY`.
  2. Google service account (Sheets API enabled) → share the **spreadsheet** with it
     (Editor — whole workbook); JSON → Pages env `GOOGLE_SERVICE_ACCOUNT_JSON`.
  3. Pages env: `VOTES_SPREADSHEET_ID` (the spreadsheet's real ID — the published
     `/e/2PACX-…` URL does not contain it), `VOTES_SHEET_TAB` (default `Votes`).
     Create a KV binding named `VOTES_KV` for dup-check + rate limits.
  4. GitHub repo secrets: `VOTES_SYNC_CREDENTIALS` (same JSON), `VOTES_SPREADSHEET_ID`.
- Votes tab columns: `Timestamp,Game Key,Game Title,Rating,Name,Email,Status,Source`.
  Aggregation counts `confirmed` (or blank) rows, dedupes (email, game key).
- Game key = normalized title (`js/gamekey.js` — must stay identical to the copy in
  `functions/api/vote.js`). Renaming a game in the sheet orphans its votes (known,
  accepted — decision 6).
- Smoke test: `node tests/vote-smoke.mjs` (no dependencies; mocks all external APIs).
- Local end-to-end (no Cloudflare): `node tests/dev-server.mjs 8125` serves the site
  and runs `/api/vote` in-process with mocked Turnstile/Google/GitHub; appended rows
  are logged to `tests/last-append.json` (gitignored).

## Comments system

Pre-moderated game comments (see `game-details-plan.md` §6; phase 3 shipped
2026-12-21, `019729c`). Mirrors the ratings stack with **zero new secrets**:
same workbook (private `Comments` tab, gid 200471095), same `VOTES_KV` binding
under the `comment:` / `cmt-ip:` key namespaces (never collide with vote keys),
same Turnstile widget — `js/comments.js` renders its own widget with a unique
onload callback so it doesn't clobber vote.js's. Architecture:
`functions/api/comment.js` (honeypot → validation 10–1000 chars → Turnstile →
IP rate limits 3/hr + 10/day → one comment per (email, game) → append
`Status=pending` to the Comments tab) + `js/comments.js` (Comments (N) list +
form on `game.html`) + `sync-comments.yml` (publishes **approved** rows only →
`data/comments.csv`: Game Key, Name, Comment, Timestamp).

- **PII rule (same as votes):** commenter names/emails live ONLY in the private
  Comments tab. Never publish that tab; the synced CSV carries no email column.
- **Moderation:** every row arrives `pending` and stays invisible; Martin sets
  `approved`/`rejected` in the tab; approved comments publish at the next
  sync run (see the Data pipeline timing note; or manual dispatch of
  "Sync comments.csv from Comments tab").
- Comments tab columns: `Timestamp,Game Key,Game Title,Comment,Name,Email,Status`. Status (`G2:G1000`) carries a strict data-validation dropdown — pending / approved / rejected (set via Sheets API 2026-12-21); API appends and the gspread sync are unaffected.
- Dedup: one comment per (email, game); KV key `comment:<sha256(email)>:<gameKey>`.
  Rate-limit counters live under `cmt-ip:` (votes use `ip:`) — shared binding,
  separate counters.
- Smoke test: `node tests/comments-smoke.mjs` (23 checks; mocks all externals).
  `tests/dev-server.mjs` also runs `/api/comment` in-process.
- **Done-state (game.html):** `js/comments.js` stores sha256 of the submitted
  text (never the text) under `commented:<gameKey>` and matches it against the
  published comments on load — live → form hidden, no banner (the list is the
  confirmation); pending → "awaiting moderation"; legacy timestamp values →
  neutral always-true message. Fixes the stale banner that outlived approval.
- **Discovery (index, `js/script.js`):** `loadCommentCounts()` joins
  `data/comments.csv` counts by game key → powers the toolbar **"Has comments"
  toggle** (`#chipHasComments`, same treatment as the rating toggles: outside
  chips/badge, reset by Clear-all), the **comment badge** on cards + list rows
  (`commentBadge()` — speech-bubble + count, aria "N comments"), and the
  **"Most commented" sort** (`?sort=most-commented` seeds like the others;
  count desc, ties alphabetical).

## Game detail pages 2026-12-21 — hero, recommendations, comments

Three-phase overhaul of `game.html` (plan, locked decisions, and verification
notes: `game-details-plan.md`). Phase 1 `5549047` → phase 2 `02c1e91` +
`32e2ccd` + `6d78c58` → phase 3 `019729c` (+ docs `0d7b8ca`); all live on
pnpfinder.com.

- **Hero + fact chips** (`js/details.js`): poster loads **eager** (it's the LCP
  element — lazy's intersection gating delays it), byline with release year,
  chips for cost/players/playtime/theme/mechanism (Free gets the `--ok` tint),
  rating via the shared component at `rd-hero` scale, grouped Quick Facts,
  components as pills, Overview omitted when it echoes the lead, report link
  demoted to back-nav. Unrated games get "be the first" anchored to `#ratePanel`.
- **"You might also like"** (`js/related.js`): client-side similarity over the
  fetched rows — phrase-token Jaccard on theme/mechanism/category/mode +
  player/playtime/complexity/age affinity + curated-lists overlap + a bounded
  quality tie-break (never overrides similarity). Up to 6 shelf-style cards,
  each with ≤2 reason pills (`.reason-chip`); hidden below 3 matches or when
  the game has no usable facets. Pure `computeRelated` is exported for tests
  (`tests/related-smoke.mjs`, 16 checks).
- **Explore chips + facet URL params:** `?mechanism=` `?theme=` `?category=`
  `?mode=` seed the filter selects (`seedFacetsFromUrl` in `js/script.js`) —
  the same session-only, shareable pattern as `?sort`/`?rated`.
- **Comments:** see the Comments system section above.

## Game finder (concierge) 2026-12-21/22 — /find.html

Six-question wizard (`find.html` + `js/find.js`): players, time, complexity,
theme (multi), mechanism (multi), cost. Hard constraints eliminate; soft answers
rank (complexity adjacency, theme/mechanism recall, solo-mode bonus, bounded
quality tie-break). Top 12 as `.tr-card`s with reason chips naming what matched;
hard sets < 3 relax to closest-soft matches with a plain note. Shareable `?q=`
deep links restore answers + results. Entry points: home feature banner (icon
badge + NEW pill), `Find` nav pill on every page, footer link. Pure scoring
functions exported for `tests/find-smoke.mjs` (51 checks).

- **Shared parsers — `js/gamedata.js`:** the one place that understands the real
  value shapes ("1-4", "2+", "1-100", "up to 60 minutes", "120+ minutes",
  "up to 900 minutes"). It also powers the index filters: **player options are
  clean counts (1…8+) with containment semantics**; **playtime options are
  cumulative buckets with fits-within semantics** (game-finder-plan.md D-F1/D-F2).
  Before it, "up to 60 min" substring-matched and returned 134 games instead of
  684. `COMPLEXITY_ORDER` lives here too (related.js imports it).
- **Data facts (Martin-confirmed — do NOT "fix"):** "up to 900 minutes" = genuine
  15-hour epics (they land in the 120+ bucket); "1-100" players = genuine
  roll-&-write any-player value (matches every count option, correctly).
- **Test convention:** `tests/gamedata-smoke.mjs` (52 checks) does NOT pin exact
  result counts — the 30-min sheet sync drifts the catalog (775→776 rows rotted
  the pins on 2026-12-21). It asserts module↔reference-implementation agreement
  on every live row instead; static fixtures pin the semantics absolutely.

## Pretty game URLs (generated pages) 2026-12-21

`scripts/generate-game-pages.mjs` (zero-dep, byte-deterministic) renders
`game/<slug>/index.html` for every row in `data/games.csv`: baked `<title>`, canonical,
og:title/og:image, twitter card, `data-game-slug`. Plus `sitemap.xml`,
`robots.txt`, `.nojekyll`. The slug algorithm is shared with the browser
(`js/slug.js`) so cards, related rows, and the finder all emit `/game/<slug>/`;
`?id=` still works everywhere (back-compat). Collisions get deterministic
`-2`/`-3` suffixes (the-promise/fablepath duplicates were deduped in the sheet
2026-12; none remain). A **generate job in `sync-games.yml`** regenerates
the tree after every data sync; the diff gate keeps quiet-data quiet.
**Regenerate after template/nav/version changes**
(`node scripts/generate-game-pages.mjs`) and commit the tree. Social previews
verified on-device (iMessage, Martin 2026-12-21) — raw cover as og:image is
good; branded 1200×630 cards (plan Phase B) not needed.

## Responsive layout 2026-12-21/22 — phone/tablet/desktop pass

Site-wide audit + fixes after Martin flagged phone rendering ("requires zooming
out"):

- **The big one:** `.detail-sections` was a bare `display: grid` — its implicit
  column sized to the related-games scroll row's min-content (~6 cards ≈ 1169px),
  stretching the ENTIRE game page horizontally on a 390px phone instead of
  letting the row scroll. Fixed with `grid-template-columns: minmax(0, 1fr)`
  (same trap class hardened in the hero MQ). Lesson: bare `1fr`/auto tracks +
  wide scroll children = page-wide overflow; cap the track.
- **Hero breakpoints:** ≥901px two-col (400px poster) · 641–900px two-col
  (300px poster — tablet side-by-side) · ≤640px stacked (poster
  `max-width: min(440px, 100%)`).
- **Nav/header (phones):** pills stay content-width (Tools dropdown expands to a
  full row only while open); <640px hides the tagline + tightens padding;
  `.pager` wraps (spotlight's titled page-btns); `.facts.two-col` collapses
  <480px.
- **Verification:** same-origin iframe probe (iframe width = device width; media
  queries evaluate against the iframe box) + headless-Chromium `--dump-dom` /
  `--screenshot` runs — daemon-free and reproducible. All pages verified CLEAN
  (scrollWidth == viewport, zero overflowers) at 390/640/768/900/1440.

## UI update 2026-12-20 — shelf, toolbar, ratings promotion

Home-page overhaul, shipped in four commits (`52e4b58` shelf + card cleanup →
`2e0aa6e` results toolbar → `4c72f70` rating toggles → `96cec84` launch
announcement). Design record + all decisions D1–D7: `ui-update-plan.md`.

- **Top-rated shelf** (`buildShelf` in `js/script.js`; `.top-rated`/`.tr-*` CSS):
  six ranked cards joined client-side from `data/vote-counts.csv`. Constants:
  `SHELF_SIZE`, `SHELF_MIN_RATED` (shelf hides below 3 rated games),
  `RATINGS_LAUNCH_ANNOUNCE_UNTIL` — date-gated gold "Ratings just launched —"
  prefix on the shelf meta; disappears on its own after 2027-01-10.
- **Results toolbar** replaced the always-open filter wall: `Filters` disclosure +
  grouped panel (`FILTER_GROUP_HOSTS` maps sheet columns → groups; unmapped columns
  fall back to `groupCraft` with a console warning), sort + view toggle moved out
  of the sticky header, active-filter chips + count badge, no Apply button
  (filters apply live on change).
- **Rating toggles** `#chipRatingMin` ("★4 & up") + `#chipRatedOnly`: toolbar pills
  with `aria-pressed` state, deliberately outside the chips row/badge; the
  threshold lives in `activeFilters["Minimum rating"]` so `rowMatchesFilters` is
  untouched; `readFiltersFromUI` preserves it across panel rebuilds.
- **Read-only URL params** `?sort=` / `?rated=1`: seed the view session-only
  (never persisted) — power "See all rated games", the done-state link, and
  shareable filtered views.
- **Ratings promotion:** evergreen footer invite on all six pages; "Browse top
  rated →" in the rating done state; `#rate` deep link (scrolls to the panel,
  focuses the first star). Card-level Rate links deferred (D4).

## Registry & provenance rule (portfolio-wide)

Personal project — completely separate from Apple work.

- No npm dependencies today. If any are ever added, commit an `.npmrc` pinning
  `registry=https://registry.npmjs.org` before the first lockfile is generated.
  Apple's internal mirror (`npm.apple.com`, `artifacts.apple.com/artifactory/...`)
  is unreachable from GitHub Actions and causes `ENOTFOUND` CI failures.
- Audit before pushing: `../scripts/check-registry.sh` (add `--fix` to normalize).
- No work credentials, internal hostnames, proprietary assets, or confidential
  material in this repo.
