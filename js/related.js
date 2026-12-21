/* PnPFinder — "You might also like" (game-details-plan.md §5; D-G6/D-G7 locked).
   Client-side similarity over the games.csv rows details.js already fetched:
   phrase-token Jaccard on theme/mechanism/category/mode, interval + ordinal
   affinity on players/playtime/complexity/age, curated-lists overlap as a strong
   signal, and a bounded quality boost from vote-counts.csv (tie-break level —
   never overrides similarity).

   Added 2026-12-21 (Martin's ask, §5.5): every match carries up to two plain
   reason fragments ("Shares IN-HAND GAMES", "Deck Building", "solo") rendered
   under the card title, and the section offers "Explore:" facet chips linking
   to the catalog pre-filtered via read-only URL params.

   Pure compute is exported for the smoke test; rendering mirrors the shelf
   card (.tr-card) minus rank chips. */

import { gameKeyOf } from "./gamekey.js";
import { ratingDisplayEl } from "./rating-display.js";
import { idxToSlugMap } from "./slug.js";

const SEP = /[;,|/]/;
const MAX_RESULTS = 6;
const MIN_RESULTS = 3;

/* weights — tune by eye (§5.4); boost stays tie-break level */
const W_FACET = 0.5;
const W_NUMERIC = 0.3;
const W_LISTS = 0.35;
const BOOST_MAX = 0.08;

const COMPLEXITY_ORDER = {
  "LIGHT": 0, "LIGHT-MEDIUM": 1, "MEDIUM": 2, "MEDIUM-HEAVY": 3, "HEAVY": 4,
};

const FACET_FIELDS = ["Theme", "Main Mechanism", "Secondary Mechanism", "Game Category", "Gameplay Mode"];

/* helpers — match script.js/details.js (family convention: duplicate, don't couple) */
function normalizeStr(v){ return (v ?? "").toString().trim(); }
function formatPlayers(v){
  const s = normalizeStr(v);
  if (!s) return "";
  return s === "1" ? "1 player" : `${s} players`;
}
function formatPlaytime(v){
  return normalizeStr(v).replace(/\s*mins?(?:utes)?\b/i, " min");
}
function firstUrlLike(raw){
  if (!raw) return "";
  for (const p of String(raw).split(/[;,|]/).map(s => s.trim().replace(/^['"]|['"]$/g, ""))) {
    if (/^https?:\/\//i.test(p)) return p;
    if (p.startsWith("//")) return "https:" + p;
  }
  return "";
}
function normalizeImageHost(url){
  if (!url) return "";
  if (url.startsWith("http://")) url = "https://" + url.slice(7);
  const g = url.match(/drive\.google\.com\/file\/d\/([^/]+)\//);
  if (g) return `https://drive.google.com/uc?export=view&id=${g[1]}`;
  if (/^https:\/\/www\.dropbox\.com\//i.test(url)) {
    url = url.replace("www.dropbox.com", "dl.dropboxusercontent.com").replace(/[?&]dl=\d/, "");
  }
  return url;
}
function getImageUrl(row){
  return normalizeImageHost(firstUrlLike(normalizeStr(row["Game Image"])));
}

/* ---------- similarity primitives ---------- */
function tokenSet(raw){
  const s = new Set();
  for (const t of normalizeStr(raw).toLowerCase().split(SEP)) {
    const w = t.trim();
    if (w.length > 2) s.add(w);
  }
  return s;
}
function jaccard(a, b){
  if (a.size === 0 && b.size === 0) return null; // neither has the field — skip
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}
/* shared phrases between two multi-value fields, in the current row's casing */
function sharedPhrases(curRaw, otherRaw){
  const a = tokenSet(curRaw), b = tokenSet(otherRaw);
  if (!a.size || !b.size) return [];
  const orig = new Map();
  for (const t of normalizeStr(curRaw).split(SEP)) {
    const w = t.trim();
    if (w.length > 2) orig.set(w.toLowerCase(), w);
  }
  const shared = [];
  for (const t of a) if (b.has(t)) shared.push(orig.get(t) || t);
  return shared;
}
function parseRange(v){
  const m = normalizeStr(v).match(/(\d+)\s*[-–—]\s*(\d+)/);
  if (m) return [Math.min(+m[1], +m[2]), Math.max(+m[1], +m[2])];
  const s = normalizeStr(v).match(/^\d+/);
  if (s) return [+s[0], +s[0]];
  return null;
}
function intervalJaccard(a, b){
  const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]);
  const inter = Math.max(0, hi - lo + 1);
  const union = (a[1] - a[0] + 1) + (b[1] - b[0] + 1) - inter;
  return union ? inter / union : 0;
}
function parseMinutes(v){
  const nums = normalizeStr(v).match(/\d+/g);
  if (!nums || !nums.length) return null;
  return Math.max(...nums.map(Number));
}
function ratioAffinity(a, b){
  const mx = Math.max(a, b);
  return mx ? 1 - Math.abs(a - b) / mx : 0;
}
function complexityAffinity(a, b){
  const oa = COMPLEXITY_ORDER[normalizeStr(a).toUpperCase()];
  const ob = COMPLEXITY_ORDER[normalizeStr(b).toUpperCase()];
  if (oa == null || ob == null) return null;
  return 1 - Math.abs(oa - ob) / 4;
}
function ageAffinity(a, b){
  const na = parseInt(normalizeStr(a), 10), nb = parseInt(normalizeStr(b), 10);
  if (!Number.isFinite(na) || !Number.isFinite(nb)) return null;
  return 1 - Math.min(1, Math.abs(na - nb) / 12);
}
function mean(vals){
  const v = vals.filter(x => x != null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}
function qualityFactor(voteStats, row){
  if (!voteStats) return 0;
  const key = gameKeyOf(normalizeStr(row["Game Title"]));
  const st = key ? voteStats.get(key) : null;
  if (!st || st.votes <= 0) return 0;
  const avg = Math.min(5, Math.max(0, st.avg || 0)) / 5;
  return avg * Math.min(1, Math.log(1 + st.votes) / Math.log(11));
}

/* ---------- why-this-game reason fragments (§5.5) ----------
   Precedence: shared curated lists > mechanism > theme > category > player
   overlap > playtime/complexity fallback. Max two fragments, plain words. */
function matchReasons(cur, row){
  const out = [];
  // Shared lists become individual pills — no "Shares" wrapper (§5.5 revision:
  // Martin — the sentence form was wordy/clunky; pills show common elements)
  const lists = sharedPhrases(cur["Curated Lists"], row["Curated Lists"]);
  for (const l of lists) { if (out.length >= 2) break; out.push(l); }
  if (out.length < 2) {
    const mech = sharedPhrases(cur["Main Mechanism"], row["Main Mechanism"]);
    if (mech.length) out.push(mech[0]);
  }
  if (out.length < 2) {
    const th = sharedPhrases(cur["Theme"], row["Theme"]);
    if (th.length) out.push(th[0]);
  }
  if (out.length < 2) {
    const cat = sharedPhrases(cur["Game Category"], row["Game Category"]);
    if (cat.length) out.push(cat[0]);
  }
  if (out.length < 2) {
    const cp = parseRange(cur["Number of Players"]), rp = parseRange(row["Number of Players"]);
    if (cp && rp) {
      if (cp[1] === 1 && rp[1] === 1) out.push("Solo");
      else {
        const lo = Math.max(cp[0], rp[0]), hi = Math.min(cp[1], rp[1]);
        if (lo <= hi) {
          if (lo === hi) out.push(lo === 1 ? "1 player" : `${lo} players`);
          else out.push(`${lo}–${hi} players`);
        }
      }
    }
  }
  if (!out.length) {
    const cm = parseMinutes(cur["Playtime"]), rm = parseMinutes(row["Playtime"]);
    if (cm != null && rm != null && ratioAffinity(cm, rm) >= 0.6) out.push("Similar playtime");
    else {
      const cc = COMPLEXITY_ORDER[normalizeStr(cur["Gameplay Complexity"]).toUpperCase()];
      const rc = COMPLEXITY_ORDER[normalizeStr(row["Gameplay Complexity"]).toUpperCase()];
      if (cc != null && cc === rc) out.push(`${normalizeStr(row["Gameplay Complexity"]).toUpperCase()} complexity`);
    }
  }
  return out.slice(0, 2);
}

/* ---------- pure compute (exported for tests/related-smoke.mjs) ---------- */
export function computeRelated(currentRow, allRows, voteStats){
  // Graceful degradation (§5.3): a game with no usable facets yields nothing
  // rather than a row of unrelated popular games.
  const hasFacets = FACET_FIELDS.some(f => normalizeStr(currentRow[f])) ||
    parseRange(currentRow["Number of Players"]) != null ||
    parseMinutes(currentRow["Playtime"]) != null ||
    COMPLEXITY_ORDER[normalizeStr(currentRow["Gameplay Complexity"]).toUpperCase()] != null;
  if (!hasFacets) return [];

  const curTokens = Object.fromEntries(FACET_FIELDS.map(f => [f, tokenSet(currentRow[f])]));
  const curPlayers = parseRange(currentRow["Number of Players"]);
  const curMinutes = parseMinutes(currentRow["Playtime"]);
  const curLists = tokenSet(currentRow["Curated Lists"]);

  const scored = [];
  for (const row of allRows) {
    if (row._idx === currentRow._idx) continue;

    const facetScores = [];
    for (const f of FACET_FIELDS) {
      const j = jaccard(curTokens[f], tokenSet(row[f]));
      if (j != null) facetScores.push(j);
    }
    const facet = mean(facetScores);

    const candPlayers = parseRange(row["Number of Players"]);
    const candMinutes = parseMinutes(row["Playtime"]);
    const numeric = mean([
      curPlayers && candPlayers ? intervalJaccard(curPlayers, candPlayers) : null,
      curMinutes != null && candMinutes != null ? ratioAffinity(curMinutes, candMinutes) : null,
      complexityAffinity(currentRow["Gameplay Complexity"], row["Gameplay Complexity"]),
      ageAffinity(currentRow["Age Range"], row["Age Range"]),
    ]);

    const lists = jaccard(curLists, tokenSet(row["Curated Lists"]));
    const quality = qualityFactor(voteStats, row);

    const sim = (facet != null ? W_FACET * facet : 0)
              + (numeric != null ? W_NUMERIC * numeric : 0)
              + (lists != null ? W_LISTS * lists : 0);
    // Similarity first; quality is a tie-break, never a substitute (§5.2).
    if (sim <= 0) continue;

    scored.push({
      row,
      score: sim + BOOST_MAX * quality,
      quality,
      listCount: tokenSet(row["Curated Lists"]).size,
      reasons: matchReasons(currentRow, row),
    });
  }

  scored.sort((a, b) =>
    (b.score - a.score) ||
    (b.quality - a.quality) ||
    (b.listCount - a.listCount) ||
    normalizeStr(a.row["Game Title"]).localeCompare(normalizeStr(b.row["Game Title"]), undefined, { numeric: true, sensitivity: "base" }));

  return scored.slice(0, MAX_RESULTS).map(s => ({ row: s.row, reasons: s.reasons }));
}

/* ---------- rendering (shelf-card component minus rank chips) ---------- */
export function renderRelated(currentRow, allRows, voteStats){
  const section = document.getElementById("relatedSection");
  const rowEl = document.getElementById("relatedRow");
  if (!section || !rowEl) return;
  const slugByIdx = idxToSlugMap(allRows);
  section.hidden = true;
  rowEl.textContent = "";

  const results = computeRelated(currentRow, allRows, voteStats);
  if (results.length < MIN_RESULTS) return; // §5.3: hide rather than show a thin row
  section.hidden = false;

  for (const { row: r, reasons } of results) {
    const title = normalizeStr(r["Game Title"]) || "Untitled";

    const card = document.createElement("a");
    card.className = "tr-card";
    const rSlug = slugByIdx.get(r._idx);
    card.href = rSlug ? `/game/${rSlug}/` : `/game.html?id=${encodeURIComponent(r._idx)}`;
    card.setAttribute("role", "listitem");

    const cover = document.createElement("div");
    cover.className = "tr-cover";
    const url = getImageUrl(r);
    if (url) {
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => { img.remove(); cover.classList.add("no-img"); };
      cover.appendChild(img);
    } else {
      cover.classList.add("no-img");
    }
    const fb = document.createElement("span");
    fb.className = "tr-cover-fallback";
    fb.textContent = title;
    fb.setAttribute("aria-hidden", "true");
    cover.appendChild(fb);

    const h = document.createElement("h3");
    h.className = "tr-title";
    h.textContent = title;

    card.append(cover, h);

    // Why this game (§5.5 revision): common elements as compact pills
    if (reasons && reasons.length) {
      const rs = document.createElement("div");
      rs.className = "tr-reason";
      for (const frag of reasons) {
        const pill = document.createElement("span");
        pill.className = "reason-chip";
        pill.textContent = frag;
        rs.appendChild(pill);
      }
      card.appendChild(rs);
    }

    const key = gameKeyOf(title);
    const st = key && voteStats ? voteStats.get(key) : null;
    const ratingEl = st && st.votes > 0 ? ratingDisplayEl(st) : null;
    if (ratingEl) card.append(ratingEl);

    const metaLine = [formatPlayers(r["Number of Players"]), formatPlaytime(r["Playtime"])]
      .filter(Boolean).join(" • ");
    if (metaLine) {
      const ml = document.createElement("div");
      ml.className = "tr-meta-line";
      ml.textContent = metaLine;
      card.append(ml);
    }

    rowEl.appendChild(card);
  }

  renderExploreChips(currentRow);
}

/* ---------- explore facets (§5.5) ----------
   Chip links for the current game's browsable facets; each opens the catalog
   pre-filtered via read-only URL params (seeded by script.js seedFacetsFromUrl). */
const EXPLORE_FACETS = [
  ["Main Mechanism", "mechanism"],
  ["Theme", "theme"],
  ["Game Category", "category"],
  ["Gameplay Mode", "mode"],
];

function renderExploreChips(row){
  const wrap = document.getElementById("relatedExplore");
  if (!wrap) return;
  wrap.textContent = "";
  wrap.hidden = true;

  const seen = new Set();
  let count = 0;
  const links = [];
  for (const [column, param] of EXPLORE_FACETS) {
    const val = normalizeStr(row[column]);
    if (!val || seen.has(val.toLowerCase())) continue;
    seen.add(val.toLowerCase());
    count++;
    const a = document.createElement("a");
    a.className = "fact-chip explore-chip";
    a.href = `/?${param}=${encodeURIComponent(val)}`;
    a.textContent = val;
    a.setAttribute("aria-label", `Browse all ${val} games`);
    links.push(a);
  }
  if (!count) return;
  const lead = document.createElement("span");
  lead.className = "explore-lead";
  lead.textContent = "Explore:";
  wrap.append(lead, ...links);
  wrap.hidden = false;
}