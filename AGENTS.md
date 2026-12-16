# PnP Finder Lite Maintenance Notes

## Stack

Static GitHub Pages site (`pnpfinder.gonzhome.us`) — the **live** PnP Finder.
Vanilla HTML/CSS/JS plus a Cloudflare Functions folder. No build step.

## Key files

| File | Role |
|---|---|
| `index.html`, `game.html`, `spotlight.html`, `tutorials.html`, `resources.html`, `crowdfunding.html`, `submit.html` | Pages |
| `data/` | CSV/JSON game records — source of truth for listings |
| `js/`, `css/`, `img/` | App code, styling, artwork |
| `functions/` | Cloudflare Functions (form handling) |
| `.nojekyll` | Required so GitHub Pages doesn't strip underscore paths |

## Critical rules

1. Data lives in `data/` as CSV/JSON. Update the data, not the rendered markup.
2. New images must be committed (`git add`) — untracked images 404 on the live site.
3. This repo is the canonical finder; `pnpfinder-beta` is the experimental branch.
   Keep the two schemas compatible.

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
- **Setup required before ratings go live** (one-time, Martin's dashboard):
  1. Cloudflare Turnstile widget → put the site key in `game.html`'s
     `turnstile-sitekey` meta; secret key → Pages env `TURNSTILE_SECRET_KEY`.
  2. Google service account (Sheets API enabled) → share the Votes tab with it
     (Viewer); JSON → Pages env `GOOGLE_SERVICE_ACCOUNT_JSON`.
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

## Registry & provenance rule (portfolio-wide)

Personal project — completely separate from Apple work.

- No npm dependencies today. If any are ever added, commit an `.npmrc` pinning
  `registry=https://registry.npmjs.org` before the first lockfile is generated.
  Apple's internal mirror (`npm.apple.com`, `artifacts.apple.com/artifactory/...`)
  is unreachable from GitHub Actions and causes `ENOTFOUND` CI failures.
- Audit before pushing: `../scripts/check-registry.sh` (add `--fix` to normalize).
- No work credentials, internal hostnames, proprietary assets, or confidential
  material in this repo.
