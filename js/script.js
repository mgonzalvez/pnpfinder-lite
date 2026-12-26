/* PnPFinder — Games page (CSV-order relevance, filters, sorting, ellipses pager, images, details link, theme toggle, search clear button) */

import { gameKeyOf } from "./gamekey.js";
import { idxToSlugMap } from "./slug.js";
import { ratingDisplayEl } from "./rating-display.js";
import {
  PLAYER_OPTIONS, playerLabel, playersMatchOption,
  PLAYTIME_BUCKETS, playtimeLabel, playtimeFits,
} from "./gamedata.js";

const CSV_URL = "/data/games.csv";
const PAGE_SIZE = 24; // 24 = clean 8x3 grid at 3 columns

/* OFFICIAL COLUMN LIST (display names used in the app) */
const COLUMNS = [
  "Game Title","Designer","Publisher","Free or Paid","Price","Number of Players","Playtime","Age Range",
  "Theme","Main Mechanism","Secondary Mechanism","Gameplay Complexity","Gameplay Mode","Game Category",
  "PnP Crafting Challenge Level","One-Sentence Short Description","Long Description","Download Link",
  "Secondary Download Link","Print Components","Other Components","Languages","Release Year","Game Image",
  "Curated Lists","Report Dead Link"
];

/* Limit which columns appear as dropdown filters */
const FILTER_COLUMNS = [
  "Curated Lists",
  "PnP Crafting Challenge Level",
  "Number of Players",
  "Playtime",
  "Age Range",
  "Main Mechanism",
  "Gameplay Complexity",
  "Theme",
  "Free or Paid",
  "Release Year",
  "Languages",
];

/* Canonicalization helpers for robust header matching */
const toKey = (s) => String(s ?? "")
  .replace(/^\uFEFF/, "")
  .normalize("NFKC")
  .trim()
  .toLowerCase()
  .replace(/[\u2018\u2019\u201C\u201D]/g, "'")
  .replace(/[^a-z0-9]+/g, "");

const OFFICIAL_KEY_BY_NAME = new Map(COLUMNS.map(name => [name, toKey(name)]));
const NAME_BY_OFFICIAL_KEY = new Map(COLUMNS.map(name => [toKey(name), name]));

/* Text search across these fields */
const SEARCH_FIELDS = [
  "Game Title","Designer","Publisher","One-Sentence Short Description","Long Description","Theme","Main Mechanism","Secondary Mechanism","Curated Lists"
];

/* Field typing */
const MULTIVALUE_SEP = /[;,|]/;
const MULTIVALUE_FIELDS = new Set(["Languages","Curated Lists","Game Category"]);
const URL_FIELDS = new Set(["Download Link","Secondary Download Link","Game Image"]);
const NUMERIC_FIELDS = new Set(["Price","Release Year"]);
const RANGEISH_FIELDS = new Set(["Number of Players","Playtime","Age Range"]);
const FREEPAID_FIELD = "Free or Paid";

/* Sorting */
const SORT_DEFAULT = "relevance"; // relevance | newest | az | release-asc | top-rated
let sortBy = localStorage.getItem("sortBy") || SORT_DEFAULT;

/* Read-only URL params (ui-update-plan.md D7): ?sort=top-rated&rated=1 —
   one-shot view behind "See all rated games"; session-only, not persisted. */
const URL_SORTS = new Set(["relevance", "newest", "az", "release-asc", "top-rated"]);
const URL_PARAMS = new URLSearchParams(location.search);
{
  const s = URL_PARAMS.get("sort");
  if (s && URL_SORTS.has(s)) sortBy = s;
}

/* Theme */
const THEME_KEY = "theme";
function setTheme(theme, buttonEl) {
  const t = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", t);
  const __tcMeta = document.querySelector('meta[name="theme-color"]'); if (__tcMeta) __tcMeta.setAttribute("content", t === "light" ? "#f4f7fb" : "#090b10");
  localStorage.setItem(THEME_KEY, t);
  if (buttonEl) {
    const isLight = t === "light";
    buttonEl.textContent = isLight ? "Light" : "Dark";
    buttonEl.title = isLight ? "Switch to dark mode" : "Switch to light mode";
    buttonEl.setAttribute("aria-pressed", String(isLight));
  }
}
function initThemeToggle() {
  const btn = document.getElementById("themeToggle");
  if (!btn) return;
  const saved = localStorage.getItem(THEME_KEY) || "dark"; // default dark
  setTheme(saved, btn);
  btn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    setTheme(next, btn);
  });
}

/* Search clear button */
function installClearButton(inputEl) {
  if (!inputEl) return;
  const wrap = inputEl.closest(".search") || inputEl.parentElement;
  if (!wrap) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "clear-btn";
  btn.setAttribute("aria-label", "Clear search");
  btn.innerHTML = "×";

  const toggle = () => { btn.style.display = inputEl.value.trim() ? "inline-flex" : "none"; };
  inputEl.addEventListener("input", toggle);
  inputEl.addEventListener("keyup", (e) => { if (e.key === "Escape") { btn.click(); e.stopPropagation(); } });

  btn.addEventListener("click", () => {
    inputEl.value = "";
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    inputEl.focus();
  });

  wrap.appendChild(btn);
  toggle();
}

/* State */
let rawRows = [];       // all rows (each with a stable _idx)
let idxToSlug = new Map(); // row._idx -> pretty-URL slug (game-sharing-plan.md §4.5)
let filteredRows = [];
let currentPage = 1;
let currentView = localStorage.getItem("viewMode") || "cards";
let searchTerm = "";
let activeFilters = {};

/* Elements */
const $ = (s, p=document) => p.querySelector(s);
const $$ = (s, p=document) => [...p.querySelectorAll(s)];
const cardsEl = $("#cards");
const pagerEl = $("#pager");
const pageNumsEl = $("#pageNumbers");
const resultsMetaEl = $("#resultsMeta");
const qEl = $("#q");
const viewCardsBtn = $("#viewCards");
const viewListBtn = $("#viewList");
const mainEl = $("#main");
const sortEl = $("#sortBy");

const debounce = (fn, ms=250) => { let t; return (...a)=>{clearTimeout(t); t=setTimeout(()=>fn(...a),ms);} };

function normalizeStr(v){ return (v ?? "").toString().trim(); }
function isEmpty(v){ return v == null || String(v).trim() === ""; }
function parseNumber(v){ const n=Number(String(v).replace(/[^\d.\-]/g,"")); return Number.isFinite(n)?n:null; }

/* Display formatters (ui-update-plan.md §4.4): pluralization + compact playtime */
function formatPlayers(v){
  const s = normalizeStr(v);
  if (!s) return "";
  return s === "1" ? "1 player" : `${s} players`;
}
function formatPlaytime(v){
  return normalizeStr(v).replace(/\s*mins?(?:utes)?\b/i, " min");
}

/* ---------- Range-ish helpers ---------- */
function parseRangeish(value){
  const s=String(value||"").toLowerCase().trim(); if(!s) return null;
  const plus=s.match(/^(\d+)\s*\+$/); if(plus) return [parseInt(plus[1],10), Infinity];
  const dash=s.match(/^(\d+)\s*([-–]|to)\s*(\d+)$/); if(dash) return [parseInt(dash[1],10), parseInt(dash[3],10)];
  const single=s.match(/^(\d+)$/); if(single){ const n=parseInt(single[1],10); return [n,n]; }
  return null;
}
function rangeMatches(value, query){
  if (isEmpty(query)) return true;
  const vr=parseRangeish(value), qr=parseRangeish(query);
  if (vr && qr){ const [a1,a2]=vr,[b1,b2]=qr; return Math.max(a1,b1) <= Math.min(a2,b2); }
  return String(value||"").toLowerCase().includes(String(query).toLowerCase());
}
function multivalueContains(value, needle){
  if (isEmpty(needle)) return true;
  const parts=String(value||"").split(MULTIVALUE_SEP).map(s=>s.trim().toLowerCase()).filter(Boolean);
  return parts.includes(String(needle).toLowerCase());
}
function exactOrContains(value, needle){
  if (isEmpty(needle)) return true;
  return String(value||"").toLowerCase().includes(String(needle).toLowerCase());
}
function numberEquals(value, needle){
  if (isEmpty(needle)) return true;
  const v=parseNumber(value), n=parseNumber(needle);
  return v!==null && n!==null ? v===n : exactOrContains(value, needle);
}
function freePaidMatch(value, needle){
  if (isEmpty(needle)) return true;
  const v=String(value||"").toLowerCase();
  if (needle==="Free") return v.includes("free");
  if (needle==="Paid") return !v.includes("free");
  return exactOrContains(value, needle);
}

/* ---------- Image URL helpers ---------- */
function firstUrlLike(raw) {
  if (!raw) return "";
  const parts = String(raw)
    .split(MULTIVALUE_SEP)
    .map(s => s.trim().replace(/^['"]|['"]$/g, ""));
  for (const p of parts) { if (/^https?:\/\//i.test(p)) return p; }
  for (const p of parts) { if (/^\/\//.test(p)) return "https:" + p; }
  return "";
}
function normalizeImageHost(url) {
  if (!url) return "";
  if (url.startsWith("http://")) url = "https://" + url.slice(7);
  const g = url.match(/drive\.google\.com\/file\/d\/([^/]+)\//);
  if (g) return `https://drive.google.com/uc?export=view&id=${g[1]}`;
  if (/^https:\/\/www\.dropbox\.com\//i.test(url)) {
    url = url.replace("www.dropbox.com", "dl.dropboxusercontent.com");
    url = url.replace(/[?&]dl=\d/, "");
  }
  return url;
}
function getImageUrl(row) {
  const raw = normalizeStr(row["Game Image"]);
  if (!raw) return "";
  const u = firstUrlLike(raw);
  return normalizeImageHost(u);
}

/* ---------- CSV LOADING WITH HEADER NORMALIZATION ---------- */
function buildHeaderMap(csvHeaders){
  const map = new Map();
  for (const h of csvHeaders){
    const k = toKey(h);
    if (NAME_BY_OFFICIAL_KEY.has(k)){ map.set(k, NAME_BY_OFFICIAL_KEY.get(k)); continue; }
    if (k==="title") { map.set(k, "Game Title"); continue; }
    if (k==="players" || k==="numberofplayers") { map.set(k,"Number of Players"); continue; }
    if (k==="playtime" || k==="playduration") { map.set(k,"Playtime"); continue; }
    if (k==="agerange" || k==="age") { map.set(k,"Age Range"); continue; }
    if (k==="category" || k==="mode" || k==="gameplaymode") { map.set(k,"Game Category"); continue; }
    if (k==="image" || k==="img" || k==="thumbnail" || k==="thumb" ||
        k==="cover" || k==="gameimage" || k==="imageurl" || k==="imgurl") {
      map.set(k, "Game Image"); continue;
    }
    map.set(k, h);
  }
  return map;
}

function remapRow(row, headerMap){
  const out = {};
  for (const name of COLUMNS) out[name] = "";
  for (const [rawKey, value] of Object.entries(row)){
    const k = toKey(rawKey);
    const mappedName = headerMap.get(k);
    if (!mappedName) continue;
    if (NAME_BY_OFFICIAL_KEY.has(toKey(mappedName))){
      out[mappedName] = value ?? "";
    }
  }
  return out;
}

/* ---------- UI BUILDERS ---------- */

function collectUniqueOptions(rows, column){
  const set = new Set();
  for (const r of rows){
    const v = normalizeStr(r[column]);
    if (!v) continue;
    if (MULTIVALUE_FIELDS.has(column)){
      v.split(MULTIVALUE_SEP).forEach(p => { const s=p.trim(); if (s) set.add(s); });
    } else if (RANGEISH_FIELDS.has(column)){
      set.add(v);
    } else if (NUMERIC_FIELDS.has(column)){
      const n=parseNumber(v); if (n!==null) set.add(String(n));
    } else {
      set.add(v);
    }
  }
  const arr=[...set];
  if (NUMERIC_FIELDS.has(column) || column==="Release Year"){
    return arr.map(parseFloat).filter(n=>!Number.isNaN(n)).sort((a,b)=>a-b).map(String);
  }
  return arr.sort((a,b)=>a.localeCompare(b, undefined, {numeric:true, sensitivity:"base"}));
}

function createSelect(column, options, labelFn){
  const id = column.replace(/\s+/g, "_");
  const wrap=document.createElement("div"); wrap.className="select";
  const label=document.createElement("label"); label.setAttribute("for", id); label.textContent=column;
  const select=document.createElement("select"); select.id=id; select.name=column;
  const any=document.createElement("option"); any.value=""; any.textContent="Any"; select.appendChild(any);

  if (column===FREEPAID_FIELD){ ["Free","Paid"].forEach(v=>{ const o=document.createElement("option"); o.value=v; o.textContent=v; select.appendChild(o); }); }
  else { for (const v of options){ const o=document.createElement("option"); o.value=v; o.textContent=labelFn ? labelFn(v) : v; select.appendChild(o); } }

  wrap.append(label, select);
  return wrap;
}

/* Filter panel groups (ui-update-plan.md §4.2). Columns map to a group host;
   anything unmapped falls back to groupCraft with a console warning so no
   filter can silently vanish. Rating controls stay in Quality until D3
   decides whether they become toolbar chips. */
const FILTER_GROUP_HOSTS = {
  "Number of Players": "groupWho", "Playtime": "groupWho", "Age Range": "groupWho",
  "Theme": "groupType", "Main Mechanism": "groupType", "Gameplay Complexity": "groupType",
  "Curated Lists": "groupType",
  "PnP Crafting Challenge Level": "groupCraft", "Free or Paid": "groupCraft",
  "Release Year": "groupCraft", "Languages": "groupCraft",
};

function buildFiltersUI(rows){
  const hosts = {};
  for (const id of ["groupWho", "groupType", "groupCraft"]){
    const el = document.getElementById(id);
    el.innerHTML = "";
    hosts[id] = el;
  }

  for (const col of FILTER_COLUMNS){
    if (URL_FIELDS.has(col)) continue;
    const hostId = FILTER_GROUP_HOSTS[col];
    if (!hostId) console.warn("pnpfinder: no filter group for column:", col);
    // D-F1/D-F2 (game-finder-plan.md): players and playtime get curated
    // options — raw range values ("1-4", "2+", "1-100"...) overlap and
    // misled users; "up to N minutes" strings never parsed as ranges.
    if (col === "Number of Players") {
      hosts[hostId || "groupCraft"].appendChild(createSelect(col, PLAYER_OPTIONS, playerLabel));
      continue;
    }
    if (col === "Playtime") {
      hosts[hostId || "groupCraft"].appendChild(createSelect(col, PLAYTIME_BUCKETS, playtimeLabel));
      continue;
    }
    const opts = collectUniqueOptions(rows, col);
    hosts[hostId || "groupCraft"].appendChild(createSelect(col, opts));
  }

  // Quality controls live in the toolbar as always-visible toggles (D3), not in
  // the panel: "4★ & up" (binary threshold stored in activeFilters so
  // rowMatchesFilters stays untouched) + "Rated only".
  const ratingChip = document.getElementById("chipRatingMin");
  const ratedChip = document.getElementById("chipRatedOnly");
  if (ratingChip) ratingChip.addEventListener("click", () => {
    if (isEmpty(activeFilters[RATING_FILTER_FIELD])) activeFilters[RATING_FILTER_FIELD] = "4";
    else delete activeFilters[RATING_FILTER_FIELD];
    currentPage = 1;
    applyFiltersNow();
  });
  if (ratedChip) ratedChip.addEventListener("click", () => {
    ratedOnly = !ratedOnly;
    currentPage = 1;
    applyFiltersNow();
  });
  const commentsChip = document.getElementById("chipHasComments");
  if (commentsChip) commentsChip.addEventListener("click", () => {
    hasCommentsOnly = !hasCommentsOnly;
    currentPage = 1;
    applyFiltersNow();
  });

  $$("#filtersPanel select").forEach(sel => sel.addEventListener("change", handleFilterChange));

  // Disclosure button — replaces the old always-open panel + Apply/Clear buttons.
  // Filters apply live on change (that was always the behavior); Apply was a no-op.
  const fBtn = document.getElementById("filtersBtn");
  const fPanel = document.getElementById("filtersPanel");
  if (fBtn && fPanel){
    fBtn.addEventListener("click", () => {
      const open = fPanel.hidden;
      fPanel.hidden = !open;
      fBtn.setAttribute("aria-expanded", String(open));
    });
  }
  const emptyClear = document.getElementById("emptyClear");
  if (emptyClear) emptyClear.addEventListener("click", clearAllFilters);
}

function readFiltersFromUI(){
  const newFilters={};
  $$("#filtersPanel select").forEach(sel => { const col=sel.name; const val=sel.value; if (!isEmpty(val)) newFilters[col]=val; });
  // The toolbar's rating toggle lives outside the panel — preserve its entry.
  const ratingVal = activeFilters[RATING_FILTER_FIELD];
  if (!isEmpty(ratingVal)) newFilters[RATING_FILTER_FIELD] = ratingVal;
  activeFilters=newFilters;
}

function handleFilterChange(){ readFiltersFromUI(); currentPage=1; applyFiltersNow(); }

function clearAllFilters(){
  $$("#filtersPanel select").forEach(s => { s.value = ""; });
  ratedOnly = false;
  hasCommentsOnly = false;
  activeFilters = {};
  if (qEl) qEl.value = "";
  searchTerm = "";
  currentPage = 1;
  applyFiltersNow();
}

/* Read-only facet params (game-details-plan.md §5.5): ?mechanism= &theme= &
   category= &mode= seed the matching filter select — powers the "Explore:"
   links on related games. Same session-only pattern as ?sort/?rated: applied
   to the view, never persisted. Stale values (no longer in the data) are
   ignored — the select stays "Any". */
const FACET_URL_PARAMS = {
  mechanism: "Main Mechanism",
  theme: "Theme",
  category: "Game Category",
  mode: "Gameplay Mode",
};

function seedFacetsFromUrl(){
  const params = new URLSearchParams(location.search);
  let seeded = false;
  for (const [param, column] of Object.entries(FACET_URL_PARAMS)) {
    const val = params.get(param);
    if (!val) continue;
    const sel = $$("#filtersPanel select").find(s => s.name === column);
    if (sel && [...sel.options].some(o => o.value === val)) {
      sel.value = val;
      seeded = true;
    }
  }
  if (seeded) readFiltersFromUI();
}

/* ---------- Active filter chips + count badge (ui-update-plan.md §4.2) ----------
   Collapsible panel must never cause amnesia: every applied filter renders as a
   removable chip above the results, plus one Clear all. */
const CHIP_LABELS = {
  "Number of Players": "Players", "Playtime": "Playtime", "Age Range": "Age",
  "Theme": "Theme", "Main Mechanism": "Mechanism", "Gameplay Complexity": "Complexity",
  "Curated Lists": "List", "PnP Crafting Challenge Level": "Crafting",
  "Free or Paid": "Cost", "Release Year": "Year", "Languages": "Language",
};

function activeFilterEntries(){
  // Panel filters only — the rating toggles carry their own visible state
  // in the toolbar (aria-pressed) and never appear in the chips row.
  return Object.entries(activeFilters)
    .filter(([k, v]) => !isEmpty(v) && k !== RATING_FILTER_FIELD);
}

function chipText(key, value){
  const label = CHIP_LABELS[key] || key;
  const v = key === "Playtime" ? formatPlaytime(value) : key === "Number of Players" ? formatPlayers(value) : value;
  return `${label}: ${v}`;
}

/* Toolbar quality toggles reflect state (aria-pressed) wherever it changes */
function syncQualityChips(){
  const ratingChip = document.getElementById("chipRatingMin");
  const ratedChip = document.getElementById("chipRatedOnly");
  const commentsChip = document.getElementById("chipHasComments");
  if (ratingChip) ratingChip.setAttribute("aria-pressed", String(!isEmpty(activeFilters[RATING_FILTER_FIELD])));
  if (ratedChip) ratedChip.setAttribute("aria-pressed", String(ratedOnly));
  if (commentsChip) commentsChip.setAttribute("aria-pressed", String(hasCommentsOnly));
}

function updateFiltersCount(){
  const badge = document.getElementById("filtersCount");
  if (!badge) return;
  const n = activeFilterEntries().length;
  badge.hidden = n === 0;
  badge.textContent = String(n);
}

function renderActiveChips(){
  const wrap = document.getElementById("activeChips");
  if (!wrap) return;
  wrap.innerHTML = "";
  const entries = activeFilterEntries();
  wrap.hidden = entries.length === 0;
  if (!entries.length) return;

  for (const [key, value] of entries){
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    const labelSpan = document.createElement("span");
    labelSpan.className = "chip-label";
    labelSpan.textContent = chipText(key, value);
    const x = document.createElement("span");
    x.className = "chip-x";
    x.setAttribute("aria-hidden", "true");
    x.textContent = "×";
    chip.append(labelSpan, x);
    chip.setAttribute("aria-label", "Remove filter: " + chipText(key, value));
    chip.addEventListener("click", () => {
      const sel = $$("#filtersPanel select").find(s => s.name === key);
      if (sel) sel.value = "";
      readFiltersFromUI();
      currentPage = 1;
      applyFiltersNow();
    });
    wrap.appendChild(chip);
  }

  const clear = document.createElement("button");
  clear.type = "button";
  clear.className = "chip chip-clear";
  clear.textContent = "Clear all";
  clear.addEventListener("click", clearAllFilters);
  wrap.appendChild(clear);
}

const handleSearch = debounce(() => { searchTerm=qEl.value.trim(); currentPage=1; applyFiltersNow(); }, 220);

let ratedOnly = URL_PARAMS.get("rated") === "1"; // "Rated games only" filter (checkbox in the filters panel; seedable via ?rated=1)
let hasCommentsOnly = false; // "Has comments" toolbar toggle (game-details-plan.md §6)

function rowMatchesFilters(row){
  if (ratedOnly) {
    const st = voteStatFor(row);
    if (!st) return false; // no votes yet -> hidden when the box is checked
  }
  if (hasCommentsOnly && commentCountFor(row) === 0) return false;
  for (const [col,val] of Object.entries(activeFilters)){
    const cell=row[col];
    if (col===RATING_FILTER_FIELD){
      const st=voteStatFor(row);
      const min=parseFloat(val);
      if (!st || !(st.avg>=min)) return false; // unrated games fail any rating threshold
      continue;
    }
    if (col===FREEPAID_FIELD){ if (!freePaidMatch(cell,val)) return false; continue; }
    if (MULTIVALUE_FIELDS.has(col)){ if (!multivalueContains(cell,val)) return false; continue; }
    if (NUMERIC_FIELDS.has(col)){ if (!numberEquals(cell,val)) return false; continue; }
    // D-F1/D-F2: curated matchers — player-count containment + cumulative
    // playtime buckets (js/gamedata.js), not raw-value range overlap.
    if (col === "Number of Players"){ if (!playersMatchOption(cell,val)) return false; continue; }
    if (col === "Playtime"){ if (!playtimeFits(cell,val)) return false; continue; }
    if (RANGEISH_FIELDS.has(col)){ if (!rangeMatches(cell,val)) return false; continue; }
    if (!exactOrContains(cell,val)) return false;
  }
  if (!isEmpty(searchTerm)){
    const q=searchTerm.toLowerCase();
    const hit=SEARCH_FIELDS.some(f => String(row[f]||"").toLowerCase().includes(q));
    if (!hit) return false;
  }
  return true;
}

/* ---------- Sorting ---------- */

function safeLower(s){ return String(s || "").toLowerCase(); }

/* ---------- Ratings (voting-plan.md) ---------- */
const RATING_FILTER_FIELD = "Minimum rating";
// Lowered 3 -> 1 at launch (2026-12-19) so "Top rated" works from the first vote;
// counts always show next to averages, and a Bayesian/damped average is the
// principled fix if thin-data noise ever matters (voting-plan.md §6.1).
const MIN_VOTES_FOR_TOP_RATED = 1;
let voteStats = new Map(); // gameKey -> { votes, avg }

async function loadVoteStats(){
  try {
    const res = await fetch("/data/vote-counts.csv", { cache: "no-cache" });
    if (!res.ok) return;
    const text = await res.text();
    if (!text.trim() || typeof Papa === "undefined") return;
    const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
    for (const r of parsed.data){
      const key = normalizeStr(r["Game Key"]);
      if (!key) continue;
      const votes = parseInt(r["Votes"], 10) || 0;
      const avg = parseFloat(r["Avg Rating"]);
      if (votes > 0) voteStats.set(key, { votes, avg: Number.isFinite(avg) ? avg : 0 });
    }
  } catch { /* no ratings yet — badges simply absent */ }
}

function voteStatFor(row){ return voteStats.get(gameKeyOf(row["Game Title"])) || null; }

/* ---------- Comments (game-details-plan.md §6) ----------
   Approved-comment counts per game key — powers the "Has comments" toggle,
   the comment indicator on cards/list, and the "Most commented" sort. */
let commentCounts = new Map(); // gameKey -> approved comment count

async function loadCommentCounts(){
  try {
    const res = await fetch("/data/comments.csv", { cache: "no-cache" });
    if (!res.ok) return;
    const text = await res.text();
    if (!text.trim() || typeof Papa === "undefined") return;
    const parsed = Papa.parse(text, { header: true, skipEmptyLines: true });
    for (const r of parsed.data){
      const key = normalizeStr(r["Game Key"]);
      if (!key) continue;
      commentCounts.set(key, (commentCounts.get(key) || 0) + 1);
    }
  } catch { /* no comments yet — indicators simply absent */ }
}

function commentCountFor(row){ return commentCounts.get(gameKeyOf(row["Game Title"])) || 0; }

function sortRows(rows){
  // "Rated only" chip on -> same order as "Top rated" (most votes first),
  // regardless of the dropdown selection (Martin, 2026-12-26).
  const effective = ratedOnly ? "top-rated" : sortBy;

  const byTitle = (a, b) => safeLower(a["Game Title"]).localeCompare(safeLower(b["Game Title"]), undefined, {numeric:true, sensitivity:"base"});
  const byYearAsc  = (a, b) => (parseNumber(a["Release Year"]) ??  Infinity) - (parseNumber(b["Release Year"]) ??  Infinity);

  // Newest = last rows appended to games.csv (row index descending)
  if (effective === "newest") return rows.slice().sort((a, b) => (b._idx ?? 0) - (a._idx ?? 0));

  if (effective === "az") return rows.slice().sort((a,b) => byTitle(a,b));
  if (effective === "release-asc") {
    return rows.slice().sort((a,b) => {
      const d = byYearAsc(a,b);
      return d !== 0 ? d : byTitle(a,b);
    });
  }
  if (effective === "top-rated") {
    // Most votes first, then higher average, then A-Z; games under the vote
    // minimum rank last (voting-plan.md §6.1). Vote count is the primary key
    // for "Top rated" and for the "Rated only" view (Martin, 2026-12-26).
    const statOf = (r) => { const s = voteStatFor(r); return s && s.votes >= MIN_VOTES_FOR_TOP_RATED ? s : null; };
    return rows.slice().sort((a,b) => {
      const sa = statOf(a), sb = statOf(b);
      if (sa && sb) return (sb.votes - sa.votes) || (sb.avg - sa.avg) || byTitle(a,b);
      if (sa) return -1;
      if (sb) return 1;
      return byTitle(a,b);
    });
  }
  if (effective === "most-commented") {
    // Approved-comment count first; ties alphabetical (game-details-plan.md §6)
    return rows.slice().sort((a,b) => {
      const d = commentCountFor(b) - commentCountFor(a);
      return d !== 0 ? d : byTitle(a,b);
    });
  }
  return rows.slice().sort((a,b) => (a._idx ?? 0) - (b._idx ?? 0));
}

/* ---------- Pagination UI (ellipses + page count) ---------- */

/* Sort context for the results meta line (ui-update-plan.md §4.5) */
const SORT_LABELS = {
  newest: "Newest", az: "A–Z",
  "release-asc": "Release Year (oldest)", "top-rated": "Top rated",
  "most-commented": "Most commented"
};

function renderPager(total, totalPages) {
  const effective = ratedOnly ? "top-rated" : sortBy;
  const sortNote = SORT_LABELS[effective] ? ` • sorted by ${SORT_LABELS[effective]}` : "";
  resultsMetaEl.textContent = total === 0
    ? `0 games${sortNote}`
    : `${total.toLocaleString()} game${total === 1 ? "" : "s"}${sortNote} • Page ${currentPage} of ${totalPages}`;

  pagerEl.hidden = totalPages <= 1;

  const makePageBtn = (p, { current = false } = {}) => {
    const btn = document.createElement("button");
    btn.textContent = String(p);
    if (current) btn.setAttribute("aria-current", "page");
    btn.addEventListener("click", () => {
      if (p !== currentPage) {
        currentPage = p;
        applyFiltersNow(false);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
    return btn;
  };

  const makeEllipsis = () => {
    const span = document.createElement("span");
    span.textContent = "…";
    span.setAttribute("aria-hidden", "true");
    return span;
  };

  pageNumsEl.innerHTML = "";

  if (totalPages >= 1) {
    pageNumsEl.appendChild(makePageBtn(1, { current: currentPage === 1 }));

    const windowSize = 2;
    const start = Math.max(2, currentPage - windowSize);
    const end = Math.min(totalPages - 1, currentPage + windowSize);

    if (start > 2) pageNumsEl.appendChild(makeEllipsis());
    for (let p = start; p <= end; p++) {
      pageNumsEl.appendChild(makePageBtn(p, { current: p === currentPage }));
    }
    if (end < totalPages - 1) pageNumsEl.appendChild(makeEllipsis());

    if (totalPages >= 2) {
      pageNumsEl.appendChild(makePageBtn(totalPages, { current: currentPage === totalPages }));
    }
  }

  const prevBtn = pagerEl.querySelector('[data-page="prev"]');
  const nextBtn = pagerEl.querySelector('[data-page="next"]');
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
}

function wirePagerButtons(totalPages){
  const prev = pagerEl.querySelector('[data-page="prev"]');
  const next = pagerEl.querySelector('[data-page="next"]');
  if (prev) prev.onclick = () => {
    if (currentPage > 1) { currentPage--; applyFiltersNow(false); window.scrollTo({top:0, behavior:"smooth"}); }
  };
  if (next) next.onclick = () => {
    if (currentPage < totalPages) { currentPage++; applyFiltersNow(false); window.scrollTo({top:0, behavior:"smooth"}); }
  };
}

/* ---------- App flow ---------- */

function paginate(rows){
  const total=rows.length;
  const totalPages=Math.max(1, Math.ceil(total / PAGE_SIZE));
  currentPage=Math.min(Math.max(1,currentPage), totalPages);
  const start=(currentPage-1)*PAGE_SIZE;
  const pageRows=rows.slice(start, start+PAGE_SIZE);
  return { total, totalPages, pageRows };
}

function badge(text){ const b=document.createElement("span"); b.className="badge"; b.textContent=text; return b; }
function commentBadge(n){
  const b = document.createElement("span");
  b.className = "badge comment-badge";
  b.textContent = "\u{1F4AC} " + n;
  const label = n + " comment" + (n === 1 ? "" : "s");
  b.setAttribute("aria-label", label);
  b.title = label;
  return b;
}

/* Full-width divider row for the top-rated view: rated block above, unrated
   (alphabetical) below. role=listitem keeps the role="list" section valid. */
function makeCardsDivider(){
  const div = document.createElement("div");
  div.className = "cards-divider";
  div.setAttribute("role", "listitem");
  const span = document.createElement("span");
  span.textContent = "Not yet rated — shown alphabetically";
  div.appendChild(span);
  return div;
}
function linkBtn(href,label){ const a=document.createElement("a"); a.href=href; a.target="_blank"; a.rel="noopener"; a.textContent=label; return a; }

/* ---------- Top-rated shelf (ui-update-plan.md §4.1) ----------
   Curated band above the catalog: games with >= MIN_VOTES_FOR_TOP_RATED
   votes, ranked avg desc -> votes desc -> title. Below SHELF_MIN_RATED
   rated games the head/row hide themselves and the invite line stands alone. */
const SHELF_SIZE = 6;
const SHELF_MIN_RATED = 3;

/* D5 option C: the shelf meta carries a time-boxed launch announcement.
   After this date the prefix disappears on its own — no cleanup needed. */
const RATINGS_LAUNCH_ANNOUNCE_UNTIL = "2027-01-10";

/* Pretty-URL href for a game row (game-sharing-plan.md §4.5); falls back to
   the legacy ?id= form if the slug map somehow lacks an entry. */
function prettyGameHref(r){
  const slug = idxToSlug.get(r._idx);
  return slug ? `/game/${slug}/` : `/game.html?id=${encodeURIComponent(r._idx)}`;
}

function buildShelf(){
  const section = document.getElementById("topRated");
  const head = document.getElementById("topRatedHead");
  const row = document.getElementById("topRatedRow");
  const metaEl = document.getElementById("topRatedMeta");
  if (!section || !head || !row || !metaEl) return;

  const rated = rawRows
    .map(r => ({ row: r, stat: voteStatFor(r) }))
    .filter(x => x.stat && x.stat.votes >= MIN_VOTES_FOR_TOP_RATED)
    .sort((a, b) =>
      (b.stat.avg - a.stat.avg) ||
      (b.stat.votes - a.stat.votes) ||
      safeLower(a.row["Game Title"]).localeCompare(safeLower(b.row["Game Title"]), undefined, { numeric: true, sensitivity: "base" }));

  section.hidden = false;

  if (rated.length < SHELF_MIN_RATED) {
    head.hidden = true;
    row.hidden = true;
    return;
  }

  const totalVotes = rated.reduce((n, x) => n + x.stat.votes, 0);
  // Launch-window copy (D5 option C): "new" sits next to the proof, then it fades
  const announced = Date.now() < Date.parse(RATINGS_LAUNCH_ANNOUNCE_UNTIL);
  metaEl.textContent = "";
  if (announced) {
    const prefix = document.createElement("span");
    prefix.className = "tr-meta-new";
    prefix.textContent = "Ratings just launched — ";
    metaEl.appendChild(prefix);
  }
  metaEl.appendChild(document.createTextNode(
    `${rated.length} game${rated.length === 1 ? "" : "s"} rated • ${totalVotes} rating${totalVotes === 1 ? "" : "s"}`));

  row.innerHTML = "";
  rated.slice(0, SHELF_SIZE).forEach((x, i) => {
    const r = x.row;
    const title = normalizeStr(r["Game Title"]) || "Untitled";

    const card = document.createElement("a");
    card.className = "tr-card";
    card.href = prettyGameHref(r);
    card.setAttribute("role", "listitem");

    const rank = document.createElement("span");
    rank.className = "tr-rank";
    rank.textContent = String(i + 1).padStart(2, "0");
    rank.setAttribute("aria-hidden", "true");

    const cover = document.createElement("div");
    cover.className = "tr-cover";
    const imgURL = getImageUrl(r);
    if (imgURL) {
      const img = document.createElement("img");
      img.src = imgURL;
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => { img.remove(); cover.classList.add("no-img"); };
      cover.appendChild(img);
    } else {
      cover.classList.add("no-img");
    }
    const fallback = document.createElement("span");
    fallback.className = "tr-cover-fallback";
    fallback.textContent = title;
    fallback.setAttribute("aria-hidden", "true");
    cover.appendChild(fallback);

    const h = document.createElement("h3");
    h.className = "tr-title";
    h.textContent = title;

    card.append(rank, cover, h);

    const ratingEl = ratingDisplayEl(x.stat);
    if (ratingEl) card.append(ratingEl);

    const metaLine = [formatPlayers(r["Number of Players"]), formatPlaytime(r["Playtime"])]
      .filter(Boolean).join(" • ");
    if (metaLine) {
      const ml = document.createElement("div");
      ml.className = "tr-meta-line";
      ml.textContent = metaLine;
      card.append(ml);
    }

    row.appendChild(card);
  });
}

function renderCards(rows){
  const asList = currentView === "list";
  cardsEl.classList.toggle("list", asList);
  cardsEl.innerHTML = "";

  const frag = document.createDocumentFragment();
  let prevRated = false;
  let dividerPlaced = false;
  for (const r of rows) {
    // Top-rated view: separate the rated block from the unrated tail so the
    // alphabetical fallback is self-explanatory instead of looking mis-sorted.
    if (sortBy === "top-rated" && !dividerPlaced && prevRated && !voteStatFor(r)) {
      frag.appendChild(makeCardsDivider());
      dividerPlaced = true;
    }
    prevRated = Boolean(voteStatFor(r));

    const li = document.createElement("article");
    li.className = "card";
    li.setAttribute("role", "listitem");

    const title     = normalizeStr(r["Game Title"]) || "Untitled";
    const mechanism = normalizeStr(r["Main Mechanism"]);
    const shortDesc = normalizeStr(r["One-Sentence Short Description"]);
    const category  = normalizeStr(r["Game Category"]);
    const players   = normalizeStr(r["Number of Players"]);
    const playtime  = normalizeStr(r["Playtime"]);
    const imgURL    = getImageUrl(r);
    const detailsHref = prettyGameHref(r);

    // Make entire card clickable, but allow inner links to work
    li.addEventListener("click", (e) => {
      if (e.target.closest("a")) return; // don't hijack link clicks
      location.href = detailsHref;
    });
    li.classList.add("is-clickable");

    // Thumbnail
    let thumbWrap = null;
    if (imgURL) {
      thumbWrap = document.createElement("div");
      thumbWrap.className = "thumb";
      const img = document.createElement("img");
      img.src = imgURL;
      img.alt = title;
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => thumbWrap.remove();
      thumbWrap.appendChild(img);
    }

    const h = document.createElement("h3");
    const hLink = document.createElement("a");
    hLink.href = detailsHref;
    hLink.textContent = title;
    h.appendChild(hLink);

    const subtitle = document.createElement("div"); subtitle.className = "subtitle"; subtitle.textContent = mechanism || "—";
    const desc = document.createElement("div"); desc.className = "desc"; desc.textContent = shortDesc || normalizeStr(r["Long Description"]).slice(0, 180);

    const meta = document.createElement("div"); meta.className = "meta";
    if (category) meta.appendChild(badge(category));
    if (players)  meta.appendChild(badge(formatPlayers(players)));
    if (playtime) meta.appendChild(badge(formatPlaytime(playtime)));
    const cc = commentCountFor(r);
    if (cc) meta.appendChild(commentBadge(cc));
    const ratingEl = ratingDisplayEl(voteStatFor(r) || { votes: 0, avg: 0 });

    const links = document.createElement("div"); links.className = "links";
    const dl1 = normalizeStr(r["Download Link"]); const dl2 = normalizeStr(r["Secondary Download Link"]);
    if (dl1) links.appendChild(linkBtn(dl1, "Download"));
    if (dl2) links.appendChild(linkBtn(dl2, "Alt link"));

    if (asList) {
      if (thumbWrap) li.append(thumbWrap);

      // right-side content column
      const body = document.createElement("div");
      body.className = "list-body";

      const header = document.createElement("div");
      header.className = "list-header";
      header.append(h);
      if (ratingEl) header.append(ratingEl);
      header.append(subtitle);

      body.append(header);

      if (desc && desc.textContent.trim()) body.append(desc);
      if (meta && meta.childElementCount) body.append(meta);
      if (links && links.childElementCount) {
        links.classList.add("list-actions");
        body.append(links);
      }

      li.append(body);
    } else {
      if (thumbWrap) li.append(thumbWrap);
      li.append(h);
      if (ratingEl) li.append(ratingEl);
      li.append(subtitle, desc, meta, links);
    }

    frag.appendChild(li);
  }
  cardsEl.appendChild(frag);
}

function applyFiltersNow(showBusy=true){
  if (showBusy) mainEl.setAttribute("aria-busy","true");

  // 1) filter
  filteredRows = rawRows.filter(rowMatchesFilters);

  // 2) sort (relevance = CSV order via _idx)
  const sorted = sortRows(filteredRows);

  // 3) paginate
  const { total, totalPages, pageRows } = paginate(sorted);

  // 4) render
  const emptyEl = document.getElementById("emptyState");
  if (pageRows.length === 0){
    cardsEl.innerHTML = "";
    if (emptyEl) emptyEl.hidden = false;
  } else {
    if (emptyEl) emptyEl.hidden = true;
    renderCards(pageRows);
  }
  renderPager(total, totalPages);
  wirePagerButtons(totalPages);
  renderActiveChips();
  updateFiltersCount();
  syncQualityChips();

  mainEl.setAttribute("aria-busy","false");
}

function setView(mode){
  currentView=mode; localStorage.setItem("viewMode", mode);
  if (mode==="list"){
    viewListBtn.classList.add("active"); viewListBtn.setAttribute("aria-pressed","true");
    viewCardsBtn.classList.remove("active"); viewCardsBtn.setAttribute("aria-pressed","false");
  } else {
    viewCardsBtn.classList.add("active"); viewCardsBtn.setAttribute("aria-pressed","true");
    viewListBtn.classList.remove("active"); viewListBtn.setAttribute("aria-pressed","false");
  }
  applyFiltersNow(false);
}

/* ---------- Init ---------- */
(async function init(){
  document.getElementById("year").textContent=new Date().getFullYear();

  initThemeToggle();

  // Search field and clear button
  installClearButton(qEl);
  qEl.addEventListener("input", handleSearch);

  // View toggles
  viewCardsBtn.addEventListener("click",()=>setView("cards"));
  viewListBtn.addEventListener("click",()=>setView("list"));
  setView(currentView==="list" ? "list" : "cards");

  // Sort control
  if (sortEl) {
    sortEl.value = sortBy;
    sortEl.addEventListener("change", () => {
      sortBy = sortEl.value;
      localStorage.setItem("sortBy", sortBy);
      currentPage = 1;
      applyFiltersNow();
    });
  }

  // Load rating + comment aggregates (non-fatal; badges/sort degrade gracefully)
  await loadVoteStats();
  await loadCommentCounts();

  // Load CSV
  const csvText = await fetch(CSV_URL).then(r=>r.text());
  const parsed = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.replace(/^\uFEFF/, "").trim(),
  });

  const csvHeaders = parsed.meta.fields || [];
  const headerMap = buildHeaderMap(csvHeaders);

  // Build rows and stamp stable CSV order index
  rawRows = parsed.data.map((row, i) => {
    const obj = remapRow(row, headerMap);
    obj._idx = i; // preserve original CSV order
    return obj;
  });

  // Pretty-URL slug map for link building (game-sharing-plan.md §4.5)
  idxToSlug = idxToSlugMap(rawRows);

  buildFiltersUI(rawRows);
  buildShelf();
  seedFacetsFromUrl();
  applyFiltersNow();
})();