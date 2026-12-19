# PENDING TASKS — pnpfinder-lite

_Last updated: 2026-12-18, after first go-live verification pass. Companion docs: `voting-plan.md` (design + locked decisions), `AGENTS.md` (architecture)._

---

## State of the world (verified 2026-12-18)

**Two origins serve this repo — know which is which:**

| Origin | Platform | Runs `/api/*` functions? | Notes |
|---|---|---|---|
| `pnpfinder.com` | **GitHub Pages** (static only) | **NO** — POST returns 405 | DNS at Hover → 185.199.x GitHub IPs. The public face (linked from card_extractor etc.) |
| `pnpfinder-lite.pages.dev` | **Cloudflare Pages** | **YES** | Full site + working backend |

(`pnpfinder.gonzhome.us` mentioned in AGENTS.md does not resolve — stale doc.)

**Rating system status:**
- [x] Code complete and pushed (`8ad286d` + docs + `52d77d1` site key).
- [x] Cloudflare env verified: `POST https://pnpfinder-lite.pages.dev/api/vote` returns
      `{"error":"Empty request body"}` (400) — that response only occurs when
      `GOOGLE_SERVICE_ACCOUNT_JSON` + `VOTES_SPREADSHEET_ID` are set. Backend config: GOOD.
- [x] Turnstile site key `0x4AAAAAAG1bMXorj4KDTex6` wired into `game.html`, deployed to pnpfinder.com.
- [x] Votes tab + service account + KV binding: done per Martin (2026-12-17/18).
- [ ] **GitHub repo secrets: MISSING** — cron `Sync vote-counts.csv` failed 2026-12-18 01:51 UTC
      at the "Check required secrets" step.
- [x] ~~Cloudflare Pages has not deployed the site-key commit~~ **FALSE ALARM
      (corrected 2026-12-19):** the project has Cloudflare **Pretty URLs** enabled —
      `/game.html` answers 308 → `/game`, so a redirect-blind curl saw an empty body
      and looked like a stale deploy. Verified current: site key present at `/game`,
      option-B `vote.js` and corrected docs all served. No dashboard action needed.
- [x] ~~pnpfinder.com cannot run the backend at all~~ — true of the host (static, /api/*
      405s), **resolved for ratings by D1=B** (`0eb7add`): the frontend now calls the
      pages.dev API cross-origin from pnpfinder.com.
      **Corrected 2026-12-18:** game submissions are NOT affected — the live nav "Submit"
      opens a Google Form (responses → "Game Submissions" tab → Martin processes → main
      sheet → sync). No backend involved, works fine on GitHub Pages. The repo's
      `submit.html` + `/api/submit` + `uploads/` path is orphaned legacy: nothing links
      to `submit.html` (verified — zero references). Cleanup candidate, see Known issues.

---

## DECISIONS NEEDED

### D1 — Domain strategy — **DECIDED 2026-12-19: B** (implemented, `0eb7add`)

`vote.js` now calls `https://pnpfinder-lite.pages.dev/api/vote` from pnpfinder.com
(cross-origin; function allows CORS — preflight 204 + `access-control-allow-origin: *`
verified with `Origin: https://pnpfinder.com`), and same-origin `/api/vote` on
`*.pages.dev`/localhost. Deployed and verified live on pnpfinder.com.
**Option A remains the proper end state** — when it lands, the conditional in
`vote.js` reverts to the relative path automatically (pages.dev host → same-origin).

Original options, for the record:

- **A — Migrate pnpfinder.com to Cloudflare Pages** (proper end state).
  Pages project → Settings → Custom domains → add `pnpfinder.com` + `www.pnpfinder.com`;
  Cloudflare shows the DNS records to enter at Hover. If Hover can't do an apex CNAME
  (ALIAS/flattening), the fallback is moving the domain's nameservers to Cloudflare.
  One origin, everything works on the public domain. ~30 min, DNS care required.
- **B — Frontend calls the pages.dev API cross-origin** (quick fix; Hermes can implement
  in minutes once chosen). `/api/vote` already returns `Access-Control-Allow-Origin: *`,
  so a one-line endpoint change in `js/vote.js` works from pnpfinder.com. (No `submit.js`
  change needed — that form is orphaned legacy.) Downside: two origins serving the
  same site permanently.
- **C — Do nothing yet.** Ratings only work on pages.dev; the panel on pnpfinder.com
  shows but errors on submit (generic error message).

**Hermes' recommendation: B now (unblocks), A later (proper fix).** They are not mutually
exclusive — B is reversible when A lands.

### D2 — Turnstile widget hostnames (minor, verify)

In the Turnstile widget settings (`pnpfinder-rating`), confirm allowed hostnames include
`pnpfinder.com`. Add `pnpfinder-lite.pages.dev` too if you want to test there.
(`pnpfinder.gonzhome.us` — previously suggested — does not exist; harmless if listed.)

---

## TASKS — Martin (dashboard work)

- [ ] **T1 — GitHub repo secrets** (repo → Settings → Secrets and variables → Actions):
      - `VOTES_SYNC_CREDENTIALS` = entire contents of the service-account JSON file
      - `VOTES_SPREADSHEET_ID` = the spreadsheet ID (between `/d/` and `/edit`)
      Names must match exactly (case-sensitive). This is what the failed cron run needs.
- [ ] **T2 — Verify the workflow goes green:** Actions → "Sync vote-counts.csv from Votes
      sheet" → Run workflow (manual). Expected: success, commits header-only
      `data/vote-counts.csv` (no votes yet). Red ✗ runs every 30 min until T1 is done.
- [x] ~~**T3 — Check the Cloudflare Deployments tab**~~ — resolved 2026-12-19 as a
      false alarm: Pretty URLs 308-redirect broke the probe, deploy was current all along.
- [x] ~~**T4 — Decide D1**~~ — decided: **B**, implemented + deployed (`0eb7add`).
      Option A remains available as the later proper fix.
- [ ] **T5 — First-run verification** (after T1–T4, on whichever origin will be canonical):
      1. Open a game page, submit one real test rating (your email is fine).
      2. Confirm the row appears in the Votes tab of the spreadsheet.
      3. Submit the same game again, same email → expect "This email has already rated
         this game."
      4. Within 30 min the sync runs → the game's card shows a `x.x ★ (1)` badge; the
         game page shows the summary readout. ("Top rated" sort needs ≥3 votes — expected.)
      5. Clean up: delete the test row or set its `Status` to `revoked`; aggregates
         recompute on the next sync.

---

## TASKS — Hermes (awaiting go-ahead)

- [x] ~~Implement D1 option B~~ — done (`0eb7add`), CORS verified, deployed.
- [ ] Support D1 option A walkthrough if/when chosen.
- [ ] Fix stale AGENTS.md line: site is `pnpfinder.com` (GitHub Pages) +
      `pnpfinder-lite.pages.dev` (Cloudflare Pages), not `pnpfinder.gonzhome.us`.
- [ ] After go-live completes: archive or retire this file.

---

## Rating phase 2 — when wanted (see `voting-plan.md` §7)

- [ ] Email verification flow (proves mailboxes; needs a mail provider decision:
      Gmail-via-Apps-Script free/~100 per day, or Resend/MailChannels with SPF/DKIM DNS).
- [ ] Optional Cloudflare WAF rate-limit rule (dashboard-only, complements the
      function-level limits).
- [ ] Stable `Game ID` column backfill in the games sheet — also fixes the fragile
      `game.html?id=N` row-index links site-wide.
- [ ] Bayesian/damped average in `sync-votes.yml` if thin-data noise (1–2-vote games
      showing 5.0) becomes a problem. Schema-ready; no client changes needed.

---

## Known issues / accepted limitations (no action unless they bite)

- **Orphaned in-site submission form (corrected 2026-12-18):** `submit.html`,
  `functions/api/submit.js`, and the `uploads/` flow are legacy — the live nav uses a
  Google Form → "Game Submissions" tab → manual processing → main sheet → sync, which
  is the real pipeline and works everywhere. The old "submission overwrite" worry
  (repo CSV rows replaced by the 30-min sheet sync) only applies if someone revives
  `submit.html`. Cleanup candidate: delete the legacy path, or wire the nav's Submit
  to it intentionally. Decide separately; not blocking ratings.
- **Vote keying:** votes key on normalized title (`js/gamekey.js`). Renaming a game in
  the sheet orphans its votes — manual fix: edit the `Game Key` column in the Votes tab.
  Accepted in decision 6; the `Game ID` backfill removes the caveat entirely.
- **No rating changes in v1:** a voter who changes their mind needs their row revoked
  (`Status=revoked`) and resubmits.
- **Spotlight page** cards don't show rating badges (v1 scope was index + game page).
  Small follow-up if desired: reuse the `vote-counts.csv` join in `js/spotlight.js`.

---

## Reference — original go-live checklist (§1, 2026-12-16) status

- [x] Votes tab created in games spreadsheet (header: `Timestamp,Game Key,Game Title,Rating,Name,Email,Status,Source`), never published.
- [x] Turnstile widget `pnpfinder-rating` created; site key wired (`52d77d1`); secret key → Pages env `TURNSTILE_SECRET_KEY`.
- [x] Google service account + Sheets API + shared with spreadsheet as Editor; JSON → Pages env `GOOGLE_SERVICE_ACCOUNT_JSON`.
- [x] `VOTES_SPREADSHEET_ID` → Pages env. (**GitHub secret still missing — T1.**)
- [x] KV namespace bound as `VOTES_KV` on the Pages project.
- [ ] GitHub secrets (`VOTES_SYNC_CREDENTIALS`, `VOTES_SPREADSHEET_ID`) — **T1**.