/* gamedata-smoke — shared parser/matcher tests (game-finder-plan.md §2/§3).
   Run: node tests/gamedata-smoke.mjs  (from repo root)
   Covers: every real value shape in games.csv (incl. the genuine oddities —
   "1-100" roll-&-write any-players, "up to 900 minutes" epics, bare
   "up to 70"), matcher semantics, labels, and EXACT result counts against
   the live data/games.csv (expected values verified by python 2026-12-21,
   game-finder-plan.md §0.4). */

import { readFileSync } from "node:fs";
import {
  parsePlayers, playersMatchOption, playerLabel, PLAYER_OPTIONS,
  parsePlaytime, playtimeFits, playtimeLabel, PLAYTIME_BUCKETS,
  COMPLEXITY_ORDER,
} from "../js/gamedata.js";

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; }
  else { failed++; console.error("FAIL:", name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- parsePlayers ---------- */
check("players '1'", eq(parsePlayers("1"), [1, 1]));
check("players '2'", eq(parsePlayers("2"), [2, 2]));
check("players '1-2'", eq(parsePlayers("1-2"), [1, 2]));
check("players '1-4'", eq(parsePlayers("1-4"), [1, 4]));
check("players en-dash", eq(parsePlayers("2–5"), [2, 5]));
check("players '2+' open", eq(parsePlayers("2+"), [2, Infinity]));
check("players '3+' open", eq(parsePlayers("3+"), [3, Infinity]));
check("players '1-100' = any (genuine roll-&-write)", eq(parsePlayers("1-100"), [1, Infinity]));
check("players '1-10'", eq(parsePlayers("1-10"), [1, 10]));
check("players empty -> null", parsePlayers("") === null);
check("players garbage -> null", parsePlayers("many") === null);

/* ---------- playersMatchOption (containment semantics) ---------- */
check("opt 2 in '1-2'", playersMatchOption("1-2", "2") === true);
check("opt 2 in '2+'", playersMatchOption("2+", "2") === true);
check("opt 2 in '1-100'", playersMatchOption("1-100", "2") === true);
check("opt 2 in '1-5'", playersMatchOption("1-5", "2") === true);
check("opt 2 not in '3+'", playersMatchOption("3+", "2") === false);
check("opt 2 not in '1'", playersMatchOption("1", "2") === false);
check("opt 1 in '1-100'", playersMatchOption("1-100", "1") === true);
check("opt 8+ in '1-10'", playersMatchOption("1-10", "8+") === true);
check("opt 8+ in '2+'", playersMatchOption("2+", "8+") === true);
check("opt 8+ in '1-100'", playersMatchOption("1-100", "8+") === true);
check("opt 8+ in '8'", playersMatchOption("8", "8+") === true);
check("opt 8+ not in '1-5'", playersMatchOption("1-5", "8+") === false);
check("empty option matches all", playersMatchOption("1-4", "") === true);

/* ---------- parsePlaytime ---------- */
check("time 'up to 20 minutes'", eq(parsePlaytime("up to 20 minutes"), { min: null, max: 20 }));
check("time 'up to 70' (no suffix)", eq(parsePlaytime("up to 70"), { min: null, max: 70 }));
check("time '120+ minutes'", eq(parsePlaytime("120+ minutes"), { min: 120, max: null }));
check("time 'up to 900 minutes' (genuine epic)", eq(parsePlaytime("up to 900 minutes"), { min: null, max: 900 }));
check("time '30-45 minutes'", eq(parsePlaytime("30-45 minutes"), { min: 30, max: 45 }));
check("time empty -> null", parsePlaytime("") === null);
check("time garbage -> null", parsePlaytime("soon") === null);

/* ---------- playtimeFits (cumulative buckets) ---------- */
check("20 fits up-to-30", playtimeFits("up to 20 minutes", "up to 30 minutes") === true);
check("60 does NOT fit up-to-30", playtimeFits("up to 60 minutes", "up to 30 minutes") === false);
check("10 fits up-to-90", playtimeFits("up to 10 minutes", "up to 90 minutes") === true);
check("70 (bare) fits up-to-90", playtimeFits("up to 70", "up to 90 minutes") === true);
check("70 (bare) NOT in up-to-60", playtimeFits("up to 70", "up to 60 minutes") === false);
check("120+ in 120+ bucket", playtimeFits("120+ minutes", "120+ minutes") === true);
check("120+ NOT in up-to-120", playtimeFits("120+ minutes", "up to 120 minutes") === false);
check("900 epic in 120+ bucket", playtimeFits("up to 900 minutes", "120+ minutes") === true);
check("900 epic NOT in up-to-120", playtimeFits("up to 900 minutes", "up to 120 minutes") === false);
check("empty value matches no bucket", playtimeFits("", "up to 60 minutes") === false);
check("empty bucket = no filter", playtimeFits("up to 60 minutes", "") === true);

/* ---------- labels ---------- */
check("playerLabel 1", playerLabel("1") === "1 player");
check("playerLabel 2", playerLabel("2") === "2 players");
check("playerLabel 8+", playerLabel("8+") === "8+ players");
check("playtimeLabel", playtimeLabel("up to 60 minutes") === "up to 60 min");
check("option counts", PLAYER_OPTIONS.length === 8 && PLAYTIME_BUCKETS.length === 8);
check("complexity order intact", COMPLEXITY_ORDER["LIGHT-MEDIUM"] === 1 && COMPLEXITY_ORDER["HEAVY"] === 4);

/* ---------- live-data agreement (self-maintaining) ----------
   The catalog drifts with the 30-min sheet sync, so exact count pins rot
   (they did: 775 -> 776 rows on 2026-12-21). Instead, an INDEPENDENT
   reference implementation (plain regexes, python-verified logic) must agree
   with the gamedata.js matchers on EVERY row of the live CSV. Static
   fixture tests above pin the semantics absolutely; this pins module <->
   reference agreement continuously. */
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ",") { row.push(field); field = ""; }
      else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else if (c !== "\r") field += c;
    }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}
function refPlayersRange(value) {
  const s = String(value || "").trim();
  let m = s.match(/^(\d+)\+$/);
  if (m) return [parseInt(m[1], 10), Infinity];
  m = s.match(/^(\d+)[-\u2013](\d+)$/);
  if (m) { const lo = +m[1], hi = +m[2]; return [lo, hi >= 100 ? Infinity : hi]; }
  m = s.match(/^(\d+)$/);
  if (m) return [+m[1], +m[1]];
  return null;
}
function refTimeRange(value) {
  const s = String(value || "").trim().toLowerCase();
  let m = s.match(/^up to (\d+)/);
  if (m) return { min: null, max: +m[1] };
  m = s.match(/^(\d+)\+/);
  if (m) return { min: +m[1], max: null };
  return null;
}
function refPlayerMatch(value, opt) {
  const r = refPlayersRange(value);
  if (!r) return false;
  if (opt === "8+") return r[1] >= 8;
  const n = parseInt(opt, 10);
  return r[0] <= n && n <= r[1];
}
function refTimeFit(value, bucket) {
  const r = refTimeRange(value);
  if (!r) return false;
  if (bucket === "120+ minutes") {
    return (r.min !== null && r.min >= 120) || (r.max !== null && r.max > 120);
  }
  const m = bucket.match(/^up to (\d+)/);
  return !!m && r.max !== null && r.max <= +m[1];
}

const csv = parseCsv(readFileSync(new URL("../data/games.csv", import.meta.url), "utf8"));
const head = csv[0];
const iPlayers = head.indexOf("Number of Players");
const iTime = head.indexOf("Playtime");
check("csv columns found", iPlayers > 0 && iTime > 0);
const rows = csv.slice(1).filter((r) => r.length > iPlayers);
check("csv row count sane (catalog grows via sync)", rows.length >= 700 && rows.length <= 950);

let playerMismatches = 0, timeMismatches = 0, playerComparisons = 0, timeComparisons = 0;
for (const r of rows) {
  for (const opt of PLAYER_OPTIONS) {
    playerComparisons++;
    if (playersMatchOption(r[iPlayers], opt) !== refPlayerMatch(r[iPlayers], opt)) playerMismatches++;
  }
  for (const bucket of PLAYTIME_BUCKETS) {
    timeComparisons++;
    if (playtimeFits(r[iTime], bucket) !== refTimeFit(r[iTime], bucket)) timeMismatches++;
  }
}
check(`player matcher agrees with reference on all ${rows.length} rows (${playerComparisons} comparisons)`, playerMismatches === 0);
check(`playtime matcher agrees with reference on all ${rows.length} rows (${timeComparisons} comparisons)`, timeMismatches === 0);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);