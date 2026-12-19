# Voting Plan — PnPFinder Lite

**Status:** IMPLEMENTED & LIVE — phase 1 shipped 2026-12-16/19 (voting API, sync,
filter, prominent display, Top-rated sort). Phase 2 items tracked in `PENDING-TASKS.md`.
**Date:** 2026-12-16 (decisions) · 2026-12-19 (live)
**Feature:** No-login **1–5 star rating** on games, with real name + email recorded, one submission per person per game, fraud-resistant against autonomous agents.

---

## 1. Goals / non-goals

**Goals**

- Visitors can vote for their favorite PnP games without an account.
- Each vote records the voter's **real name and real email address**.
- **One vote per person per game** — the core anti-fraud rule.
- Votes survive in a store Martin can see and moderate (Google Sheets, per his preference).
- Aggregate results surface on the site (average rating + vote count, and a "top rated" sort).

**Non-goals (v1)**

- User accounts / passwords / OAuth.
- Public display of voter identities (names/emails are for integrity + moderation only, never rendered on the site).
- Comments, reviews text, or moderation queue UI beyond the raw sheet.
- Real-time vote counters (30-minute freshness is fine for a directory).

---

## 2. Reality check: how data flows today

Important corrections to the current mental model — they change where votes should live:

1. **Submissions do not go to Google Sheets.** `submit.html` POSTs to `/api/submit`
   (Cloudflare Pages Function, `functions/api/submit.js`), which appends the new row
   **directly to `data/games.csv` in the repo** via the GitHub Contents API (using
   `GITHUB_TOKEN`), and commits images to `uploads/`.
   **Corrected 2026-12-18 (Martin):** this in-site form is orphaned legacy — nothing
   links to `submit.html`. The real submission pipeline is the nav's Google Form →
   "Game Submissions" tab → manual processing → main games sheet → 30-min sync.
   See `PENDING-TASKS.md` for the corrected model.

2. **Google Sheets is the upstream master for the catalog.** Four GitHub Actions
   (`sync-games.yml`, `submit-tutorial.yml`, `submit-resource.yml`,
   `sync-crowdfunding.yml`) fetch the sheet's *published-to-web* CSV every 30 minutes
   and **replace** `data/*.csv` wholesale. Repo-side rows that aren't in the sheet get
   overwritten on the next sync — this is the known "bridge until sheet corrected"
   situation from the recent image-fix commits.

3. **Consequences for voting:**
   - **No PII may live in the repo.** The site is static-served; every file in the repo
     (including `data/votes.csv`) is publicly downloadable by anyone who guesses the
     path. Real names + emails in a repo CSV = a public leak. This rules out the
     submit.js append-to-repo pattern for votes.
   - **`data/games.csv` is not a stable store** for vote references anyway (it is
     rewritten every 30 min from the sheet).
   - A **private Google Sheet** (never published to the web) is actually the right PII
     store — it validates the original instinct — with only *aggregate counts* flowing
     into the repo/site.

4. **Game identity is shaky.** `game.html?id=N` uses the row index of `games.csv`;
   row positions shift whenever the sheet changes. Votes must be keyed on something
   stable (see §4.3).

---

## 3. Recommended architecture

```
Voter (browser)
  │  name + email + 1–5 stars + game  (+ Cloudflare Turnstile token)
  ▼
POST /api/vote                      ← new Cloudflare Pages Function
  │  1. verify Turnstile token
  │  2. validate email/name, honeypot check, payload cap
  │  3. duplicate check: KV index (email-hash + game-key)  ── reject if exists
  │  4. append row to private "Votes" Google Sheet (service account)
  │  5. write KV index entry
  ▼
Private Votes sheet (PII: name, email, game, timestamp)   ← Martin's moderation surface
  │
  ▼  new GitHub Action `sync-votes.yml` (every 30 min, like the other syncs)
     reads sheet via service-account secret → aggregates per game
  ▼
data/vote-counts.csv (repo; AGGREGATES ONLY, no PII)
  │
  ▼
Site reads vote-counts.csv → star badges on cards, "4.3 ★ (27)" on game page, top-rated sort
```

**Why these pieces:**

- **Cloudflare Pages Function for writes** — reuses the backend that already exists
  (`/api/submit`), and Cloudflare gives us the two things an unauthenticated system
  needs: **Turnstile** (free CAPTCHA — the primary barrier against autonomous agents)
  and **real client IPs** (`CF-Connecting-IP`) for rate limiting.
- **Private sheet, not repo CSV, for PII** — the sheet is the only store in this
  ecosystem that is private by default. Martin sees every vote live in Sheets; he can
  delete rows anytime (aggregates recompute on the next sync).
- **Service-account access instead of "publish to web"** — the existing sync workflows
  read *published* sheet CSVs. That model cannot be used for votes (publishing would
  expose emails publicly). Instead the Function and the new Action authenticate with a
  Google service account (a dedicated Google identity shared only with the Votes
  sheet). Slightly more setup than the public-CSV trick, but it's the only way to keep
  PII private.
- **Aggregate CSV for reads** — matches the site's existing data-driven pattern
  (cards/filters/sort all read static CSVs). No runtime API dependency, works with
  Pages caching. A live-count endpoint can be added later if 30-min staleness ever
  matters.

### 3.1 Required new infrastructure (checklist)

| What | Where | Notes |
|---|---|---|
| Cloudflare Turnstile site + secret keys | Cloudflare dashboard (free) | Site key in the vote form; secret key in Pages env |
| Google service account + JSON key | Google Cloud console (free) | Shared with the Votes sheet as Editor; JSON stored as Pages env secret + repo Actions secret |
| Private "Votes" sheet | Martin's Google Sheets | Same spreadsheet as the games sheet (new tab) or its own file — **never published** |
| Pages env vars | Cloudflare Pages settings | `TURNSTILE_SECRET_KEY`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `VOTES_SHEET_ID` |
| Repo secret | GitHub → repo settings | `VOTES_SYNC_CREDENTIALS` (same service-account JSON) for the sync Action |
| KV namespace (optional but recommended) | Cloudflare Pages | Fast duplicate-check index; see §5.2 |

No new domains, no DNS changes, no paid services — unless email verification is
adopted (§6.4), which does need a sending provider.

---

## 4. Data model

### 4.1 Votes sheet (private — one tab, e.g. "Votes")

| Column | Example | Notes |
|---|---|---|
| `Timestamp` | 2026-12-16T15:04:05Z | ISO 8601 UTC, set by the Function |
| `Game Key*** | `he_who_watches_with_no_eyes` | stable game identifier, §4.3 |
| `Game Title` | He Who Watches With No Eyes | human-readable, for Martin's scanning |
| `Rating` | 4 | **1–5 integer stars** (decision 1), required |
| `Name` | Jane Doe | real name, required |
| `Email` | jane@example.com | real email, required; verified format, lowercased |
| `Status` | confirmed | At launch (verification off, decision 3) rows are written `confirmed` directly; Martin can set `revoked` to remove a fraudulent vote. When verification is enabled in phase 2, new rows start `pending` and flip to `confirmed` after the emailed code is entered. |
| `Source` | web | reserved for future channels |

Placement (decision 2): the Votes tab lives **inside the existing games spreadsheet**.
Google's "Publish to web" is per-sheet (gid-scoped), so a private tab in the same
workbook is not exposed by the published games tab — but never publish the Votes tab
itself, and the sync Action reads it via the service account, not the public URL.

Rules: the Function **appends only** (no edits, no deletes) — moderation is done by
Martin setting `Status` in the sheet. Aggregation counts only `confirmed` (or rows
with empty Status when verification is off).

### 4.2 `data/vote-counts.csv` (repo — aggregates only)

```csv
Game Key,Votes,Avg Rating,Last Vote
he_who_watches_with_no_eyes,42,4.3,2026-12-16T15:04:05Z
```

- Produced by `sync-votes.yml` every 30 min (same shape as the existing sync
  workflows: fetch → normalize → diff → commit only on change).
- Contains **no voter data** — safe to serve publicly.
- `Avg Rating` = mean of `Rating` over counted rows, rounded to one decimal.
- Join key for the site is `Game Key` (§4.3).

### 4.3 Stable game identity (prerequisite decision)

Votes outlive page loads; `id=N` row indices do not survive sheet edits. Options:

- **A (recommended, cheap): normalized `Game Title` as the key.** Lowercase, trim,
  collapse whitespace/punctuation. Works today with zero sheet changes; breaks only
  if a game is renamed in the sheet (rare; Martin can add an alias row or re-point).
- **B (cleaner, more work): add a `Game ID` column** to the games sheet (stable slug
  per row, filled once). Fixes `game.html?id=N` fragility site-wide too, but requires
  backfilling 775 rows and updating the sync workflow's canonical header.

Plan assumes **A** for v1 with **B** noted as a future improvement.

---

## 5. The one-vote-per-game rule (enforcement stack)

No-login systems can't prove identity cryptographically — they can only raise the
cost of fraud and enforce uniqueness server-side. Layered:

### 5.1 Cloudflare Turnstile (primary anti-agent barrier)

Free, privacy-friendly CAPTCHA embedded in the vote form. The Function verifies the
token server-side on every vote. This is the single most effective layer against the
threat named — scripted/autonomous voting: headless bots can't solve it for free,
and unlike reCAPTCHA it doesn't require Google consent flows. Visible friction is one
checkbox-click for humans.

### 5.2 Server-side uniqueness: one row per (email, game)

- **KV index** (recommended): on a successful vote, write
  `vote:<sha256(lowercased-email)>:<gameKey>` → timestamp. Before accepting a vote,
  look up the same key; if present → reject with "This email has already voted for
  this game." KV reads are single-digit ms; no sheet read needed per vote.
  - Caveat: KV writes are eventually consistent globally (usually <1s). Two
    simultaneous votes from the same email could slip through both — acceptable at
    this scale, and the aggregation step (§5.5) dedupes anyway.
- **Sheet-read fallback** (no-KV mode): list the Votes sheet via the API and scan for
  the pair. Fine up to a few thousand rows; gets slower as votes accumulate. KV is
  the better default; the fallback keeps the design viable if KV is declined.
- Email is the identity anchor (no login ⇒ no stronger identifier is available).
  Lowercase + trim before hashing so `Jane@X.com` ≠ `jane@x.com` exploits don't
  create double votes… or rather, don't let case games *create* fake new voters —
  normalization makes trivial casing variants count as the same voter.

### 5.3 Per-IP rate limiting

Cloudflare sees `CF-Connecting-IP`. Two enforcement points:

- **Function-level** (simple, ships with the feature): KV counter
  `ip:<ip>:<hour>` — max **5 votes/IP/hour** and **20 votes/IP/day** (tunable).
  Reject with 429. Catches one script hammering many games from one machine.
- **Cloudflare WAF rate-limit rule** (optional, dashboard config, no code): same
  effect at the edge, survives Function deploys.

IP is **not stored** in the sheet (privacy); counters are ephemeral KV entries with
TTLs. Note honestly: IPs behind NAT (families, schools, CGNAT) share a budget — the
limits above are set generously for that reason.

### 5.4 Cheap spam gates (reuse existing patterns)

- **Honeypot field** (`website`, hidden) — submit.js already does this; same trick.
- **Payload cap** (e.g. 4 KB JSON) and strict field validation (email regex, name
  2–80 chars, game key must exist in the current games data — reject votes for
  unknown/retired games).
- **`type="button"`/semantic markup** per the design standard so the form is
  keyboard/screen-reader usable (legitimate voters matter more than blockers).

### 5.5 Aggregation-time dedupe (final safety net)

`sync-votes.yml` counts **distinct (email, game-key) pairs** per game (earliest
timestamp wins), not raw row count. Even if §5.2 ever lets a duplicate through,
public counts stay correct; duplicates simply never inflate anything.

### 5.6 Honest threat model

| Threat | Defeated by |
|---|---|
| Scripted agents auto-voting one game (the named threat) | Turnstile + IP limits + payload caps |
| One person re-voting same game from same browser | Server-side (email, game) uniqueness |
| One person with several personal emails voting same game | Not defeated — and arguably legitimate ("one vote per person" can't see personhood without accounts). IP limits slow it. |
| Organized fraud: pool of disposable emails + manual CAPTCHA solving | Partially: each voter still = 1 email + 1 solve + 1 vote per game; IP limits; Martin can audit the sheet (same email domain patterns, burst timestamps) and set `Status=revoked`. Perfect defense is impossible without accounts — this stack makes fraud cost more than it's worth for a hobby directory. |

If abuse ever materializes, the escalation path is email verification (§6.4) —
it converts "typed any email" into "controls the mailbox," which kills disposable-email
fraud at its root.

---

## 6. Voting model & UX

### 6.1 Vote shape — DECIDED: 1–5 star rating

One submission per (email, game); the submission carries a **1–5 integer star
rating**. Aggregate = average + count (`vote-counts.csv`, §4.2). Duplicate
submissions are rejected (no rating changes in v1 — a changed mind means Martin
sets `Status=revoked` and the voter submits again).

Consequences accepted with this choice:

- **UI:** a star picker (5 buttons, keyboard-accessible, `aria-pressed`/radio
  semantics per the design standard) instead of a single button.
- **Display:** `4.3 ★ (27)` style readouts — mono/tabular per §4 of the standard.
- **Thin-data noise:** a game with one 5-star vote shows 5.0. Mitigations, in order
  of preference: (a) the "Top rated" sort requires a minimum vote count to rank —
  **launched at 1** (2026-12-19) so the sort works from the first vote; raise the
  constant in `script.js` if noise appears; (b) card badges always show the count
  next to the average so thin data is visible; (c) a Bayesian/damped average can
  replace the plain mean later without schema changes if noise becomes a problem.

### 6.2 Where voting appears

- **`game.html` (primary):** a rating panel under the actions row —
  `Rate this game` + 5-star picker → name + email + Turnstile + submit.
  On success: "Thanks — rating recorded." On duplicate: "This email has already
  rated this game." (No account needed to check — the server just answers.)
- **Cards (index/list):** a quiet mono badge `4.3 ★ (27)` from `vote-counts.csv`
  (hidden when 0 votes), matching the existing badge style — average and count
  always shown together so thin data is visible.
- **Sort option:** "Top rated" added to the sort dropdown (client-side join with
  `vote-counts.csv`, same as other filters); games below the 3-vote minimum are
  ranked last (§6.1).
- **Rated-state convenience:** after a successful submission, store the game key in
  `localStorage` so the picker shows "Rated ✓" on that browser. **UX only, never
  security** — clearing storage doesn't grant a second submission because §5.2 is
  server-side.

### 6.3 Consent + privacy copy (on the form)

> Your name and email are recorded with your vote so each person can vote once per
> game. They're visible only to the site owner, never published, and used only for
> vote integrity. One vote per game, per person.

- No PII in the repo, in page source, or in any public CSV (§2.3).
- Votes sheet stays private; sharing it = sharing emails (flag if Martin ever
  collaborates on the sheet).
- `mailto`/footer already exposes help@pnpfinder.com for deletion requests —
  fine as the v1 "right to be forgotten" path (Martin deletes the row; aggregates
  recompute).

### 6.4 Email verification — DECIDED: phase 2 (deferred)

"Real email" is currently **self-reported**. To make it *proven*:

- Flow: vote → sheet row `Status=pending` + 6-digit code emailed → voter enters code
  → Function flips row to `confirmed` (KV holds the pending code, TTL 24h).
- Requires a mail-sending provider. Options, cheapest-first:
  1. **Google Apps Script** sending via Martin's Gmail — free, no DNS, but ~100
     mails/day cap and mails look personal; fine for low volume.
  2. **Resend / MailChannels** — free tiers, professional `votes@pnpfinder.com`,
     needs SPF/DKIM DNS records on pnpfinder.com.
- Cost of skipping: voters can type fake emails — but they've still passed Turnstile
  and are bound by the one-vote rule; the sheet shows which emails look fabricated.
  **Recommendation: launch without verification, enable it if the sheet shows abuse.**

---

## 7. Implementation phases (for sign-off, not started)

**Phase 1 — MVP rating + counts (~1 session)**
1. Create the private Votes tab in the games spreadsheet; Google service account +
   share it with the tab (decision 2/5).
2. `functions/api/vote.js`: Turnstile verify → validate (rating 1–5, email, name) →
   honeypot → KV dup + IP limits (5/hr, 20/day — decision 4) → append to sheet with
   `Rating` + `Status=confirmed` → KV write.
3. Turnstile site key + star-picker form component (new `js/vote.js` + panel in
   `game.html`, design-standard styling, accessible star buttons).
4. `sync-votes.yml` Action: service-account read → dedupe (email, game-key) →
   commit `data/vote-counts.csv` with `Votes` + `Avg Rating` (diff-gated, like
   existing syncs).
5. Site integration: `4.3 ★ (27)` badge on cards, rating readout on game page,
   "Top rated" sort (3-vote minimum to rank).
6. Env/secrets wiring + a smoke test (rate the same game twice with one email →
   second rejected; distinct emails → average moves correctly; revoked row drops
   out of the aggregate on next sync).

**Phase 2 — hardening & polish (when wanted)**
7. Email verification flow (§6.4) + mail provider decision.
8. Optional WAF rate-limit rule in the Cloudflare dashboard.
9. Stable `Game ID` column (§4.3 option B) if/when the games sheet gets refactored.
10. Bayesian/damped average if thin-data noise becomes a problem (§6.1).

---

## 8. Decisions — locked 2026-12-16

1. **Vote shape:** 1–5 star rating; aggregate = average + count. No rating changes
   in v1 (revoke + resubmit to change).
2. **Sheet layout:** new Votes tab inside the existing games spreadsheet (never
   publish that tab; sync reads it via service account).
3. **Email verification:** deferred to phase 2; launch self-reported emails behind
   Turnstile + one-per-game rule; revisit if the sheet shows abuse.
4. **Rate limits:** 5 votes/IP/hour, 20/IP/day, ephemeral KV counters, IPs never
   stored in the sheet.
5. **Infrastructure:** service-account approach approved (Pages env secret + GitHub
   repo secret; shared only with the Votes tab).
6. **Game keying:** normalized `Game Title` for v1; `Game ID` column backfill noted
   as future work (§4.3).

---

## 9. Explicitly out of scope

- Accounts, sessions, OAuth, passwords.
- Public voter lists / leaderboards with names.
- Review text, comments, moderation dashboards.
- Migrating the existing submission flow (the repo-CSV-vs-sheet overwrite issue is
  real but separate — happy to plan that separately if wanted).