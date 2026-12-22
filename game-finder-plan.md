# Game Finder — filter fixes + interactive recommendation concierge

Status: Phase 0+1 BUILT (filters, 2026-12-21) + Phase 2 BUILT (concierge,
2026-12-21); Phase 3 sign-off: phone pass DONE 2026-12-22 ("looks good on
phone"). Post-launch polish LIVE: voice pass (`badd9e6`) + feature-banner
prominence (`cf88969`), 2026-12-22. Verification notes:
finder E2E via headless iframe wrapper (wizard flow, deep links, skip-all,
entry points all pass); overflow sweep CLEAN at 390/640/768/900/1440 on
wizard + results views; find-smoke 51/51, gamedata-smoke 52/52 (pins
replaced by reference-agreement after the 775->776 sync drift); relax note
is unit-covered — the live catalog is too rich to trigger it naturally
(smallest 2-constraint combo = 7 games). Two related features, one shared foundation:
(1) fix the player-count and playtime filters so picking an option returns
games that actually fit it, and (2) an interactive "concierge" that asks a
short series of questions and recommends games that fit the answers.
No code until the decisions in §1 are settled.

---

## 0. Current state (verified against code + data, 2026-12-21)

### 0.1 How the filters work today

- Options come from `collectUniqueOptions()` — the distinct raw values in the
  column. Player count and playtime are `RANGEISH_FIELDS`, matched by
  `rangeMatches()`.
- `parseRangeish()` understands only `N`, `N-M`, `N+`. Matching is
  **overlap**: two ranges match if they intersect.
- Anything `parseRangeish` can't parse falls back to **substring
  containment** — this is the playtime bug (below).

### 0.2 Playtime filter — broken (verified)

Data values are almost all `"up to N minutes"` (11 distinct values total):
up to 10 (87 games), 20 (203), 30 (184), 45 (76), 60 (134), 90 (46),
120 (25), plus `120+ minutes` (16), `up to 900 minutes` (2 — genuine
15-hour epics, confirmed by Martin 2026-12-21, not a typo), `up to 70` (1),
and one empty.

`parseRangeish("up to 60 minutes")` → null (no regex matches) → fallback is
substring containment → **selecting "up to 60 minutes" returns only games
labeled exactly "up to 60 minutes": 134 games instead of every game ≤ 60
minutes: 684.** A 5× under-count; the 10/20/30/45-minute games — the ones
that most fit "up to 60" — are all missing.

### 0.3 Player-count filter — correct math, unusable options

`parseRangeish` handles the player values fine (`1`, `1-2`, `1-4`, `2+`,
`3+`, `1-100`, …) and overlap-matching them against a query range is
containment-correct. The problem is the **option list**: it's the raw values,
sorted — "1", "1-2", "1-4", "1-5", "1-6", "1-7", "1-10", "1-100", "2", "2+",
"3+" — and the options overlap each other:

- Pick "1-2" → matches every range intersecting [1,2] → ~750 games,
  including "1-100" games and "2+" games. Feels broken.
- Pick "2" → the 462 games that contain 2 (correct!) — but the option sits
  in a list of overlapping ranges, so users can't tell what they'll get, and
  "1-100" (61 games) surfaces under every count.

There is no clean "N players" option anywhere in the list. That's the
"doesn't get that exact player count" feeling.

### 0.4 Verified expected counts (python over data/games.csv, 775 rows)

| Filter                | Correct result | Current result     |
|-----------------------|----------------|--------------------|
| contains 1 player     | 586            | 586 (via "1")      |
| contains 2 players    | 462            | 462 (via "2")      |
| contains 3 players    | 349            | 349 (via "3")      |
| contains 4 players    | 342            | 342 (via "4")      |
| up to 30 min          | 474            | ~184 (exact only)  |
| up to 60 min          | 684            | 134 (exact only)   |
| up to 90 min          | 731            | 46 (exact only)    |
| 120+ min              | 16             | 16 (exact match)   |

### 0.5 Other category distributions (for the concierge questions)

- Complexity: LIGHT 273, LIGHT-MEDIUM 319, MEDIUM 155, MEDIUM-HEAVY 24, HEAVY 4
- Mode: Solo 199, Competitive 160, Solo/Competitive 141, Solo/Cooperative 47,
  Cooperative 21, **empty 207**
- Free/Paid: Free 448, Paid 293, Name your price 34
- Top themes: Animals 84, Nature 84, Sci-Fi 83, Fantasy 77, Historical 45,
  Abstract 40, War 37, Dungeon Crawl 35, Horror 28, Supernatural 28,
  City Building 26
- Top mechanisms: Flip & Write/Roll & Write 149, Dice Rolling 140, Hand
  Management 108, Card Play 94, Tile Placement 55, Set Collection 54, Push
  Your Luck 52, Grid Movement 49, Area Control 40, Deck Building 37,
  Puzzle Solving 37, Worker Placement 31

---

## 1. Decisions

### D-F1 — Player-count filter: count-based options with containment semantics

Options become player counts — **"1 player", "2 players", … "7 players",
"8+ players"** — instead of raw range values. Selecting N returns every game
whose range **contains** N ("2" → the 462 games playable with 2: "2", "1-2",
"2+", "1-4", "1-100"… all qualify, correctly). "8+" matches any range that
includes or extends past 8 (covers "2+", "1-10", "1-100").
Alternative: keep raw-value options — rejected: overlapping options are the
bug; users can't predict results.

### D-F2 — Playtime filter: curated cumulative buckets, "fits within" semantics

Options: **"up to 10 min", "up to 20", "up to 30", "up to 45", "up to 60",
"up to 90", "up to 120", "120+"** — derived from the actual data values
(the 70-min game falls under "up to 90"; the two genuine "up to 900"
15-hour epics land in "120+", which is correct for them).
Selecting "up to N" returns every game whose playtime **fits within** N
(cumulative: "up to 60" → 684 games, not 134). "120+" returns games that
don't fit "up to 120" (the 16 "120+" games + the 900-minute epics).

### D-F3 — Concierge format: one-question-at-a-time wizard

A focused, mobile-first wizard: one question per screen, big tap targets,
progress indicator ("Question 3 of 6"), **Back** and **Skip** (Skip = "Any")
on every question, ending in a results view with **Start over** / **Adjust
answers**. Alternative: single-page form — faster for power users but
overwhelming on a phone and easier to abandon; wizard is the concierge feel
Martin asked for. (A "skip to all questions" escape hatch can come later if
asked for.)

### D-F4 — Question set: six questions from the data categories

1. **Who's playing?** — Solo / 2 players / 3–4 / 5+ / Any → HARD constraint
   (player containment via the shared parser).
2. **How much time?** — Up to 30 min / up to 60 / up to 90 / 90+ / Any →
   HARD constraint (playtime fits-within).
3. **How brainy?** — Light / Medium / Heavy / Any → SOFT (complexity
   adjacency: LIGHT-MEDIUM scores partial on both Light and Medium; never
   eliminates — 319 games straddle the middle).
4. **What's the vibe?** — multi-select from top themes: Fantasy, Sci-Fi,
   Animals & Nature, Historical, Horror, War, Abstract, Dungeon Crawl, City
   Building, Sports/Other, Any → SOFT (theme-token overlap).
5. **What kind of play?** — multi-select from top mechanisms: Roll & Write
   family, Dice, Hand Management, Card Play, Tile Placement, Set Collection,
   Deck Building, Worker Placement, Puzzle, Any → SOFT (mechanism overlap).
6. **Free or paid?** — Free / Paid OK / Any → constraint. "Free" matches Free
   **and** Name-your-price games (NP is free in practice; the current
   `freePaidMatch` would exclude it — fixed in the concierge matcher).
Mode (solo/co-op/competitive) is folded in as a soft bonus rather than its
own question — Q1's "Solo" already implies solo mode, and 207 games have an
empty mode that a hard question would wrongly eliminate. Optional 7th
question (group vibe: co-op vs competitive) — **Martin's call**.

### D-F5 — Results: hard constraints + soft scoring + reason chips

- Hard filters (Q1, Q2, Q6) eliminate non-fitting games.
- Remaining games score on the soft questions: complexity adjacency, theme
  overlap, mechanism overlap (token-overlap, same family as related.js's
  Jaccard), solo-mode bonus when relevant, with the bounded quality factor
  (avg × log-votes, related.js pattern) as tie-breaker — never a gate.
- Top **12** results as ranked cards (reuse `.tr-card` + `.reason-chip`
  visuals from related games) with per-game reason chips naming what matched
  ("2 players · up to 60 min · Fantasy · Deck Building").
- Thin-results relaxation: if hard filters leave < 3 games, show the closest
  soft-scored matches with a plain note ("Nothing matches all your picks —
  these are the closest."). Never an empty page.

### D-F6 — Entry points

Home-page CTA below the top-rated shelf ("Not sure what to play? Answer six
quick questions →") + a **"Find"** nav pill + footer link. Quiet, no popup,
no email capture — consistent with the site's no-cliché rule.

### D-F7 — URL and shareability

Page at **/find.html** (consistent with tutorials/spotlight .html pages; the
pretty-URL generator stays game-only). Results deep-link via `?q=` — encoded
answers (e.g. `?q=2,60,light,fantasy,deckbuilding,free`) restore the wizard
state and results, so a recommendation list can be shared/pasted like a game
page.

---

## 2. Shared foundation — `js/gamedata.js` (Phase 0)

One small ES module (script.js is already `type="module"`, related.js already
exports — no build tooling, node tests import directly):

- `parsePlayers(str)` → `[min, max]` — handles `N`, `N-M`, `N+`, `N–M`;
  treats max ≥ 100 as ∞ ("1-100" is a genuine, common roll-&-write value
  meaning any player count — confirmed by Martin 2026-12-21 — so such games
  correctly match every player-count option).
- `parsePlaytime(str)` → `{min, max}` — `up to N minutes` → `{null, N}`;
  `N+ minutes` → `{N, null}`; tolerates outliers ("up to 900", empty).
- `playersContain(range, n)` / `playtimeFits(range, bucket)` — the matchers.
- `COMPLEXITY_ORDER` — moved here from related.js (related.js imports it;
  related-smoke must stay green — dedupe, not rewrite).
- `tests/gamedata-smoke.mjs`: every real data value + every oddity
  (`1-100`, `2+`, `up to 900`, `120+`, empty) with expected parses.

## 3. Phase 1 — filter fixes (script.js)

- **Players**: leave the raw-value option flow; `collectUniqueOptions`-style
  generation replaced with fixed count options 1–7 + "8+ players" (labels via
  the existing `formatPlayers` voice). Matcher: `playersContain`.
- **Playtime**: curated bucket options (D-F2); matcher: `playtimeFits`.
- Both flow through `activeFilters` unchanged → chips, badges, clear-all,
  deep-link params keep working with zero extra code.
- **Age Range**: audited in the same pass (also RANGEISH). Its values are
  clean open ranges ("10+") and overlap math behaves; leave as-is unless the
  audit shows mess — noted, not scheduled.
- E2E cross-check against the §0.4 table: "2 players" → 462, "up to 60 min"
  → 684, etc., read off the live result count in the browser.

## 4. Phase 2 — concierge (/find.html + js/find.js)

- Wizard screens per D-F3; questions/options per D-F4 (option lists generated
  from the top-N theme/mechanism counts so they track the data, with a stable
  curated fallback).
- Scoring per D-F5; results grid reuses `.tr-card`/`.reason-chip` CSS (new
  CSS is a responsive grid wrapper + wizard chrome only — design-standard
  tokens, no hover-lift, forced-colors focus fallback).
- `?q=` deep link per D-F7 (parse on load → restore answers + results view).
- Entry points per D-F6 (CTA + nav pill + footer).
- **Responsive from day one** (today's lesson): built mobile-first, verified
  with the iframe-probe sweep at 390/640/768/900/1440 + phone check on
  Martin's device.
- Accessibility: real radio/checkbox semantics or ARIA options, keyboard
  navigation, focus moves to each question's heading, skip link.

## 5. Verification plan

1. `gamedata-smoke.mjs` — parser fixtures (all real values + oddities).
2. Filter E2E — browser: pick "2 players" → 462; "up to 60 min" → 684;
   chips/clear-all/deep-link regression.
3. Concierge fixture smoke — `find-smoke.mjs`: answer sets → expected
   eliminations + ranking order on fixture rows (pure scoring function).
4. Browser E2E — full wizard flow, skip-all (graceful: no hard filters →
   soft-scored catalog), deep-link restore, empty-results relaxation note.
5. Probe sweep 390→1440 on /find.html + regression on index/game pages.
6. Martin's phone + tablet pass (the real judge).

## 6. Data notes (verified real — Martin, 2026-12-21)

- `up to 900 minutes` ×2 — **genuine** 15-hour epics, not typos. They land
  in the "120+" bucket, which is correct for them.
- `1-100` ×61 — **genuine and common** among roll-&-write games (any player
  count). The parser treats it as "any": such games match every player-count
  option, correctly. Optional display polish (NOT scheduled, Martin's call):
  cards could render "1-100 players" as "Any players" without touching the
  data.
- Empty `Playtime` ×1, empty `Gameplay Mode` ×207 — the concierge treats
  empty mode as neutral (never eliminates); the one empty playtime simply
  matches no time bucket.
- Duplicate "The Promise" rows (noted earlier) — still worth a dedupe.

## 7. Non-goals

- No backend, accounts, email capture, or ML — scoring is transparent rules.
- pnpfinder-beta untouched.
- related.js scoring logic untouched except the COMPLEXITY_ORDER import.
- Age Range filter deferred unless the Phase-1 audit shows it's broken.

## 8. Phasing

- **Phase 0+1** (small): gamedata.js + filter fixes + smokes + E2E counts.
- **Phase 2** (medium): concierge page, wizard, scoring, deep links, entry
  points, full verification.
- **Phase 3**: polish + docs + phone/tablet sign-off.