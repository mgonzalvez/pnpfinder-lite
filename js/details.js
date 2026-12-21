/* PnPFinder — Game Details page (Phase 1 hero: poster + at-a-glance chips + hero
   rating; overview uses "Long Description"/alias with duplicate suppression; theme
   toggle). See game-details-plan.md §4. */

import { gameKeyOf } from "./gamekey.js";
import { ratingDisplayEl } from "./rating-display.js";
import { renderRelated } from "./related.js";
import { buildSlugMap } from "./slug.js";

const CSV_URL = "/data/games.csv";
const VOTES_URL = "/data/vote-counts.csv";

/* Canonicalization & parsing helpers (match script.js) */
const MULTIVALUE_SEP = /[;,|]/;
const toKey = (s) => String(s ?? "")
  .replace(/^\uFEFF/, "")
  .normalize("NFKC")
  .trim()
  .toLowerCase()
  .replace(/[\u2018\u2019\u201C\u201D]/g, "'")
  .replace(/[^a-z0-9]+/g, "");

const COLUMNS = [
  "Game Title","Designer","Publisher","Free or Paid","Price","Number of Players","Playtime","Age Range",
  "Theme","Main Mechanism","Secondary Mechanism","Gameplay Complexity","Gameplay Mode","Game Category",
  "PnP Crafting Challenge Level","One-Sentence Short Description","Long Description","Download Link",
  "Secondary Download Link","Print Components","Other Components","Languages","Release Year","Game Image",
  "Curated Lists","Report Dead Link"
];

const OFFICIAL_KEY_BY_NAME = new Map(COLUMNS.map(name => [name, toKey(name)]));
const NAME_BY_OFFICIAL_KEY = new Map(COLUMNS.map(name => [toKey(name), name]));

/* Theme toggle (shared behavior) */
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
  const saved = localStorage.getItem(THEME_KEY) || "dark";
  setTheme(saved, btn);
  btn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    setTheme(next, btn);
  });
}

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

    // Image aliases → "Game Image"
    if (k==="image" || k==="img" || k==="thumbnail" || k==="thumb" ||
        k==="cover" || k==="gameimage" || k==="imageurl" || k==="imgurl") {
      map.set(k, "Game Image"); continue;
    }

    // Long description aliases → "Long Description"
    if (k==="gamedescription" || k==="description" || k==="longdesc" || k==="longdescription") {
      map.set(k, "Long Description"); continue;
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

function normalizeStr(v){ return (v ?? "").toString().trim(); }

/* Display formatters (match script.js — ui-update-plan.md §4.4) */
function formatPlayers(v){
  const s = normalizeStr(v);
  if (!s) return "";
  return s === "1" ? "1 player" : `${s} players`;
}
function formatPlaytime(v){
  return normalizeStr(v).replace(/\s*mins?(?:utes)?\b/i, " min");
}

/* Image helpers (match script.js) */
function firstUrlLike(raw) {
  if (!raw) return "";
  const parts = String(raw)
    .split(MULTIVALUE_SEP)
    .map(s => s.trim().replace(/^['"]|['"]$/g, ""));
  for (const p of parts) if (/^https?:\/\//i.test(p)) return p;
  for (const p of parts) if (/^\/\//.test(p)) return "https:" + p;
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

/* DOM */
const $ = (s, p=document) => p.querySelector(s);

const mainEl = $("#detailMain");
const articleEl = $("#gameDetail");
const notFoundEl = $("#notFound");

const posterEl = $("#detailPoster");
const posterFallbackEl = $("#detailPosterFallback");
const titleEl = $("#detailTitle");
const bylineEl = $("#detailByline");

const shortDescEl = $("#shortDesc");
const longDescEl = $("#longDesc");

const primaryDlEl = $("#primaryDownload");
const secondaryDlEl = $("#secondaryDownload");
const reportEl = $("#reportLink");

const fields = {
  freePaid: $("#freePaid"),
  price: $("#price"),
  releaseYear: $("#releaseYear"),
  players: $("#players"),
  playtime: $("#playtime"),
  ageRange: $("#ageRange"),
  theme: $("#theme"),
  mainMech: $("#mainMech"),
  secondaryMech: $("#secondaryMech"),
  complexity: $("#complexity"),
  mode: $("#mode"),
  category: $("#category"),
  crafting: $("#crafting"),
  languages: $("#languages"),
};

/* ---------- vote aggregates for the hero rating (game-details-plan.md D-G5) ---------- */
let voteStats = null; // Map<gameKey,{votes,avg}>; null = counts unavailable

function parseVoteCounts(text){
  if (!text || typeof Papa === "undefined") return null;
  try {
    const map = new Map();
    const rows = Papa.parse(text, { header: true, skipEmptyLines: true }).data;
    for (const r of rows) {
      const k = String(r["Game Key"] || "").trim();
      if (!k) continue;
      const votes = parseInt(r["Votes"], 10) || 0;
      const avg = parseFloat(r["Avg Rating"]);
      map.set(k, { votes, avg: Number.isFinite(avg) ? avg : 0 });
    }
    return map;
  } catch { return null; }
}

function fill(el, text){ el.textContent = normalizeStr(text) || "—"; }
function mailtoReport(title, id, dl1, dl2){
  const subject = encodeURIComponent(`Dead link report: ${title}`);
  const body = encodeURIComponent(
`Hello PnPFinder team,

One or more download links appear broken.

Game: ${title}
ID: ${id}
Link 1: ${dl1 || "(none)"}
Link 2: ${dl2 || "(none)"}

(Please include any details here.)`
  );
  return `mailto:help@pnpfinder.com?subject=${subject}&body=${body}`;
}

function renderDetail(row){
  // Title + byline (designer • publisher • year)
  fill(titleEl, row["Game Title"]);
  const designer = normalizeStr(row["Designer"]);
  const publisher = normalizeStr(row["Publisher"]);
  const year = normalizeStr(row["Release Year"]);
  bylineEl.textContent = [designer, publisher, year].filter(Boolean).join(" • ");

  // Short description (one-liner) shown under image block
  const shortText = normalizeStr(row["One-Sentence Short Description"]);
  fill(shortDescEl, shortText);

  // Overview: prefer "Long Description"; omit when it merely echoes the lead (§4.7)
  const longPref = normalizeStr(row["Long Description"]) || normalizeStr(row["Game Description"]);
  const overviewEl = $("#overviewSection");
  if (longPref && longPref !== shortText) {
    longDescEl.textContent = "";
    for (const part of longPref.split(/\n\s*\n/)) {
      const t = part.trim();
      if (!t) continue;
      const p = document.createElement("p");
      p.textContent = t;
      longDescEl.appendChild(p);
    }
    if (overviewEl) overviewEl.hidden = false;
  } else if (overviewEl) {
    overviewEl.hidden = true;
  }

  // Hero: at-a-glance chips + rating display (or the unrated invitation)
  renderChips(row);
  renderHeroRate(row);

  // Facts
  fill(fields.freePaid, row["Free or Paid"]);
  const priceText = normalizeStr(row["Price"]);
  const priceRow = $("#priceRow");
  if (priceText) {
    fill(fields.price, priceText);
    if (priceRow) priceRow.hidden = false;
  }
  fill(fields.releaseYear, row["Release Year"]);
  fill(fields.players, row["Number of Players"]);
  fill(fields.playtime, row["Playtime"]);
  fill(fields.ageRange, row["Age Range"]);
  fill(fields.theme, row["Theme"]);
  fill(fields.mainMech, row["Main Mechanism"]);
  fill(fields.secondaryMech, row["Secondary Mechanism"]);
  fill(fields.complexity, row["Gameplay Complexity"]);
  fill(fields.mode, row["Gameplay Mode"]);
  fill(fields.category, row["Game Category"]);
  fill(fields.crafting, row["PnP Crafting Challenge Level"]);
  fill(fields.languages, row["Languages"]);

  // Components as pill lists (§4.6); section omitted when empty
  renderComponents("printComponents", "printComponentsWrap", row["Print Components"]);
  renderComponents("otherComponents", "otherComponentsWrap", row["Other Components"]);
  const compSection = $("#componentsSection");
  if (compSection) {
    compSection.hidden = !(normalizeStr(row["Print Components"]) || normalizeStr(row["Other Components"]));
  }

  // Poster image (§4.1); fallback = titled placeholder on missing/broken art
  const title = normalizeStr(row["Game Title"]);
  if (posterFallbackEl) posterFallbackEl.textContent = title;
  const url = getImageUrl(row);
  if (url) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    // Eager, not lazy: the poster is above the fold and is this page's LCP
    // element — lazy's intersection gating only delays it (badly in
    // throttled tabs).
    img.loading = "eager";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => { img.remove(); if (posterEl) posterEl.classList.add("no-img"); };
    if (posterEl) posterEl.appendChild(img);
  } else if (posterEl) {
    posterEl.classList.add("no-img");
  }

  // Downloads below image
  const dl1 = normalizeStr(row["Download Link"]);
  const dl2 = normalizeStr(row["Secondary Download Link"]);

  if (dl1) {
    primaryDlEl.href = dl1;
  } else {
    primaryDlEl.href = "#";
    primaryDlEl.setAttribute("aria-disabled","true");
    primaryDlEl.classList.add("disabled");
  }

  if (dl2) {
    secondaryDlEl.href = dl2;
    secondaryDlEl.hidden = false;
  } else {
    secondaryDlEl.hidden = true;
  }

  // Report mailto (the link lives in the back-nav now, D-G3)
  const id = new URLSearchParams(location.search).get("id") || "";
  reportEl.href = mailtoReport(title || "Unknown Game", id, dl1, dl2);

  // Reveal
  articleEl.hidden = false;
  mainEl.setAttribute("aria-busy","false");
  // Announce the real title (vote.js reads the flag / waits for this event;
  // reading the <h2> placeholder would resolve with "Game Title"). The flag
  // exists because details.js can finish before vote.js evaluates (module race).
  window.__pnpGameLoadedTitle = title;
  window.dispatchEvent(new CustomEvent("pnp:game-loaded", {
    detail: { title: window.__pnpGameLoadedTitle },
  }));
}

/* ---------- hero pieces (game-details-plan.md Phase 1) ---------- */
function renderChips(row){
  const wrap = $("#detailChips");
  if (!wrap) return;
  wrap.textContent = "";
  const chips = [];
  const cost = normalizeStr(row["Free or Paid"]);
  if (cost) chips.push({ text: cost, free: cost === "Free", sr: "Cost: " });
  const players = formatPlayers(row["Number of Players"]);
  if (players) chips.push({ text: players });
  const playtime = formatPlaytime(row["Playtime"]);
  if (playtime) chips.push({ text: playtime });
  const theme = normalizeStr(row["Theme"]);
  if (theme) chips.push({ text: theme });
  const mech = normalizeStr(row["Main Mechanism"]);
  if (mech) chips.push({ text: mech });
  for (const c of chips) {
    const el = document.createElement("span");
    el.className = "fact-chip" + (c.free ? " fact-chip-free" : "");
    if (c.sr) {
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = c.sr;
      el.appendChild(sr);
    }
    el.appendChild(document.createTextNode(c.text));
    wrap.appendChild(el);
  }
}

function renderHeroRate(row){
  const wrap = $("#detailRate");
  if (!wrap) return;
  wrap.textContent = "";
  // Counts unavailable → say nothing rather than claim "unrated"
  if (voteStats === null) return;
  const key = gameKeyOf(normalizeStr(row["Game Title"]));
  const st = key ? voteStats.get(key) : null;
  if (st && st.votes > 0) {
    const el = ratingDisplayEl(st);
    if (el) {
      el.classList.add("rd-hero");
      wrap.appendChild(el);
    }
  } else {
    const p = document.createElement("p");
    p.className = "unrated-note";
    p.appendChild(document.createTextNode("Not yet rated — "));
    const a = document.createElement("a");
    a.href = "#ratePanel";
    a.textContent = "be the first →";
    p.appendChild(a);
    wrap.appendChild(p);
  }
}

function renderComponents(listId, wrapId, raw){
  const ul = $("#" + listId);
  const wrap = $("#" + wrapId);
  if (!ul || !wrap) return;
  ul.textContent = "";
  const items = normalizeStr(raw).split(MULTIVALUE_SEP).map(s => s.trim()).filter(Boolean);
  for (const it of items) {
    const li = document.createElement("li");
    li.textContent = it;
    ul.appendChild(li);
  }
  wrap.hidden = items.length === 0;
}
/* Boot */
(async function init(){
  $("#year").textContent = new Date().getFullYear();

  initThemeToggle();

  const idParam = new URLSearchParams(location.search).get("id");
  const idx = idParam != null ? parseInt(idParam, 10) : NaN;
  // Pretty-URL pages (game-sharing-plan.md §4.3) carry their slug on <body>;
  // resolution happens after the CSV loads (slug -> row, collision-aware).
  const gameSlug = (document.body && document.body.dataset.gameSlug) || "";

  const csvText = await fetch(CSV_URL).then(r=>r.text());
  // Hero rating needs aggregates; a failed fetch leaves voteStats null (the hero
  // says nothing rather than claiming "unrated"). vote.js fetches the same CSV
  // for its own summary — small file; contracts kept separate on purpose (§4.10).
  const votesText = await fetch(VOTES_URL, { cache: "no-cache" })
    .then(r => (r.ok ? r.text() : null))
    .catch(() => null);
  voteStats = parseVoteCounts(votesText);
  const parsed = Papa.parse(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.replace(/^\uFEFF/, "").trim(),
  });

  const csvHeaders = parsed.meta.fields || [];
  const headerMap = buildHeaderMap(csvHeaders);
  const rows = parsed.data.map((row, i) => {
    const obj = remapRow(row, headerMap);
    obj._idx = i;
    return obj;
  });

  // Resolve the row: pretty-URL slug (canonical) or legacy ?id= row index.
  let row = null;
  if (gameSlug) {
    row = buildSlugMap(rows).get(gameSlug) || null;
  } else if (Number.isFinite(idx) && idx >= 0 && idx < rows.length) {
    row = rows[idx];
  }

  if (!row) {
    articleEl.hidden = true;
    notFoundEl.hidden = false;
    mainEl.setAttribute("aria-busy","false");
    window.__pnpGameNotFound = true;
    window.dispatchEvent(new CustomEvent("pnp:game-not-found"));
    return;
  }

  renderDetail(row);
  renderRelated(row, rows, voteStats);
  // Real title for ?id= visitors too (crawlers get it from the generated pages)
  document.title = `${normalizeStr(row["Game Title"]) || "Game"} — PnPFinder`;
})();
