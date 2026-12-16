# PENDING TASKS — pnpfinder-lite

_Last updated: 2026-12-16. Companion docs: `voting-plan.md` (design + locked decisions), `AGENTS.md` (architecture + setup checklist)._

## 1. Rating system go-live — BLOCKING, needs Martin's dashboards

The code is complete and tested locally (commit `19cb537`). Ratings stay inert
until these one-time steps are done:

- [ ] **Create the Votes tab** in the games spreadsheet — name it `Votes`, header row exactly:
      `Timestamp,Game Key,Game Title,Rating,Name,Email,Status,Source`.
      **Never publish this tab** (voter PII). The published games tab is unaffected
      (Google publishes per-tab).
- [ ] **Cloudflare Turnstile**: create a widget (free) →
      - site key → `game.html` `<meta name="turnstile-sitekey" content="...">` (commit the change, version-bump not needed — meta only),
      - secret key → Cloudflare Pages env `TURNSTILE_SECRET_KEY`.
- [ ] **Google service account** (Google Cloud console, free):
      - create SA, enable the **Google Sheets API**, create a JSON key,
      - share the spreadsheet with the SA email as **Editor** (the Function appends),
      - JSON → Pages env `GOOGLE_SERVICE_ACCOUNT_JSON` **and** GitHub repo secret `VOTES_SYNC_CREDENTIALS`.
- [ ] **Spreadsheet ID**: from the spreadsheet URL (`docs.google.com/spreadsheets/d/<THIS-PART>/edit` —
      the published `/e/2PACX-…` URL does *not* contain it) →
      Pages env `VOTES_SPREADSHEET_ID` **and** GitHub repo secret `VOTES_SPREADSHEET_ID`.
- [ ] **KV binding**: create a KV namespace, bind it to the Pages project as `VOTES_KV`
      (required for dup-check + rate limits; without it the function falls back to a
      sheet scan for dupes and skips IP limits).
- [ ] (Optional) `VOTES_SHEET_TAB` env in Pages + `.github/workflows/sync-votes.yml`
      if the tab is not named `Votes`.

## 2. First-run verification (after §1)

- [ ] Actions tab → run `Sync vote-counts.csv` manually (`workflow_dispatch`) →
      confirm it either commits `data/vote-counts.csv` or warns cleanly (tab missing).
- [ ] Submit one real test rating on the live `game.html` → confirm the row lands in the
      Votes tab → confirm aggregates appear on the site after the next 30-min sync.
- [ ] Decide the test row's fate: delete it or set `Status=revoked` (aggregates recompute
      on the next sync either way).
- [ ] Confirm a duplicate submission (same email, same game) is rejected with
      "This email has already rated this game."

## 3. Repo state

- [x] Rating system + this file pushed to `origin/main` 2026-12-16
      (`8ad286d`, `8586a18` — rebased over the sheet-sync bot).
- Note: until §1 is done, the live site shows the rating panel (submitting returns a
  generic error) and `Sync vote-counts.csv` fails its secrets check on every 30-min
  cron run. Both are cosmetic — no user data affected, nothing activates early.

## 4. Rating phase 2 — when wanted (see `voting-plan.md` §7)

- [ ] Email verification flow (proves mailboxes; needs a mail provider decision:
      Gmail-via-Apps-Script free/~100 per day, or Resend/MailChannels with SPF/DKIM DNS).
- [ ] Optional Cloudflare WAF rate-limit rule (dashboard-only, complements the
      function-level limits).
- [ ] Stable `Game ID` column backfill in the games sheet — also fixes the fragile
      `game.html?id=N` row-index links site-wide.
- [ ] Bayesian/damped average in `sync-votes.yml` if thin-data noise (1–2-vote games
      showing 5.0) becomes a problem. Schema-ready; no client changes needed.

## 5. Known issues / accepted limitations (no action unless they bite)

- **Submission overwrite (pre-existing, unrelated to ratings):** `/api/submit` appends
  rows to `data/games.csv`, but the 30-min sheet sync replaces that file wholesale —
  submitted games vanish from the repo CSV unless ported into the sheet. Flagged in
  `voting-plan.md` §9; would need its own plan if Martin wants submissions to persist.
- **Vote keying:** votes key on normalized title (`js/gamekey.js`). Renaming a game in
  the sheet orphans its votes — manual fix: edit the `Game Key` column in the Votes tab.
  Accepted in decision 6; the `Game ID` backfill (§4) removes the caveat entirely.
- **No rating changes in v1:** a voter who changes their mind needs their row revoked
  (`Status=revoked`) and resubmits.
- **Spotlight page** cards don't show rating badges (v1 scope was index + game page).
  Small follow-up if desired: reuse the `vote-counts.csv` join in `js/spotlight.js`.