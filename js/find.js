/* PnPFinder — interactive game finder ("concierge"; game-finder-plan.md Phase 2).
   Six-question wizard (D-F3/D-F4): hard constraints (players, time, cost)
   eliminate, soft answers (brainy, vibe/theme, play style/mechanism) rank,
   community quality breaks ties (never a gate). Results reuse the
   related-games card language with reason chips naming what matched.
   Pure functions (hardMatches, softScore, findGames, reasonChips, encodeQ,
   decodeQ, QUESTIONS) are exported for tests/find-smoke.mjs. */

import { parsePlayers, playersMatchOption, playtimeFits, COMPLEXITY_ORDER } from "./gamedata.js";
import { gameKeyOf } from "./gamekey.js";
import { ratingDisplayEl } from "./rating-display.js";
import { idxToSlugMap } from "./slug.js";

const CSV_URL = "/data/games.csv";
const VOTES_URL = "/data/vote-counts.csv";
const MAX_RESULTS = 12; // D-F5
const SEP = /[;,|/]/;

/* ---------- questions (D-F4) ----------
   Theme/mechanism options use the data's own vocabulary (top-N by frequency)
   so matching is exact-token, no substring traps ("Nature" must not match
   "Supernatural" — tokens are whole phrases after splitting). */
const THEME_OPTIONS = [
  "Fantasy", "Science Fiction", "Animals", "Nature", "Historical",
  "Horror", "War", "Abstract", "Dungeon Crawl", "City Building",
];
const MECH_OPTIONS = [
  "Roll & Write", "Dice Rolling", "Hand Management", "Card Play",
  "Tile Placement", "Set Collection", "Push Your Luck", "Deck Building",
  "Worker Placement", "Puzzle Solving",
];
/* "Roll & Write" covers the data's "Flip & Write / Roll & Write" family */
const MECH_FAMILY = { "Roll & Write": ["roll & write", "flip & write"] };

export const QUESTIONS = [
  { id: "players", kind: "single", title: "Who's playing?",
    hint: "Solo night, a two-player duel, or the whole table?",
    options: [
      { value: "solo", label: "Solo" },
      { value: "2", label: "2 players" },
      { value: "3-4", label: "3–4 players" },
      { value: "5+", label: "5 or more" },
    ] },
  { id: "time", kind: "single", title: "How much time?",
    hint: "An evening, a lunch break, or a whole weekend?",
    options: [
      { value: "30", label: "Up to 30 min" },
      { value: "60", label: "Up to 60 min" },
      { value: "90", label: "Up to 90 min" },
      { value: "120+", label: "120+ min — epic" },
    ] },
  { id: "brainy", kind: "single", title: "How brainy?",
    hint: "Light means low upkeep, not low quality.",
    options: [
      { value: "light", label: "Light" },
      { value: "medium", label: "Medium" },
      { value: "heavy", label: "Heavy" },
    ] },
  { id: "themes", kind: "multi", title: "What's the vibe?",
    hint: "Pick any that appeal — or skip.",
    options: THEME_OPTIONS.map(v => ({ value: v, label: v })) },
  { id: "mechanisms", kind: "multi", title: "What kind of play?",
    hint: "How the game feels at the table.",
    options: MECH_OPTIONS.map(v => ({ value: v, label: v })) },
  { id: "cost", kind: "single", title: "Free or paid?",
    hint: "Most of the library is free; name-your-price counts as free.",
    options: [
      { value: "free", label: "Free" },
      { value: "any", label: "Free or paid" },
    ] },
];

/* ---------- helpers (family convention: duplicate, don't couple) ---------- */
function normalizeStr(v){ return (v ?? "").toString().trim(); }
function tokenList(raw){
  return normalizeStr(raw).toLowerCase().split(SEP).map(s => s.trim()).filter(Boolean);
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
function qualityFactor(voteStats, row){
  if (!voteStats) return 0;
  const key = gameKeyOf(normalizeStr(row["Game Title"]));
  const st = key ? voteStats.get(key) : null;
  if (!st || st.votes <= 0) return 0;
  const avg = Math.min(5, Math.max(0, st.avg || 0)) / 5;
  return avg * Math.min(1, Math.log(1 + st.votes) / Math.log(11));
}

/* ---------- matching (pure; exported for tests) ---------- */

/* Hard constraints eliminate (D-F5). Players: containment/intersection by
   answer band; time: cumulative fits-within (gamedata.js); cost: free +
   name-your-price count as free. */
export function hardMatches(row, answers) {
  if (answers.players) {
    const r = parsePlayers(row["Number of Players"]);
    if (!r) return false;
    if (answers.players === "solo") {
      if (r[0] > 1) return false;
    } else if (answers.players === "3-4") {
      if (!(r[0] <= 4 && r[1] >= 3)) return false;
    } else if (answers.players === "5+") {
      if (!(r[1] >= 5)) return false;
    } else if (!playersMatchOption(row["Number of Players"], answers.players)) {
      return false;
    }
  }
  if (answers.time) {
    const bucket = answers.time === "120+" ? "120+ minutes" : `up to ${answers.time} minutes`;
    if (!playtimeFits(row["Playtime"], bucket)) return false;
  }
  if (answers.cost === "free") {
    const v = String(row["Free or Paid"] || "").toLowerCase();
    if (!(v.includes("free") || v.includes("name your price"))) return false;
  }
  return true;
}

/* Soft scoring (D-F5): complexity adjacency + theme/mechanism recall +
   solo-mode bonus + quality tie-break. Weights sum to 1.0; a skipped
   question simply contributes 0 for everyone (ranking falls through to the
   next signal — skip-everything yields top-rated games, gracefully). */
const W_BRAINY = 0.25, W_THEMES = 0.30, W_MECH = 0.25, W_MODE = 0.10, W_QUALITY = 0.10;
const BRAINY_TARGET = { light: 0, medium: 2, heavy: 4 };

export function softScore(row, answers, voteStats) {
  let score = 0;
  if (answers.brainy && BRAINY_TARGET[answers.brainy] != null) {
    const o = COMPLEXITY_ORDER[normalizeStr(row["Gameplay Complexity"]).toUpperCase()];
    if (o != null) score += W_BRAINY * Math.max(0, 1 - Math.abs(o - BRAINY_TARGET[answers.brainy]) / 2);
  }
  if (answers.themes && answers.themes.length) {
    const toks = new Set(tokenList(row["Theme"]));
    const hit = answers.themes.filter(t => toks.has(String(t).toLowerCase())).length;
    score += W_THEMES * (hit / answers.themes.length);
  }
  if (answers.mechanisms && answers.mechanisms.length) {
    const toks = new Set(tokenList(row["Main Mechanism"] + ";" + row["Secondary Mechanism"]));
    let hit = 0;
    for (const m of answers.mechanisms) {
      const accepted = MECH_FAMILY[m] || [String(m).toLowerCase()];
      if (accepted.some(a => toks.has(a))) hit++;
    }
    score += W_MECH * (hit / answers.mechanisms.length);
  }
  if (answers.players === "solo") {
    const mode = String(row["Gameplay Mode"] || "").toLowerCase();
    if (mode.includes("solo")) score += W_MODE;
  }
  return score + W_QUALITY * qualityFactor(voteStats, row);
}

/* Rank, cap, and flag thin-result relaxation (D-F5): fewer than 3 hard
   matches => ignore the hard filters, show the closest soft matches with a
   plain note instead of an empty page. */
export function findGames(rows, answers, voteStats) {
  const hard = rows.filter(r => hardMatches(r, answers));
  const relaxed = hard.length < 3;
  const pool = relaxed ? rows : hard;
  const scored = pool.map(row => {
    const quality = qualityFactor(voteStats, row);
    return { row, score: softScore(row, answers, voteStats), quality };
  });
  scored.sort((a, b) =>
    (b.score - a.score) ||
    (b.quality - a.quality) ||
    normalizeStr(a.row["Game Title"]).localeCompare(normalizeStr(b.row["Game Title"]), undefined, { numeric: true, sensitivity: "base" }));
  return {
    results: scored.slice(0, MAX_RESULTS),
    relaxed,
    hardCount: hard.length,
    total: rows.length,
  };
}

/* Reason chips per result: what the user answered that this game matches
   (players, time, first matching theme, first matching mechanism, brainy). */
const PLAYER_CHIP = { solo: "Solo", "2": "2 players", "3-4": "3–4 players", "5+": "5+ players" };
export function reasonChips(row, answers) {
  const chips = [];
  if (answers.players && PLAYER_CHIP[answers.players]) chips.push(PLAYER_CHIP[answers.players]);
  if (answers.time) chips.push(answers.time === "120+" ? "120+ min" : `Up to ${answers.time} min`);
  const ttoks = new Set(tokenList(row["Theme"]));
  for (const t of answers.themes || []) {
    if (ttoks.has(String(t).toLowerCase())) { chips.push(t); break; }
  }
  const mtoks = new Set(tokenList(row["Main Mechanism"] + ";" + row["Secondary Mechanism"]));
  for (const m of answers.mechanisms || []) {
    const accepted = MECH_FAMILY[m] || [String(m).toLowerCase()];
    if (accepted.some(a => mtoks.has(a))) { chips.push(m); break; }
  }
  if (answers.brainy) chips.push(answers.brainy.charAt(0).toUpperCase() + answers.brainy.slice(1));
  return chips.slice(0, 4);
}

/* ---------- deep links (D-F7): ?q=players,time,brainy,themes|,mechs|,cost ---------- */
function slugPart(v){
  return String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
export function encodeQ(answers) {
  return QUESTIONS.map(q => {
    const a = answers[q.id];
    if (q.kind === "multi") return (a || []).map(slugPart).join("|");
    return slugPart(a);
  }).join(",");
}
export function decodeQ(q) {
  const answers = { players: "", time: "", brainy: "", themes: [], mechanisms: [], cost: "" };
  const slots = String(q || "").split(",");
  QUESTIONS.forEach((question, i) => {
    const slot = (slots[i] ?? "").trim();
    if (!slot) return;
    if (question.kind === "multi") {
      answers[question.id] = slot.split("|").map(s => s.trim()).filter(Boolean)
        .map(s => {
          const opt = question.options.find(o => slugPart(o.value) === s);
          return opt ? opt.value : null;
        })
        .filter(Boolean);
    } else {
      const opt = question.options.find(o => slugPart(o.value) === slot);
      if (opt) answers[question.id] = opt.value;
    }
  });
  return answers;
}

/* ---------- wizard + results (DOM) ---------- */
const answers = { players: "", time: "", brainy: "", themes: [], mechanisms: [], cost: "" };
let currentQ = 0;
let allRows = [];
let voteStats = new Map();
let slugByIdx = new Map();

const $ = (id) => document.getElementById(id);

function renderQuestion() {
  const q = QUESTIONS[currentQ];
  const total = QUESTIONS.length;
  $("findProgress").textContent = `Question ${currentQ + 1} of ${total}`;
  $("findBarFill").style.width = `${Math.round(((currentQ + 1) / total) * 100)}%`;
  $("quizQuestion").textContent = q.title;
  $("quizHint").textContent = q.hint || "";
  $("quizBack").hidden = currentQ === 0;
  $("quizNext").hidden = q.kind !== "multi";
  $("quizSkip").textContent = currentQ === total - 1 ? "See matches" : "Skip";

  const host = $("quizOptions");
  host.textContent = "";
  host.setAttribute("role", q.kind === "multi" ? "group" : "radiogroup");
  for (const opt of q.options) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "find-option";
    b.textContent = opt.label;
    const selected = q.kind === "multi"
      ? (answers[q.id] || []).includes(opt.value)
      : answers[q.id] === opt.value;
    if (q.kind === "multi") b.setAttribute("aria-pressed", String(selected));
    else { b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(selected)); }
    b.addEventListener("click", () => {
      if (q.kind === "multi") {
        const cur = new Set(answers[q.id] || []);
        if (cur.has(opt.value)) cur.delete(opt.value); else cur.add(opt.value);
        answers[q.id] = [...cur];
        renderQuestion();
      } else {
        answers[q.id] = opt.value;
        advance();
      }
    });
    host.appendChild(b);
  }
  $("quizQuestion").focus({ preventScroll: false });
}

function advance() {
  if (currentQ < QUESTIONS.length - 1) { currentQ++; renderQuestion(); }
  else showResults();
}
function back() {
  if (currentQ > 0) { currentQ--; renderQuestion(); }
}
function skip() {
  const q = QUESTIONS[currentQ];
  answers[q.id] = q.kind === "multi" ? [] : "";
  advance();
}

function answerRecap() {
  const parts = [];
  if (answers.players) parts.push(PLAYER_CHIP[answers.players] || answers.players);
  if (answers.time) parts.push(answers.time === "120+" ? "120+ min" : `up to ${answers.time} min`);
  if (answers.brainy) parts.push(answers.brainy.charAt(0).toUpperCase() + answers.brainy.slice(1));
  for (const t of answers.themes || []) parts.push(t);
  for (const m of answers.mechanisms || []) parts.push(m);
  if (answers.cost === "free") parts.push("Free");
  return parts.join(" · ");
}

function showResults() {
  const { results, relaxed, total } = findGames(allRows, answers, voteStats);
  const recap = answerRecap();

  $("wizardView").hidden = true;
  $("resultsView").hidden = false;

  $("resultsSummary").textContent = results.length
    ? `${results.length} game${results.length === 1 ? "" : "s"} from ${total}${recap ? ` — matched on: ${recap}` : " — the community's top rated, to start"}`
    : `No games match yet${recap ? ` (${recap})` : ""}`;

  const note = $("relaxNote");
  if (relaxed && results.length) {
    note.hidden = false;
    note.textContent = "Nothing matches all your picks — these are the closest from the full library.";
  } else {
    note.hidden = true;
  }

  const grid = $("resultsGrid");
  grid.textContent = "";
  for (const { row: r } of results) {
    const title = normalizeStr(r["Game Title"]) || "Untitled";
    const card = document.createElement("a");
    card.className = "tr-card";
    const slug = slugByIdx.get(r._idx);
    card.href = slug ? `/game/${slug}/` : `/game.html?id=${encodeURIComponent(r._idx)}`;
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

    const chips = reasonChips(r, answers);
    if (chips.length) {
      const rs = document.createElement("div");
      rs.className = "tr-reason";
      for (const c of chips) {
        const pill = document.createElement("span");
        pill.className = "reason-chip";
        pill.textContent = c;
        rs.appendChild(pill);
      }
      card.appendChild(rs);
    }

    const key = gameKeyOf(title);
    const st = key ? voteStats.get(key) : null;
    const ratingEl = st && st.votes > 0 ? ratingDisplayEl(st) : null;
    if (ratingEl) card.append(ratingEl);

    const players = normalizeStr(r["Number of Players"]);
    const playtime = normalizeStr(r["Playtime"]).replace(/\s*mins?(?:utes)?\b/i, " min");
    const metaLine = [players ? `${players}${players === "1" ? " player" : " players"}` : "", playtime].filter(Boolean).join(" • ");
    if (metaLine) {
      const ml = document.createElement("div");
      ml.className = "tr-meta-line";
      ml.textContent = metaLine;
      card.append(ml);
    }

    grid.appendChild(card);
  }

  // Shareable deep link (D-F7)
  const q = encodeQ(answers);
  const url = q ? `/find.html?q=${encodeURIComponent(q)}` : "/find.html";
  history.replaceState(null, "", url);
  $("resultsHeading").focus?.();
}

function showWizard() {
  $("resultsView").hidden = true;
  $("wizardView").hidden = false;
  currentQ = 0;
  renderQuestion();
}

/* ---------- theme toggle (matches script.js pattern) ---------- */
const THEME_KEY = "***";
function setTheme(theme, buttonEl) {
  const t = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", t);
  const tcMeta = document.querySelector('meta[name="theme-color"]');
  if (tcMeta) tcMeta.setAttribute("content", t === "light" ? "#f4f7fb" : "#090b10");
  try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* storage blocked */ }
  if (buttonEl) {
    const isLight = t === "light";
    buttonEl.textContent = isLight ? "Light" : "Dark";
    buttonEl.title = isLight ? "Switch to dark mode" : "Switch to light mode";
    buttonEl.setAttribute("aria-pressed", String(isLight));
  }
}
function initThemeToggle() {
  const btn = $("themeToggle");
  if (!btn) return;
  let saved = "dark";
  try { saved = localStorage.getItem(THEME_KEY) || "dark"; } catch (e) { /* storage blocked */ }
  setTheme(saved, btn);
  btn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    setTheme(next, btn);
  });
}

/* ---------- boot ---------- */
async function boot() {
  const yearEl = $("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  initThemeToggle();
  $("quizBack").addEventListener("click", back);
  $("quizSkip").addEventListener("click", skip);
  $("quizNext").addEventListener("click", advance);
  $("adjustBtn").addEventListener("click", showWizard);
  $("restartBtn").addEventListener("click", () => {
    answers.players = ""; answers.time = ""; answers.brainy = "";
    answers.themes = []; answers.mechanisms = []; answers.cost = "";
    history.replaceState(null, "", "/find.html");
    showWizard();
  });

  try {
    const [gamesRes, votesRes] = await Promise.all([
      fetch(CSV_URL, { cache: "no-cache" }),
      fetch(VOTES_URL, { cache: "no-cache" }),
    ]);
    const gamesText = await gamesRes.text();
    const votesText = votesRes.ok ? await votesRes.text() : "";

    const gamesParsed = Papa.parse(gamesText, { header: true, skipEmptyLines: true });
    allRows = gamesParsed.data.map((r, i) => { r._idx = i; return r; });
    slugByIdx = idxToSlugMap(allRows);

    if (votesText) {
      const votesParsed = Papa.parse(votesText, { header: true, skipEmptyLines: true });
      for (const r of votesParsed.data) {
        const key = normalizeStr(r["Game Key"]);
        if (!key) continue;
        const votes = parseInt(r["Votes"], 10) || 0;
        const avg = parseFloat(r["Avg Rating"]);
        if (votes > 0) voteStats.set(key, { votes, avg: Number.isFinite(avg) ? avg : 0 });
      }
    }
  } catch (e) {
    $("findProgress").textContent = "Couldn't load the game library — please retry.";
    return;
  }

  // Deep link (D-F7): ?q=... jumps straight to results with answers restored
  const params = new URLSearchParams(location.search);
  const q = params.get("q");
  if (q) {
    const decoded = decodeQ(q);
    Object.assign(answers, decoded);
    showResults();
  } else {
    renderQuestion();
  }
}

/* node-safe: tests import the pure functions without a DOM */
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
}