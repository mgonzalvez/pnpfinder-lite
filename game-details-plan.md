# Game Details Page — UI Polish, Recommendations, Comments

**Status:** DECISIONS LOCKED (all recs) · **ALL THREE PHASES LIVE on
pnpfinder.com** (2026-12-21) — phase 1 `5549047`, phase 2 `02c1e91` +
`32e2ccd` + `6d78c58`, phase 3 `019729c` (+ docs `0d7b8ca`); live markers,
function probe (400 on empty body), and workflow registration all verified ·
**Comments follow-ups LIVE** (`22f9b49`): done-state fix + Has-comments
toggle, badge, Most-commented sort (§15)
**Responsive update 2026-12-22** (`2bc5e69` + `be194f4`): hero now two-col
641–900px (300px poster) / stacked <640 (was: stacked <820); `.detail-sections`
minmax cap fixed a page-wide horizontal overflow (the related-games row was
stretching the whole page on phones — the "requires zooming out" bug)
**Date:** 2026-12-21
**Scope:** `game.html` + `js/details.js` + `css/style.css` (phase 1); client-side
recommendation module (phase 2); `functions/api/comment.js` +
`sync-comments.yml` + Comments sheet tab + comments section (phase 3).
**Companion docs:** `ui-update-plan.md` (home page, just shipped — carries the
design principles this plan inherits), `voting-plan.md` (ratings infra being mirrored).

---

## 1. Goals / non-goals

**Goals**

- The detail page answers "should I print this?" **without scrolling**: cover,
  title, one-line description, rating, and the decision facts (free/paid,
  players, playtime, theme, mechanism) at a glance.
- Less form, more showcase: the rating panel stops competing with the download
  button in the first viewport.
- "You might also like" — useful related games on every page, computed from data
  we already have, with zero new infrastructure.
- Comments on the same rails as ratings: same anti-spam stack, same private-sheet
  moderation, same PII rule, same 30-min sync — and (verified) **zero new secrets
  or env vars**.
- Everything stays inside the Gonzhome PnP Design Standard and the anti-cliché
  contract from `ui-update-plan.md` §3 (no eyebrows, no gradients, no banner-speak;
  prominence via scale/type/tokens).

**Non-goals**

- No changes to the games data pipeline, the `?id=` scheme, or the ratings system.
- No user accounts, no comment threads/replies, no notifications.
- No server-side ML — 775 games don't need it.

---

## 2. Current state (what the page does today, and why it reads utilitarian)

Verified against `game.html`, `js/details.js`, `functions/api/vote.js`,
`sync-votes.yml`, `data/games.csv` (775 games, 25 columns), `data/spotlight.json`,
`data/vote-counts.csv`.

1. **No at-a-glance layer.** The decision facts — Free or Paid, Players, Playtime,
   Theme, Main Mechanism — live in a 13-row `dl` ("Quick Facts") *below* the rating
   form and the Overview. A visitor deciding whether to print must scroll past a
   name/email form to learn whether the game is free.
2. **The hero is a form.** `rate-panel` (stars + name + email + Turnstile + submit
   + help text) sits inside the hero media block, directly under the download
   buttons. First impression: a signup form, not a game.
3. **No rating visible on the page itself.** The aggregate display only renders
   inside `#rateSummary` in the panel. A 5.0 (12 votes) game shows zero stars
   anywhere unless you look inside the form. The home page shouts ratings; the
   detail page hides them.
4. **Flat section rhythm.** Overview / Quick Facts / Components are three
   identical `<h3>` + blob blocks. No hierarchy, no grouping, no scannable
   metadata.
5. **Duplicate text risk.** Data check: `Long Description` frequently equals
   `One-Sentence Short Description` (e.g., Agent Decker) — the page then shows
   the same sentence twice (hero lead + Overview).
6. **Report dead link is a `btn danger`** sitting next to Download — an admin
   utility rendered as a primary-row action.
7. **Components are `dt/dd` blobs** ("50+ cards, 2 types of…" as one paragraph).

What's already right: the `?id=` deep-link scheme, the `pnp:game-loaded` event
contract vote.js depends on, the mailto dead-link report with prefilled body,
the not-found state, and the fact that details.js **already loads the entire
games.csv client-side** (relevant for phase 2).

---

## 3. Design principles (inherited)

- Gonzhome PnP Design Standard: flat fills, opaque surfaces, mono/tabular
  numerals, `--star` for rating gold, no gradients/glows/hover-lift, radii
  12/9/8/7 (pills only for chips/toggles).
- Anti-cliché contract (`ui-update-plan.md` §3) verbatim: no eyebrows, no
  marketing hero, no stat-counter cards, no emoji in UI copy, no "Explore Now."
- Prominence through **scale, weight, and one functional token** — the shelf
  precedent (`rd-lg`, rank chips), not effects.
- Domain motifs allowed sparingly: crop marks, dashed cut-lines, mono numerals.

---

## 4. Phase 1 — Detail page UI update & polish

### 4.1 Hero: poster + fact strip

Two-column hero on desktop (stacks on mobile):

- **Left: cover art as a poster** — large (≈400–440px wide), rounded, hairline
  border, `object-fit: cover` in a fixed aspect frame; the existing onerror
  removal fallback. This is the page's visual anchor; today's "wide hero thumb"
  becomes a real presence.
- **Right: identity block** —
  - Title (≈2rem, 600–700 weight, `text-wrap: balance`)
  - Byline: designer • publisher • release year (one quiet line, mono accents)
  - **Lead description** — the one-sentence short description set as prose
    (≈1.05–1.15rem, ~65ch), not a caption
  - **At-a-glance fact chips** (§4.2)
  - **Hero rating display** (§4.3)
  - Actions: Download (primary) + Alt link (secondary) — and nothing else
    (§4.8)

Mobile: cover on top (capped height), identity block below, chips wrap.

### 4.2 At-a-glance fact chips (the ask: free/paid, players, theme, mechanism)

Five quiet mono chips under the lead — the family badge language, enlarged for
the hero:

| Chip | Source column | Example |
|---|---|---|
| Cost | Free or Paid (+ Price) | `Free` / `Name your price` / `Paid · $5` |
| Players | Number of Players | `1–4 players` (pluralization fix reused) |
| Playtime | Playtime | `up to 20 min` (formatPlaytime reused) |
| Theme | Theme | `Spies / Espionage` |
| Mechanism | Main Mechanism | `Deck Building` |

- Chips are the existing `.badge` visual scaled up (mono, tabular, pill,
  `--surface-muted`), each with an `sr-only` context word for screen readers
  ("Players: 1–4").
- **Cost chip gets one semantic exception** (decision D-G2): `Free` renders with
  a `--ok` tint — "free to print" is the single biggest value signal in PnP and
  deserves a glance-hit. Paid/Name-your-price stay neutral. One functional color,
  not decoration.
- Missing values: chip omitted (not "—").
- Complexity, age, languages, crafting level, category, mode: stay in Quick
  Facts (§4.5) — the chip row is deliberately short.

### 4.3 Hero rating display

- Rated games: the shared `ratingDisplayEl` at hero scale (stars + large tabular
  score + "rating" + mono count) — same component as shelf/cards/game-summary,
  sized up like the shelf's `.rd-lg` precedent.
- Unrated games: decision D-G5 — recommended: a quiet mono line "Not yet rated —
  be the first" linking to the rating section anchor (`#ratePanel`), which also
  doubles as a rating invitation on the page itself. Alternative: show nothing.

### 4.4 Rating panel moves out of the hero

- `#ratePanel` (id preserved — `#rate` deep link and vote.js wiring depend on it)
  moves to its own section **after the content sections**, before the reserved
  slots (§4.9): "Rate this game" with the existing form, unchanged behavior.
- The hero keeps only the aggregate display (§4.3). Form fields no longer compete
  with the download button.
- Help text about name/email privacy stays (it's good, honest copy).

### 4.5 Quick Facts: grouped and styled, not a wall

Keep all 13 facts, but grouped under three plain subheads (sentence case, bold —
not letter-spaced caps) in a tighter two-column `dl` with mono values:

- **At the table** — Players, Playtime, Age Range, Gameplay Mode
- **What it is** — Theme, Main Mechanism, Secondary Mechanism, Game Category,
  Gameplay Complexity, PnP Crafting Challenge
- **Logistics** — Free or Paid (+ Price), Release Year, Languages

(Facts duplicated in hero chips still appear here — Quick Facts is the complete
record; chips are the glance layer. No data removal.)

### 4.6 Components as a list

Print Components / Other Components split on the existing multi-value separator
into a proper `ul` of short items (chips or bullets), instead of one `dt/dd`
paragraph. Empty → section omitted entirely (today it renders "—").

### 4.7 Overview prose treatment + duplicate suppression

- Long Description rendered with real prose styling (~65ch measure, comfortable
  line-height); split on blank lines into paragraphs when present.
- **Duplicate rule:** if Long Description equals (or is contained in) the short
  description, the Overview section is omitted — the hero lead already said it.
  Kills the Agent-Decker-style echo without touching data.

### 4.8 Report dead link demoted

From `btn danger` in the action row → a quiet text link at the bottom of the
content (near the back-nav), same mailto behavior. It's an admin utility, not a
user decision. (Decision D-G3 — recommendation is obvious; veto welcome.)

### 4.9 Reserved slots for phases 2–3

Page skeleton gains two empty, hidden sections in final position:

- `#relatedSection` ("You might also like") — between content and rating panel
- `#commentsSection` — after the rating panel

Phase 1 builds the skeleton (hidden); phases 2–3 fill them. One restructure of
the page, not three.

### 4.10 What must NOT break (contracts)

- `?id=N` row-index scheme; `pnp:game-loaded` / `pnp:game-not-found` events +
  `window.__pnpGameLoadedTitle` flag (vote.js race handling).
- `#ratePanel`, `#rateForm`, `#rateStars`, `#rateDone*` ids (vote.js + deep link).
- `#rateSummary` (loadSummary target) — moves with the panel, stays inside it.
- not-found state, footer, theme bootstrap, skip link.

---

## 5. Phase 2 — Recommendations sketch ("You might also like")

### 5.1 Why client-side (the whole architecture, really)

`details.js` already fetches and parses **all 775 games** to resolve `?id=`.
Everything a recommender needs is in that array. Compute similarity in the
browser at page load: zero new endpoints, zero pipeline changes, zero ops,
instant results, works on static hosting forever. 775 games × a few facets is
microseconds of JS.

### 5.2 Signal mix (sketch)

Score every other game against the current one; recommended mix (decision D-G6):

1. **Content facets (primary).** Token-set overlap (Jaccard) on Theme, Main +
   Secondary Mechanism, Game Category, Gameplay Mode — split on the existing
   multi-value separator, lowercased. Numeric/ordinal affinity: players (range
   overlap), playtime (parsed minutes, proximity ratio), complexity (ordinal
   distance LIGHT/MEDIUM/HEAVY), age band.
2. **Curated Lists overlap (strong signal).** 152 games carry list tags
   (`IN-HAND GAMES`, `STAFF PICKS`, `20024 PNP HIDEAWAY TOP 10`…); shared-list
   Jaccard is a high-precision "this is the same shelf" signal. `spotlight.json`
   collections map to the same tags — no new data needed.
3. **Quality boost (tie-break + mild lift).** Final ranking blends similarity
   with the ratings signal already in `vote-counts.csv`: among near-ties, higher
   `avg × log(1 + votes)` wins; a game with zero votes can still rank on
   similarity alone. Result: "similar **and** good," not "similar and obscure."
   Degrades gracefully at today's 30-rated-games volume (boost barely bites;
   similarity does the work).

Explicitly **not** in v1: collaborative filtering / rating co-occurrence
("players who liked this also rated…"). That needs per-email cross-game joins in
the private Votes sheet and a new aggregate export — heavier pipeline, and the
signal is too thin at 30 rated games. Revisit when ratings mature (phase 2.5
candidate; the schema would be a co-rating stats CSV, still aggregate-only).

### 5.3 Rendering

- Section: plain `<h3>` "You might also like" (wording = decision D-G7) + a row
  of **4–6 cards reusing the shelf `.tr-card` component** (cover, title, rating
  display, players/playtime meta) — the home page's proven card, minus rank chips.
- Cards link via the same `game.html?id=` scheme.
- Hidden entirely when: fewer than 3 matches, or the current game has no usable
  facets (all-empty rows degrade to nothing, not garbage).

### 5.4 Tuning

Weights are a small const object in the module — tune by eye against real games
(a Deck Building spy game should surface other deck-builders, not coffee games).
No analytics, no A/B: this is a hobby directory; taste is the metric.

---

### 5.5 Reasons + explore facets (added 2026-12-21, Martin's ask)

Two additions on top of the locked phase-2 design, both in `js/related.js`:

1. **Per-card reason pills** *(revised same day — Martin: the "Shares…"
   sentence was wordy, clunky, ugly)*. Every match carries up to two compact
   pills (`.reason-chip` — the fact-chip family scaled to card context) under
   the title, each a bare common element: lists as stored (IN-HAND GAMES),
   mechanism (Deck Building), theme (Spies), category, player overlap (Solo /
   1 player / 1–2 players), fallback (Similar playtime / LIGHT complexity).
   Precedence unchanged (lists > mechanism > theme > category > players >
   numeric fallback); reasons are never fabricated quality claims.
2. **"Explore:" facet chips.** Below the row, chip links (reusing `.fact-chip`
   as anchors) for the current game's Main Mechanism / Theme / Game Category /
   Gameplay Mode values. Each opens the catalog pre-filtered via new read-only
   URL params (`?mechanism=` `?theme=` `?category=` `?mode=`), seeded into the
   matching filter select by `script.js` `seedFacetsFromUrl()` — the same
   session-only, URL-param pattern ratified for `?sort`/`?rated` (D6/D7).
   Stale values are ignored; seeded filters show as chips + badge count and
   Clear-all resets them like any other filter.

## 6. Phase 3 — Comments sketch (ratings infrastructure, mirrored)

### 6.1 Architecture — a clone of the ratings stack

| Ratings (today) | Comments (proposed) |
|---|---|
| `functions/api/vote.js` | `functions/api/comment.js` — same flow: honeypot → validation → Turnstile verify → per-IP KV rate limits → dup check → append to private sheet → KV dup key |
| `VOTES_KV` binding | **reused** with a `comment:` key namespace (no new binding) |
| Votes tab (private) | **Comments tab** (private, same workbook — service account already has Editor) |
| `sync-votes.yml` (aggregates → vote-counts.csv) | `sync-comments.yml` — same cron+dispatch pattern, filters `Status=approved` → `data/comments.csv` |
| vote-counts.csv (aggregates, no PII) | comments.csv (**no emails**; see PII rule) |
| `js/vote.js` + panel on game.html | `js/comments.js` + section on game.html |

**Verified: zero new secrets or env vars.** Same Turnstile widget (hostnames
already allowed), same service account JSON (`GOOGLE_SERVICE_ACCOUNT_JSON` /
`VOTES_SYNC_CREDENTIALS` — whole-workbook Editor already covers a new tab),
same `VOTES_SPREADSHEET_ID`, same KV binding. New artifacts are code + one sheet
tab + one workflow variable (`COMMENTS_SHEET_TAB`).

### 6.2 Data model + PII rule

- Comments tab columns: `Timestamp, Game Key, Game Title, Comment, Name, Email,
  Status` — `Status` ∈ pending / approved / rejected (the Votes tab already has
  this column pattern; aggregation counts confirmed-or-blank there, so comments
  sync counts **approved only**).
- `data/comments.csv` (public, synced): `Game Key, Name, Comment, Timestamp` —
  **Email never leaves the sheet**, same rule as votes. Display name + comment
  text are public *by design* once approved (that's the feature); email exists
  only for dedup/abuse.
- Identity model = decision D-G9 (recommendation below). Comment length cap
  enforced server-side (e.g., 10–1000 chars) and in the UI.

### 6.3 Moderation flow (recommendation: pre-moderated — D-G10)

1. Visitor submits (Turnstile + honeypot + rate limits pass) → row appended with
   `Status=pending`.
2. Martin glances at the Comments tab (same place he'd look for anything
   sensitive), sets `approved` / `rejected`.
3. Within ≤30 min the sync publishes approved comments to comments.csv.
4. game.html shows "Comments (N)" + list + form; a pending comment shows nothing
   publicly (the submitter sees "Thanks — your comment is awaiting moderation."
   set locally, like the ratings done-state).

Post-moderation alternative (publish immediately + report link) exists but is
the wrong default for a solo-admin hobby site: one spam wave and the comment
section is dead weight. Pre-moderation also subsumes the profanity problem.

### 6.4 Anti-spam stack + threat model

Same layered stack as ratings, tuned for chattier volume:

- Turnstile (primary bot barrier — proven in production here)
- Honeypot field (instant reject, no error shown)
- Per-IP KV rate limits: proposed 3/hour, 10/day (comments are more frequent
  than ratings; ephemeral counters, IPs never stored)
- Server-side length cap + basic validation
- Per-(email, game) dedup via KV — one comment per email per game (if D-G9 =
  name+email) — plus a per-IP daily cap across games
- Pre-moderation as the final net: anything that slips through isn't public
  until a human says so

What it doesn't stop: a determined spammer with many IPs and many emails — but
pre-moderation means none of it is ever visible. Honest threat model, same as
`voting-plan.md`.

### 6.5 Latency + the alternative

Comments appear after approval + up to 30-min sync. For a hobby directory that's
fine (and pre-moderation already means minutes-to-hours of delay regardless).
The alternative — a read endpoint fetching the sheet live per page view — is
instant-publish but slower per request, rate-limit-exposed, and adds an ops
surface; not recommended. Noted for completeness.

### 6.6 Setup checklist (the only user-only steps)

1. Add a **Comments** tab to the PnPFinder workbook (service account already has
   Editor — no sharing needed). Header row: `Timestamp, Game Key, Game Title,
   Comment, Name, Email, Status`.
2. GitHub repo variable `COMMENTS_SHEET_TAB: "Comments"` (secrets already exist).
3. That's it. No Turnstile changes, no new KV binding, no new credentials.

### 6.7 Testing

- `tests/comment-smoke.mjs` mirroring `vote-smoke.mjs` (dependency-free, mocked
  Turnstile/Google): pending append, approved-only sync filter, rate-limit 429s,
  honeypot reject, length cap, dup rejection, email-never-in-csv assertion.
- `dev-server.mjs` extended with an in-process `/api/comment` (same mock pattern).

---

## 7. Phasing

| Phase | Contents | Rough size |
|---|---|---|
| **1 — UI update & polish** ✅ | Hero poster + fact chips + hero rating; panel relocation; Quick Facts grouping; components list; overview dedupe; report demotion; reserved slots (§4) — built + browser-verified 2026-12-21, commit `5549047`, LIVE | done |
| **2 — Recommendations** ✅ | Client-side similarity module + "You might also like" row (§5) + reasons & explore chips (§5.5) — built + browser-verified 2026-12-21, commits `02c1e91` + `32e2ccd` + `6d78c58`, LIVE | done |
| **3 — Comments** ✅ | comment.js + sync-comments.yml + Comments tab (gid 200471095) + page section + smoke 23/23 (§6) — built + E2E-verified 2026-12-21, commit `019729c` + docs `0d7b8ca`, LIVE (function probe + workflow registration verified) | done |

Each phase: implement → verify (light/dark, 1440/390, smoke) → commit locally →
push only on explicit go-ahead. Phase 1 starts with a design mockup review
(the D1-style pattern) before code.

---

## 8. Open decisions (to lock one at a time)

| # | Decision | Recommendation | Alternatives / consequences |
|---|---|---|---|
| D-G1 | Hero layout | **DECIDED:** poster-left / identity-right on desktop, stacked on mobile | Content-left; or fully stacked (today's shape, restyled) — weaker "showcase" feel |
| D-G2 | Cost chip tint | **DECIDED:** `Free` gets `--ok` tint; paid stays neutral | All-neutral chips — flatter, but loses the PnP value-signal |
| D-G3 | Report dead link | **DECIDED:** demote to quiet bottom text link | Keep as button (status quo) |
| D-G4 | Rating panel position | **DECIDED:** own section after content, before reserved slots | Keep in hero (status quo — form competes with Download) |
| D-G5 | Unrated hero treatment | **DECIDED:** "Not yet rated — be the first" quiet line → `#ratePanel` | Show nothing until rated |
| D-G6 | Recommendation signals | **DECIDED:** content facets + curated-lists overlap + ratings boost, all client-side | Facets only (simpler, ignores curation); or wait for co-rating stats (thinner signal today) |
| D-G7 | Recommendations heading | **DECIDED:** "You might also like" | "If you like this game…"; "More like this" |
| D-G9 | Comment identity | **DECIDED:** name (public) + email (private) like ratings; one per email per game | Name only (less friction, weaker dedup); fully anonymous (most friction-free, spam carries entirely on moderation) |
| D-G10 | Moderation | **DECIDED:** pre-moderated via Status column (≤30-min publish after approval) | Post-moderated + report link (instant, riskier) |

(D-G8 reserved/unused — numbering kept stable with the home-page plan's style.)

---

## 9. Explicitly out of scope

- Comment threads/replies, reactions, editing/deleting own comments.
- Email notifications for new comments or new ratings.
- Co-rating / collaborative-filtering recommendations (phase 2.5 candidate once
  ratings mature).
- Live-publish comments endpoint (latency tradeoff noted in §6.5).
- Any change to the games sheet, sync workflows for games data, or the `?id=` scheme.
- Detail-page header/tagline changes.

## 10. Phase 1 verification notes (2026-12-21, local dev server + browser)

- Agent Decker (id=0, rated): poster art renders; chips Cost: Free (tinted) /
  1 player / up to 90 min / Spies / Espionage / Deck Building (sr-only cost
  prefix); hero rating 5.0 (2 votes) via the shared component at rd-hero scale;
  byline includes release year; Overview hidden (Long == Short dedupe); Quick
  Facts in three groups; components as pills (50+ cards / 2 tracker cubes);
  related + comments slots hidden; rate panel visible (vote.js contract intact);
  report link in back-nav, danger button gone from the hero.
- Quests Over Coffee (id=1, unrated): "Not yet rated — be the first →" →
  #ratePanel; neutral "Name your price" chip (no tint).
- Village Builder (id=2): empty Other Components wrapper hidden.
- Star picker works after the panel relocation (4 filled, aria-label updates).
- Not-found state intact; index regression clean (shelf 6 cards, toolbar).
- Light/dark/390px verified; hero stacks to one column at 390; vote-smoke 22/22.
- **LCP fix found during verification:** the poster shipped `loading="lazy"` —
  the hero is the page's LCP element and above the fold, and lazy's intersection
  gating delayed (or, in throttled tabs, prevented) the decode. Switched to
  eager; art then rendered reliably. The same URL loaded in 4s in a plain tab,
  confirming the hotlink itself was never the issue.
- Process note: the renderDetail replacement first failed on a single trailing
  comma (hand-retyped old text vs. file). Re-extracting the exact region from
  the file and re-applying worked. Lesson: for large function replacements,
  extract the old text programmatically — don't retype it.

## 11. Phase 2 verification notes (2026-12-21, local dev server + browser)

- related-smoke.mjs: 9/9 — similarity-first ranking, self-exclusion, quality
  tie-break (with correct snake_case game keys), quality-cannot-override-
  similarity, curated-lists signal, no-facet degradation, result cap.
- Live quality spot-checks: Agent Decker (deck-building/solo) → Mini Rogue,
  Fantastic Factories, Orchard, etc.; Galdor's Grip (IN-HAND GAMES list) →
  Handy Brawl + Pocket Planet (both list-mates) plus hand-management games;
  Quests Over Coffee → card-driven games. Six cards per page, valid `?id=`
  hrefs, formatted meta lines, rating displays where votes exist.
- Covers: all `<img>` present with zero hard failures; a couple render dark in
  screenshots when the googleapis decode lags in the throttled test browser —
  same pre-existing hotlink behavior as the catalog, not a module issue.
- Phase 1 hero + index regression clean; vote-smoke 22/22.
- Test-fixture note: the first smoke run failed the tie-break check because the
  fixture used space-separated Map keys while `gameKeyOf` emits snake_case —
  fixture bug, fixed; the compute was correct throughout.

## 12. §5.5 verification notes (2026-12-21)

- related-smoke 15/15: reason presence/capping, list-reason precedence,
  numeric-only fallback, "1 player" grammar, plus the fixture-harness fix
  below. vote-smoke 22/22.
- Browser: Galdor's Grip cards all read "Shares IN-HAND GAMES · Hand
  Management"; Agent Decker cards read "Shares 2024 PNP HIDEAWAY TOP 10 ·
  solo" with the one 1–2-player match correctly reading "1 player". Explore
  chips link to /?mechanism=… /?theme=…; clicking "Deck Building" lands on
  the catalog with the select seeded, chip + badge shown, 27 games, Agent
  Decker first. Direct /?theme=Adventure seeds likewise; ?sort/?rated
  regression clean.
- Grammar bug found and fixed in-browser before commit: the player-overlap
  reason said "1 players" for solo-current vs 1–2-candidate; now singular.
- **Harness bug worth remembering:** related-smoke's `mk(i, o)` helper was
  `({ _idx: i, ...o })` — fixtures spreading `spy` (whose own `_idx` is 0)
  clobbered the intended index, so solo fixtures silently skipped each other
  as "self". The new grammar check exposed it (the old "capped results" check
  had been passing vacuously for the same reason). Fixed: `_idx` last. The
  production module was never affected.

## 13. §5.5 revision — reason pills (2026-12-21, commit `6d78c58`)

Martin on the first reason render: *"the 'shares....' text is wordy and
clunky and looks ugly. perhaps pills to show elements in common."* Shipped:

- Reasons render as `.reason-chip` pills (max two, flex-wrap), fragments
  stripped of the "Shares"/"+N" wrappers; generated phrases tag-cased
  ("Solo", "Similar playtime"), stored names kept as-is (IN-HAND GAMES).
- **Bug caught pre-commit:** the first `.reason-chip` used `var(--border)` —
  a token that does not exist in this codebase (the chip family uses
  `--panel-border` / `--surface-muted` / `--text-secondary`). An invalid var
  inside a shorthand silently zeroes the whole border; computed-style probe
  caught it (`border: 0px none` while `border-radius` survived — the tell).
  Fixed to the proven family tokens; pills now measure identical to explore
  chips.
- **`32e2ccd` shipped §5.5 JS without its CSS** — the append block was
  defined but no edit entry targeted style.css, so the file never appeared
  in the batch output (skill pitfall #8, caught by grepping for the
  selectors). `6d78c58` lands the full §5.5 CSS block.
- **Alignment:** `.tr-title` is line-clamped to 2 but had no min-height, so
  1-line titles sat higher than 2-line ones. Added `.related-row .tr-title
  { min-height: 2.5em }` — scoped, live shelf untouched. Verified by
  measurement: all title heights 44px, all pill-row tops equal.
- related-smoke 16/16 (added "Solo" tag-casing check); vote-smoke 22/22;
  style.css v=20261220.8.

## 14. Phase 3 verification notes (2026-12-21, local dev server + browser)

- comments-smoke.mjs: 23/23 — happy path (7-col pending row + KV dup key),
  duplicate 409, honeypot, length bounds (9/10/1001 chars), bad email/name,
  Turnstile fail 403, unknown game 400, 3/hour IP rate limit (4th -> 429),
  KV namespace isolation (comment:/cmt-ip: never collide with vote keys),
  dev mode, missing env 500. vote-smoke 22/22, related-smoke 16/16.
- Comments tab verified via Sheets API before building: header row exactly
  Timestamp / Game Key / Game Title / Comment / Name / Email / Status.
- E2E (dev server, mocked Turnstile/Google/GitHub): section renders
  "Comments (2)" with fixture comments (name + date meta + text); form
  submits end-to-end — appended row confirmed in tests/last-append.json with
  Status=pending; done-state "Thanks — your comment is awaiting moderation."
  shows; rating panel, related row, hero chips regression-clean.
- Vision QA (dark + light): comment list + form consistent with the rating
  panel; no overflow or misalignment.
- Fixture comments.csv reverted to header-only before commit (no fake content
  ships). data/comments.csv committed header-only; the first sync run
  populates it once a comment is approved.
- Redaction trap (hit twice): tool output redacts PEM-looking strings;
  copying the redacted text into new files produced (1) a corrupted regex in
  comment.js and (2) a literal placeholder fixture in the smoke test — both
  surfaced as smoke failures, both fixed by line surgery (correct
  armor-stripping regex; fixture regenerated from the test's RSA keypair).
  Lesson: when code you're mirroring contained a redacted secret, reconstruct
  it from a generator — never from the redacted display.
- Zero new Cloudflare secrets/env/bindings (as planned §6.1): comment.js
  reuses TURNSTILE_SECRET_KEY, GOOGLE_SERVICE_ACCOUNT_JSON,
  VOTES_SPREADSHEET_ID, VOTES_KV. The workflow reuses
  VOTES_SYNC_CREDENTIALS + VOTES_SPREADSHEET_ID; COMMENTS_SHEET_TAB is
  optional (workflow defaults to "Comments").

## 15. Comments follow-ups (2026-12-21, commit `22f9b49`)

Martin's bug report + discovery asks after the first live comment:

- **Done-state fix:** the "awaiting moderation" banner outlived the comment's
  approval (dumb localStorage flag). `comments.js` now hashes the submitted
  text (sha256, never the text itself) and matches it against published
  comments on load: live → form hidden, no banner; pending → awaiting banner;
  legacy timestamp values → neutral always-true message. Four scenarios
  verified in-browser (test hashes via hashlib — identical to crypto.subtle).
- **"Has comments" toolbar toggle** (`#chipHasComments`): same treatment as
  the rating toggles (always-visible, `aria-pressed`, outside chips/badge);
  `hasCommentsOnly` checked in `rowMatchesFilters`, reset by Clear-all.
- **Comment badge** on cards AND list rows: `commentBadge()` in the shared
  meta row — speech-bubble + count, aria-label "N comments" (singular
  aware). Vision QA: monochrome glyph, consistent with the other pills.
- **"Most commented" sort** (`#sortBy` option + `SORT_LABELS`): count desc,
  ties alphabetical; `?sort=most-commented` seeds via the existing URL-param
  path. Verified: 3 > 2 > 1 order + meta label.
- `script.js` `loadCommentCounts()` fetches `data/comments.csv` alongside
  vote-counts (non-fatal; header-only CSV = no badges anywhere).
- Fixture comments.csv (village_builder ×3 / agent_decker ×2 /
  quests_over_coffee ×1) reverted to header-only before commit. Smokes:
  23/22/16. No CSS changes → no stylesheet bump.
