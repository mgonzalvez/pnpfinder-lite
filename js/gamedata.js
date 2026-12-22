/* PnPFinder — shared game-data parsers & matchers (game-finder-plan.md §2).
   One place that understands the real value shapes in games.csv: "1-4",
   "2+", "1-100" (genuine roll-&-write "any players", confirmed by Martin
   2026-12-21), "up to 60 minutes", "120+ minutes", and the genuine
   "up to 900 minutes" 15-hour epics. ES module: browser (script.js, find.js)
   and node tests import the same file. */

export const COMPLEXITY_ORDER = {
  "LIGHT": 0, "LIGHT-MEDIUM": 1, "MEDIUM": 2, "MEDIUM-HEAVY": 3, "HEAVY": 4,
};

/* ---------- player counts ---------- */

/* "1-4" -> [1,4]; "2+" -> [2,Infinity]; "1-100" -> [1,Infinity] (genuine
   roll-&-write value meaning any player count). Returns null when unparseable. */
export function parsePlayers(value) {
  const s = String(value || "").trim();
  if (!s) return null;
  let m = s.match(/^(\d+)\s*\+$/);
  if (m) return [parseInt(m[1], 10), Infinity];
  m = s.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  if (m) {
    const lo = parseInt(m[1], 10);
    const hi = parseInt(m[2], 10);
    return [lo, hi >= 100 ? Infinity : hi];
  }
  m = s.match(/^(\d+)$/);
  if (m) { const n = parseInt(m[1], 10); return [n, n]; }
  return null;
}

/* Filter options are clean counts, not the raw overlapping range values
   (game-finder-plan.md D-F1). The value flows through activeFilters as-is. */
export const PLAYER_OPTIONS = ["1", "2", "3", "4", "5", "6", "7", "8+"];

export function playerLabel(v) {
  return v === "1" ? "1 player" : `${v} players`;
}

/* Counts match by containment: option "2" => every game playable with 2
   ("2", "1-2", "2+", "1-4", "1-100"... all qualify). "8+" matches any range
   that includes or extends past 8 ("2+", "1-10", "1-100", "8"). */
export function playersMatchOption(value, option) {
  const opt = String(option || "").trim();
  if (!opt) return true;
  const r = parsePlayers(value);
  if (!r) return false;
  if (opt.endsWith("+")) {
    const n = parseInt(opt, 10);
    return Number.isFinite(n) ? r[1] >= n : false;
  }
  const n = parseInt(opt, 10);
  return Number.isFinite(n) ? r[0] <= n && n <= r[1] : false;
}

/* ---------- playtime ---------- */

/* "up to 60 minutes" -> {min:null, max:60}; "120+ minutes" -> {min:120,
   max:null}; "30-45 minutes" -> {min:30, max:45}. Note: the "min" suffix is
   OPTIONAL — the data contains a bare "up to 70". Null when unparseable. */
export function parsePlaytime(value) {
  const s = String(value || "").trim().toLowerCase();
  if (!s) return null;
  let m = s.match(/^up to (\d+)/);
  if (m) return { min: null, max: parseInt(m[1], 10) };
  m = s.match(/^(\d+)\s*\+/);
  if (m) return { min: parseInt(m[1], 10), max: null };
  m = s.match(/^(\d+)\s*[-–—]\s*(\d+)\s*min/);
  if (m) return { min: parseInt(m[1], 10), max: parseInt(m[2], 10) };
  return null;
}

/* Curated cumulative buckets (D-F2). "up to N" = fits within N; "120+" =
   doesn't fit "up to 120" — the 120+ games AND the genuine 900-minute
   epics both land there, correctly. */
export const PLAYTIME_BUCKETS = [
  "up to 10 minutes", "up to 20 minutes", "up to 30 minutes",
  "up to 45 minutes", "up to 60 minutes", "up to 90 minutes",
  "up to 120 minutes", "120+ minutes",
];

export function playtimeLabel(bucket) {
  return String(bucket || "").replace(/\s*minutes?$/, " min");
}

export function playtimeFits(value, bucket) {
  const b = String(bucket || "").trim();
  if (!b) return true;
  const r = parsePlaytime(value);
  if (!r) return false;
  if (b.startsWith("120+")) {
    if (r.min !== null) return r.min >= 120;
    return r.max !== null && r.max > 120;
  }
  const m = b.match(/^up to (\d+)/);
  if (!m) return false;
  return r.max !== null && r.max <= parseInt(m[1], 10);
}
