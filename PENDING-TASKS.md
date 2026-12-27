# PENDING TASKS — pnpfinder-lite

> **Working add-queue:** community-voted games that still lack a catalog entry are tracked in the **'games to be added'** tab of the PnP Hideaway poll sheet — https://docs.google.com/spreadsheets/d/1rzzIZSvkrpcC4uwiXU3Em7I9veSZSTpbILKIRxLaooQ (86 games; columns Game / Votes / Source / Notes / Link / Status). The batch-level notes below are the historical record; the sheet tab is the live tracker.

_Last updated: 2026-12-23: submission batch processed — Grimm Woods + Cyberdeck Battles + Delivery King approved to the `games` tab (rows 772–774; Drive covers repo-hosted), 4 AI-flagged submissions moved to the `AI Games Removed` tab (header row added there), record-keeping rule documented in `AGENTS.md` (approved rows stay in Submissions; only AI-flagged games move). Prior: game finder (concierge) + player/playtime filter fixes + pretty game URLs + responsive pass all LIVE — see `AGENTS.md` and `game-finder-plan.md`. The ratings tracker below remains the historical record of the ratings launch. Companion docs: `voting-plan.md`, `ui-update-plan.md`, `game-details-plan.md`, `game-sharing-plan.md`._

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
- [x] ~~GitHub repo secrets: MISSING~~ — added 2026-12-19; sync runs #13–15 + manual
      dispatch all green; `data/vote-counts.csv` aggregating.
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
- [x] **Image-URL bridge retired (2026-12-19):** the 7 broken Game Image URLs fixed at
      the source — Google Sheet `games` tab edited via Sheets API (service account),
      read-back verified; published CSV confirmed clean (7/7 fixed URLs, 0 old
      fragments); workflow's "Re-apply known image fixes" step removed (commit
      `62383d4` — push pending). Post-fix sync verification runs in background.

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

- [x] ~~**T1 — GitHub repo secrets**~~ — done 2026-12-19; both secrets added.
- [x] ~~**T2 — Verify the workflow goes green**~~ — done: manual run #15 + cron runs
      #13/#14 all success; `data/vote-counts.csv` header-only as expected (no votes yet).
- [x] ~~**T3 — Check the Cloudflare Deployments tab**~~ — resolved 2026-12-19 as a
      false alarm: Pretty URLs 308-redirect broke the probe, deploy was current all along.
- [x] ~~**T4 — Decide D1**~~ — decided: **B**, implemented + deployed (`0eb7add`).
      Option A remains available as the later proper fix.
- [x] **T5 — First-run verification** — completed 2026-12-19 on pnpfinder.com:
      1. [x] Test rating submitted (Agent Decker) → "Thanks — rating recorded."
      2. [x] Row appeared in the Votes tab of the spreadsheet.
      3. [x] Duplicate rejected from a second device, same email → "This email has
             already rated this game." — nothing appended to the sheet.
      4. [x] Aggregates visible after sync: prominent `★ (1)` display on card/list/detail
             (vote-counts sync green; "Top rated" minimum lowered to 1 vote).
      5. [ ] Clean up the test row (delete it or set `Status=revoked`) — aggregates
             recompute on the next sync. *(still open at 2026-12-23 audit: 4 confirmed
             Agent Decker rows in Votes — decide which are test rows, revoke them)*

---

## TASKS — Hermes (awaiting go-ahead)

- [x] ~~Implement D1 option B~~ — done (`0eb7add`), CORS verified, deployed.
- [ ] Support D1 option A walkthrough if/when chosen.
- [x] Fix stale AGENTS.md line (site is `pnpfinder.com` GitHub Pages +
      `pnpfinder-lite.pages.dev` Cloudflare Pages, not `pnpfinder.gonzhome.us`) +
      add data-pipeline section — done 2026-12-19 after Martin's explicit approval
      (the protection gate's own prompt had timed out twice before that).
- [x] Prominent rating display + Top-rated divider + "Rated games only" filter
      (`17c7c8d`, `759f2a5`) — done 2026-12-19.
- [x] Image-URL fixes at the source + bridge retirement (`62383d4`) — done 2026-12-19.
- [x] Submission batch 2026-12-23: AI review of the 7 newest submissions; approved Grimm
      Woods + Cyberdeck Battles + Delivery King to `games` (rows 772–774, Drive covers
      repo-hosted); moved 4 AI-flagged to `AI Games Removed` (rows 83–86 after the new
      header row); record-keeping rule documented. Submissions 239 → 235 rows.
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

- **Google Drive image hotlinks fail in browsers:** `normalizeImageHost` converts Drive
  view links to `uc?export=view&id=...`, which serves the image to curl but fails in
  browser `<img>` (naturalWidth 0 — Google hotlink gating). Affected entries migrated
  to repo-hosted images: Balloon Pop! + Doodle Bash (2026-12-19, `7b0161c`),
  Mini Papercraft Go (2026-12-20, `baeb77c`), and — on approval — Cyberdeck Battles
  (`386a72c`) + Delivery King (`2ab8712`) 2026-12-23 (Drive covers downloaded,
  resized to 1200px, committed to `img/`, sheet cells point at
  `pnpfinder.com/img/...`, read-back verified).
  **For new entries: prefer repo-hosted images or direct image hosts (img.itch.zone
  etc.); avoid Drive links in the Game Image column.** The converter remains as
  best-effort for legacy rows.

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

- **Comments are pre-moderated + sync-delayed:** a comment appears only after its
  row is approved in the Comments tab and the 30-min sync publishes it (worst case
  ~35 min). One comment per (email, game); comments share the vote gamekey caveat
  (renaming a game orphans them — same manual fix: edit the Game Key column).

---

## Reference — original go-live checklist (§1, 2026-12-16) status

- [x] Votes tab created in games spreadsheet (header: `Timestamp,Game Key,Game Title,Rating,Name,Email,Status,Source`), never published.
- [x] Turnstile widget `pnpfinder-rating` created; site key wired (`52d77d1`); secret key → Pages env `TURNSTILE_SECRET_KEY`.
- [x] Google service account + Sheets API + shared with spreadsheet as Editor; JSON → Pages env `GOOGLE_SERVICE_ACCOUNT_JSON`.
- [x] `VOTES_SPREADSHEET_ID` → Pages env (GitHub secret added 2026-12-19 — T1).
- [x] KV namespace bound as `VOTES_KV` on the Pages project.
- [x] ~~GitHub secrets (`VOTES_SYNC_CREDENTIALS`, `VOTES_SPREADSHEET_ID`)~~ — done 2026-12-19 (T1/T2).

## PnP Hideaway FB starter recommendations — games to submit (2026-12-26)

From the Facebook group "starters for complete PnP newbies" thread (Oct 16-29, 2026).
43 votes staged in the Votes tab (rows 41-83, Source=facebook) for 34 published games.
The mentioned games below are NOT in the published catalog — submit when ready:

- Lands of Amazement (Button Shy)
- Adventurous (Button Shy) — mentioned twice
- Embers (Button Shy)
- A Nice Cuppa (Button Shy)
- Sandworm
- Into The Zone
- Luchador Hero
- SCRAP
- Village Emporium
- Xenoshyft
- Valeria: Card Kingdoms
- Om Nom Nom
- Woodcraft Roll and Play
- Turbo Drift
- Archives of the Fallen World (Nukazombee)
- Dungeon Kings (Nukazombee — already in Game submissions queue)

Resolved (2026-12-26): "Gem Getter" → Gem Getter Galactic (Denis Kurdiukov, 4-star);
"Love Letter" → Love Letter: Sender (Tev Kaber + Nicolas FT, 5-star). All 46 FB votes
now staged (Votes rows 41-86, 36 games); no unresolved identities remain.

## PnP Hideaway 2024 favorites — games not in catalog (staged 2026-12-26)

From the "PnP Hideaway favorite games" list (2024; 145 entries / 301 votes).
232 votes staged for 88 matched games (Votes rows 250-481, Source=facebook,
hideaway-poll-2024-* identifiers). The 57 games below (69 votes) are NOT in the
published catalog — submit when ready:

Multi-vote:
- Regicide x4 — catalog has only rethemes (Marvel Regicide Retheme; Demon Slayer Regicide)
- Utopia Engine x4 (+1 from the roll & write batch)
- Gate x2
- The Brambles x2
- Roll Player x2 (commercial — no known PnP)
- Pax Pamir x2 (commercial COIN)
- Antimony x2 (commercial)
- Pocket Landship x2 — catalog has only rethemes (Pocket Advance Wars; Tiny People Under Siege)
- Friday (Scott Pilgrim) x2 — catalog has only Friday rethemes (Zorg in the City; TMNT)

Single-vote (48):
Queen Bee, Chai, Oros, Why I Otter, An Otter Won, Attack on Omaha Beach, Ragemore,
Super Skill Pinball, Loteria (traditional game), Road Behind, Castle Itter,
Attack on R'lyeh, Lone Panzer, Genotype, Aliens: This Time It's War,
Jaipur (Jawa Retheme) (commercial retheme), Kill the Unicorns, Banned Books,
Verdant, Dark Venture, The Networks (commercial), Glory To Rome (commercial),
Air, Land, and Sea (catalog has only the Pokémon retheme "Fire, Grass & Water"),
John Company (2nd Edition) (commercial COIN), Frost, Fortune: Fame and Glory,
Mechanical Beast, Roll for the Great Old Ones, Dungeons of Doria,
Tiny Epic Dungeons, Rolling Realms (Fanmade collection) (fan-made — rights unclear),
Philosophy, Robot Roll and Write, Super Marche, Dark Force Incursion, Crawlout,
Converge, Uncharted Stars, Lemon Game, Nytelyfe Solitaire, Roboderby Express,
Super Slapshot, Get to the Chopper!!!, No Good Gremlins, Chunky Fighters,
Motel Life, 61 Autumn Leaves, Cook n Roll (catalog has "Roll n Cook" — Martin confirmed 2026-12-26: keep held)

Resolved 2026-12-26 (Martin, one by one): Rove → ROVE base game, not Jr (8 votes stay);
Netrunner:System Gateway → System Gateway (Intro to Netrunner) match kept (3 votes);
Iron Helm / Tin Helm are separate games — May's 12 "Iron Helm/Tin Helm/Tin Realm" votes
stay entirely under Iron Helm (Tin Realm has no catalog entry); Cook n Roll stays held;
duplicate merges confirmed (Seasons of Rice 3, Ratcatcher 2, Off the Rails 2).

## PnP Hideaway 2024 roll & write favorites — games not in catalog (staged 2026-12-26)

From the roll & write favorite games list (38 entries / 59 votes). 42 votes staged for
23 games (Votes rows 482-523, Source=facebook, hideaway-rnw-2024-* identifiers).
The 15 games below (17 votes) are NOT in the published catalog — submit when ready:

- Woodcraft Roll & Write x3 (likely the same game as "Woodcraft Roll & Play" x1 from the
  October FB batch — also not in catalog; treat as one submission target)
- Polyhedral Park Planner x1
- Alchemists Apprentice x1
- Racing Stars x1
- A Wayfarer's Tale x1
- Doom Realm x1
- What A King x1
- Tribes of Baldur x1
- D-Day Dice x1
- 18 Write x1
- Vault x1
- Shield of Achilles x1
- Legend of Hexdom x1
- Mich in the Downgeon x1
- (Utopia Engine x1 — merged into the 2024 favorites entry above, now x4)

Resolved 2026-12-26 (Martin): "Ada Lovelace" x4 → Ada Lovelace: Consulting Mathematician
(not Legacy of the Analytical Engine); "Roll & Cook" = "Roll n Cook" — 1 vote staged there
("Cook n Roll" from the favorites batch remains held). Precedents applied: bare
"Gem Getter" x2 → Gem Getter Galactic (October ruling); slash entry "Dungeon Pages/
Dangerous Space" x3 → all under Dungeon Pages Core Set (first-listed, May precedent) —
note "Dangerous Space: Core Set" IS in the catalog if a split is ever wanted.