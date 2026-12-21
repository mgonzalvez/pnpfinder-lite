/* PnPFinder — shared slug scheme (game-sharing-plan.md §4.1).
   Single source of truth for URL slugs: the page generator (Node) and the
   browser (link building + resolution) must never disagree. Imported by
   scripts/generate-game-pages.mjs, js/details.js, js/script.js, js/related.js. */

export function slugOf(title){
  return String(title || "").toLowerCase().normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "game";
}

/* Deterministic collision suffixing, in row order: first occurrence bare,
   later ones -2, -3, … Returns slug -> row. Six collision bases exist in the
   current catalog (the-promise, fablepath, lizard-s-lair, …) — verified
   2026-12-21. */
export function buildSlugMap(rows){
  const counts = new Map();
  const map = new Map();
  for (const r of rows){
    const base = slugOf(r["Game Title"]);
    const n = counts.get(base) || 0;
    counts.set(base, n + 1);
    const slug = n === 0 ? base : `${base}-${n + 1}`;
    map.set(slug, r);
  }
  return map;
}

/* row._idx -> slug, for link building (cards, shelf, related). */
export function idxToSlugMap(rows){
  const m = new Map();
  for (const [slug, row] of buildSlugMap(rows)) m.set(row._idx, slug);
  return m;
}