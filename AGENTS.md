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

## Registry & provenance rule (portfolio-wide)

Personal project — completely separate from Apple work.

- No npm dependencies today. If any are ever added, commit an `.npmrc` pinning
  `registry=https://registry.npmjs.org` before the first lockfile is generated.
  Apple's internal mirror (`npm.apple.com`, `artifacts.apple.com/artifactory/...`)
  is unreachable from GitHub Actions and causes `ENOTFOUND` CI failures.
- Audit before pushing: `../scripts/check-registry.sh` (add `--fix` to normalize).
- No work credentials, internal hostnames, proprietary assets, or confidential
  material in this repo.
