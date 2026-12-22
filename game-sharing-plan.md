# PnP Finder — Game Sharing Plan: Pretty URLs + Social Previews

**Date:** 2026-12-21
**Ask (Martin):** game detail pages should have proper URLs and show thumbnail +
game details when the link is pasted into messaging apps — "first class
citizens and not just a url with a title."
**Status:** DECISIONS LOCKED (all recs, 2026-12-21) · **Phase A LIVE +
verified** — commits `ae53e60` (code) + `cf8c4dc` (generated tree) +
`4d6dcaa` (docs), pushed `4dce733`; live checks: pretty 200 / collision 200 /
unknown 404 / OG tags / sitemap 200 · **on-device preview verified** (iMessage,
Martin 2026-12-21: "preview looks good on phone") — raw cover as og:image is
good, so **Phase B (branded 1200×630 cards) is NOT needed** · Phase C not
started
**Companion docs:** `game-details-plan.md` (detail-page design record),
`AGENTS.md` (stack + data pipeline), `PENDING-TASKS.md` (row-index link caveat
this plan largely resolves).

---

## 1. Goals / non-goals

**Goals**

1. **Pretty, semantic, shareable game URLs** — `/game/agent-decker/` instead
   of `/game.html?id=0`.
2. **Rich link previews** — Open Graph + Twitter card meta on every game page:
   title, one-sentence description, cover image, site name. iMessage, WhatsApp,
   Facebook, Slack, Discord, and X all read these.
3. **First-class internal links** — cards, shelf, search results, and related
   games link to the pretty URL, not the query-param one.
4. **Discovery hygiene** — `sitemap.xml` + `robots.txt` generated from the same
   pipeline; real `<title>` per game (browser tabs + search results improve too).
5. **Crawler-proof** — previews must work for bots that never run JavaScript:
   all preview-critical content is baked into static HTML at generation time.

**Non-goals**

- No server-side rendering of page bodies (pages stay JS-rendered; only the
  `<head>` meta is static — bots don't need the body, humans get the app).
- No domain migration (D1 option A in PENDING-TASKS stays separate).
- No Game ID column backfill (separate known issue; this plan's slug scheme
  does not depend on it — synergy noted in §7 Phase C).
- No changes to votes/comments infrastructure.

## 2. Current state (verified 2026-12-21)

- **URLs:** `/game.html?id=<row-index>` — the row-index fragility is a documented
  known issue (PENDING-TASKS: "stable Game ID backfill … fixes the fragile
  `game.html?id=N` row-index links").
- **Meta tags:** game.html has charset/viewport/title/favicon/theme-color/
  Turnstile only. **Zero** `og:` or `twitter:` tags on any page. No
  sitemap.xml, no robots.txt.
- **Images:** 775/775 games have a `Game Image` value (100% og:image coverage
  via the existing `getImageUrl` normalization family — Drive/Dropbox/itch/
  googleapis/repo-hosted).
- **Slug collisions:** 6 duplicate-slug pairs exist (`the-promise` ×2,
  `luna-mare-mineralis-dominatio` ×2, `lizard-s-lair` ×2, `fablepath` ×2,
  `rome-vs-carthage-race-for-sicily` ×2, `hair-of-the-dog` ×2) — the slug
  scheme must suffix deterministically (first occurrence bare, later ones
  `-2`, `-3`, … by row order).
- **`.nojekyll` is MISSING** from the repo root although AGENTS.md lists it as
  required. The site works today (no underscore paths), but the generated page
  tree makes its absence a real risk (Jekyll would scan/process 775 new
  directories on every Pages build). Restore it as part of this work.
- **Hosting reality:** pnpfinder.com is GitHub Pages (static only). Pretty URLs
  on static hosting require **real pre-generated files** — the classic
  404.html-redirect trick fails for previews because crawlers see the 404
  status and never read OG tags from the redirect page.

## 3. Design principles

Inherited from the Gonzhome PnP Design Standard (see `AGENTS.md`), plus:

- **Crawler truth:** WhatsApp/FB/X/iMessage fetch the URL once, server-side,
  read `<head>` only, never execute JS. Everything preview-critical is static.
- **Canonical hygiene:** the pretty URL is the one canonical form
  (`rel=canonical` + `og:url`); `?id=` stays as a legacy alias that keeps
  working but is never promoted.
- **Generate, don't hand-maintain:** 775 pages are machine output, committed
  by CI, diff-gated like the data syncs. No hand-edited page files, ever.
- **One slug algorithm:** the generator (Node) and the browser share a single
  `slugOf()` so links and resolution can never disagree.

## 4. Architecture

### 4.1 Slug module — `js/slug.js` (new, tiny)

```js
export function slugOf(title){
  return String(title || "").toLowerCase().normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "game";
}
```

- Shared by: the generator (Node imports it — same pattern as
  `tests/*-smoke.mjs` importing `functions/api/*.js`), `js/script.js`
  (card/shelf links), `js/related.js` (related-card links), `js/details.js`
  (slug resolution + any internal links it builds).
- Collision suffixing lives in the **generator's** page map (deterministic:
  row order — first occurrence bare, later `-2`, `-3`); the client never
  invents slugs, it only resolves the exact string from a link.

### 4.2 Generator — `scripts/generate-game-pages.mjs` (new, zero deps)

Reads `data/games.csv` (+ `data/vote-counts.csv`? no — pages don't need votes)
and emits, into the repo:

- `game/<slug>/index.html` × 775 — a thin shell of `game.html` with:
  - per-game `<title>{Game Title} — PnPFinder</title>`
  - full OG/Twitter meta block (§4.4)
  - `<link rel="canonical" href="https://pnpfinder.com/game/<slug>/">`
  - `<body data-game-slug="<slug>">` — details.js resolves this to a row
  - everything else identical to game.html (same CSS/JS includes, versioned)
- `sitemap.xml` — all game URLs + the six static pages + tutorials/spotlight/etc.
- `robots.txt` — allow all + `Sitemap:` line.
- `.nojekyll` — restored (empty file).

Shell size ≈ 5 KB × 775 ≈ 4 MB — fine for Pages; diff-gated commits keep the
history quiet (only regenerated when the CSV actually changes slugs/content).

**Why `data-game-slug` and not a baked `data-game-id`:** slug resolution
happens client-side against the *current* CSV at view time, so a page whose
generation lagged still opens the right game (unless the title itself changed —
same caveat class as vote keying, §6 D-S6). A baked row index would silently
show the wrong game after any row insert.

### 4.3 Client resolution — `js/details.js`

On load: if `document.body.dataset.gameSlug` is set → fetch games.csv (already
fetched) → find the row whose generated slug matches → proceed as today with
that row's `_idx`. Not-found → existing not-found state. The `?id=` path is
untouched (legacy alias keeps working). Polish while we're in there:
`document.title` updates to the real game name on `?id=` pages too (client-side
only — helps humans/tabs, not crawlers).

### 4.4 Meta block (baked per game page)

```html
<title>Agent Decker — PnPFinder</title>
<link rel="canonical" href="https://pnpfinder.com/game/agent-decker/" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="PnPFinder" />
<meta property="og:title" content="Agent Decker" />
<meta property="og:description" content="<One-Sentence Short Description, ~200 char cap>" />
<meta property="og:url" content="https://pnpfinder.com/game/agent-decker/" />
<meta property="og:image" content="<absolute getImageUrl(row)>" />
<meta property="og:image:width/height" content="…when known…" />  <!-- best-effort -->
<meta property="og:locale" content="en_US" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="Agent Decker" />
<meta name="twitter:description" content="…" />
<meta name="twitter:image" content="…" />
```

- `og:description` source: `One-Sentence Short Description`, falling back to
  `Long Description` truncated at ~200 chars (never empty — every row has one
  of the two; verify at generation, warn-list any blank).
- `og:image`: the row's image through the existing URL-normalization family
  (absolute https URL). With 100% coverage, the fallback path is vestigial —
  keep a generator warning if a row ever lacks one.
- **Site-wide defaults** for the six static pages (index/tutorials/spotlight/
  crowdfunding/submit/resources): `og:title` "PnPFinder — Print & Play Game
  Finder", `og:description` (one line), `og:image` = a representative image
  (TBD — favicon is too small for a card; simplest honest v1: no og:image on
  non-game pages, or reuse a repo-hosted cover. Phase B's branded card
  (§7) is the proper fix.)

**Preview framing caveat (honest):** covers vary in aspect (Agent Decker is
770×1078 portrait). Messaging apps crop og:image to roughly 1.91:1, so
portrait art gets center-cropped — title lettering may fall outside the crop.
This is inherent to using real covers; the branded-card option (D-S2 / Phase B)
exists precisely to fix framing. Ship-and-see first (recommended), upgrade if
the crops bother us.

### 4.5 Internal link switch

`js/script.js` (search results + shelf), `js/related.js` (related cards), and
any other `/game.html?id=` href builders switch to `/game/<slug>/`.
`?id=` links already shared in the wild keep working (legacy path retained).
Duplicate-content note for SEO: generated pages self-canonical; `?id=` pages
carry no canonical (can't — one file, many ids); acceptable, standard for
query-param aliases.

### 4.6 Pipeline — generation trigger (D-S4)

Recommendation: **a second job in the existing games-sync workflow**
(`needs: sync`) — when the sync commits a games.csv change, the generate job
checks out the new main, runs the generator, and diff-gated-commits
`game/`, `sitemap.xml`, `robots.txt`. Same GITHUB_TOKEN, no cross-workflow
trigger problem (token-authored commits don't fire other workflows — a
separate path-filtered workflow would silently never run). `workflow_dispatch`
on it for manual runs. Fallback option: a standalone `*/30` scheduled workflow
(self-healing, ≤30-min lag — same lag class as the data itself).

**Bootstrap:** run the generator locally on merge, verify the output tree
(775 dirs, sitemap count, one collision page, one portrait-cover page), commit
it, then wire CI. First commit is big by nature (~4 MB); everything after is
diff-gated.

### 4.7 Dev server — `tests/dev-server.mjs`

Add directory-index resolution: a request for `/game/agent-decker/` (or any
path that is a directory) serves `<dir>/index.html`. Without it, local E2E of
pretty URLs 404s. Small, contained patch.

## 5. URL scheme

| Form | Example | Role |
|---|---|---|
| `/game/<slug>/` | `/game/agent-decker/` | **Canonical** — generated static page, full OG, internal links point here |
| `/game.html?id=N` | `/game.html?id=0` | Legacy alias — keeps rendering, gets client-side title polish, generic site OG only |
| `/game/<slug>-2/` | `/game/the-promise-2/` | Collision suffix (row order; deterministic) |

Trailing slash included (directory URLs — GitHub Pages serves `index.html`
natively; matches the canonical form exactly, no redirect ambiguity).

## 6. Open decisions (recommendations marked; lock one at a time or "all recs")

- **D-S1 — URL shape.** **Rec: `/game/<slug>/`** (semantic, readable in a
  paste, matches the canonical-hygiene principle). Alternatives: `/game/<id>/`
  (stable but meaningless to humans), stay on `?id=` (no pretty URLs — fails
  the ask).
- **D-S2 — og:image strategy.** **Rec: real cover URL now + site-default text
  card for non-game pages (Phase A); branded 1200×630 generated cards as an
  optional Phase B** if crop framing bothers us after real-world sharing.
  Branded cards need build-time image generation in CI (npm deps in a no-deps
  repo — `.npmrc` registry pin per portfolio rule — plus a font/toolchain
  decision); that's a real cost for polish we haven't seen the need for yet.
- **D-S3 — internal links.** **Rec: switch everything to pretty URLs** (the
  point of first-class treatment; `?id=` remains as legacy alias). Alternative:
  pretty URLs only for sharing, `?id=` internally (half-measure; two URL forms
  in daily use).
- **D-S4 — generation trigger.** **Rec: job in the games-sync workflow** (§4.6;
  token-trigger constraint makes standalone path-filtered workflows unreliable).
  Alternative: standalone scheduled workflow (self-healing, simpler file).
- **D-S5 — sitemap + robots.** **Rec: include** (same pipeline, near-zero cost,
  actual SEO/discovery value; 775 game URLs in a sitemap is exactly what
  search engines want).
- **D-S6 — rename behavior.** **Rec: accept it** — a renamed game's old pretty
  URL 404s until re-shared; `?id=` links and votes keep working (votes already
  have the identical accepted caveat, decision 6 in voting-plan). Alias redirect
  pages (generator keeps a `renames` map) are Phase C material if it ever bites.

## 7. Phasing

| Phase | Contents | Size |
|---|---|---|
| **A — Core (the ask)** | `js/slug.js` + generator script + 775 pages + OG/Twitter meta + canonical + sitemap/robots + `.nojekyll` restore + details.js slug resolution + internal link switch + site-wide default OG + dev-server directory resolution + sync-workflow generate job + bootstrap commit + full verification (§8) | one solid session |
| **B — Branded OG cards (optional)** | 1200×630 generated card per game (cover + title + key chips, consistent landscape framing) + proper site-default card; deps decision (.npmrc pin), CI image tooling | separate session, after seeing real-world A previews |
| **C — Hardening (optional)** | rename alias redirects; Game ID backfill synergy (PENDING-TASKS); canonical host switch if D1-A domain migration happens | as-needed |

## 8. Verification plan (Phase A)

1. **Generator output:** 775 dirs; sitemap URL count = 775 + static pages;
   collision pages exist (`the-promise/`, `the-promise-2/`); every page has the
   full meta block (scripted grep); no blank og:description (warn-list empty).
2. **Image reachability:** every `og:image` URL returns 200 on `curl -I`
   (sampled ≥ 30 across hosts: googleapis/itch/repo-hosted).
3. **Slug resolution E2E (dev server):** pretty URL renders the right game
   (Agent Decker + one collision page + one portrait-cover game); unknown slug
   → not-found state; `?id=` path regression clean; internal links from search/
   shelf/related all point at `/game/<slug>/` and click through.
4. **OG live check:** after deploy, `curl -sL` a pretty URL on pnpfinder.com →
   200 + meta block present; `og:url` == canonical == the pasted URL.
5. **Workflow:** dispatch generate job → green; second dispatch → no commit
   (diff-gate holds).
6. **Martin's phone test (the real judge):** paste 3 links (a landscape cover,
   a portrait cover, a collision slug) into iMessage + WhatsApp → thumbnails
   and descriptions render.
7. Smokes: existing suites unaffected (generator is additive; no function
   changes). Optional: `tests/generator-smoke.mjs` — fixture CSV → expected
   page count/slug set/collision suffixes (dependency-free, mirrors the other
   smokes).

## 9. Explicitly out of scope

- Baking rendered game content into the static shells (JS rendering stays).
- Domain migration / D1 option A.
- Game ID column backfill (Phase C synergy only).
- pnpfinder-beta (generated tree is additive; beta unaffected until merged).
- Comments/votes/ratings behavior (untouched).

## 10. Phase A verification notes (2026-12-21, local dev server + curl)

- Generator: 775 pages, 0 warnings (every game has description + image);
  all six collision bases suffixed correctly (the-promise/-2, fablepath/-2,
  lizard-s-lair/-2, luna-mare…, rome-vs-carthage…, hair-of-the-dog…);
  re-run produces byte-identical output (md5 of the tree) — the CI
  diff-gate will stay quiet. generator-smoke 31/31; votes/comments/related
  smokes unaffected (22/23/16).
- Generated page meta (curl): real <title>, canonical == og:url == the pasted
  URL, og:title/og:image (real cover), twitter:card summary_large_image,
  <body data-game-slug>; HTTP 200 via dev-server directory resolution.
- Slug resolution E2E: /game/agent-decker/ renders the full app (hero chips,
  related row); collision pages render their games; unknown slug -> clean
  server 404 (correct static-hosting behavior); legacy ?id=0 renders AND
  gains the client-side title; invalid ?id= still shows the app not-found.
- Link switch: index cards + shelf + related all emit /game/<slug>/; zero
  game.html?id= links remain on the index; click-through lands on the pretty
  URL and renders.
- Fixture note: the-promise and the-promise-2 are two DISTINCT catalog rows
  (rows 32 and 831, both "The Promise" by Raoul Schaupp) — a real duplicate
  in the sheet, not a generator artifact.
- Two smoke-fixture bugs caught pre-commit (unquoted multi-line CSV field in
  the parser test; a stale expected string after making buildPage
  attribute-aware) — code was right, fixtures were wrong; fixed and re-green.
- Post-push (pending): live OG check via curl on pnpfinder.com, workflow
  generate-job first run, and Martin's phone test (iMessage/WhatsApp pastes).
