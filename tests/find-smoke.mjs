/* find-smoke — concierge scoring & logic tests (game-finder-plan.md Phase 2).
   Run: node tests/find-smoke.mjs  (from repo root)
   Covers: question structure, hard-constraint semantics (player bands,
   cumulative time, free/NP cost), soft scoring (complexity adjacency,
   theme/mechanism recall incl. the Roll-&-Write family, solo-mode bonus,
   quality tie-break), thin-result relaxation, reason chips, and
   ?q= deep-link encode/decode round-trips. */

import {
  QUESTIONS, hardMatches, softScore, findGames, reasonChips, encodeQ, decodeQ,
} from "../js/find.js";

let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) passed++;
  else { failed++; console.error("FAIL:", name); }
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---------- fixtures (identity key last — the related-smoke lesson) ---------- */
const base = {
  "Gameplay Complexity": "LIGHT", "Gameplay Mode": "", "Free or Paid": "Free",
  "Game Image": "", "Secondary Mechanism": "",
};
const A = { ...base, _idx: 0, "Game Title": "Test Solo Fantasy", "Number of Players": "1-2",
  "Playtime": "up to 30 minutes", "Theme": "Fantasy;Animals", "Main Mechanism": "Deck Building",
  "Gameplay Mode": "Solo/Competitive" };
const B = { ...base, _idx: 1, "Game Title": "Test War Epic", "Number of Players": "2-7",
  "Playtime": "up to 120 minutes", "Gameplay Complexity": "HEAVY", "Theme": "War",
  "Main Mechanism": "Dice Rolling", "Gameplay Mode": "Competitive", "Free or Paid": "Paid" };
const C = { ...base, _idx: 2, "Game Title": "Test Sci Epic", "Number of Players": "1",
  "Playtime": "up to 900 minutes", "Gameplay Complexity": "MEDIUM-HEAVY", "Theme": "Science Fiction",
  "Main Mechanism": "Worker Placement", "Free or Paid": "Name your price" };
const D = { ...base, _idx: 3, "Game Title": "Test Horror Coop", "Number of Players": "3+",
  "Playtime": "120+ minutes", "Gameplay Complexity": "LIGHT-MEDIUM", "Theme": "Horror",
  "Main Mechanism": "Hand Management", "Gameplay Mode": "Solo" };
const E = { ...base, _idx: 4, "Game Title": "Test Flip Write", "Number of Players": "1-100",
  "Playtime": "up to 20 minutes", "Main Mechanism": "Flip & Write / Roll & Write" };
const rows = [A, B, C, D, E];
const voteStats = new Map([["test_solo_fantasy", { votes: 10, avg: 5.0 }]]);
const noAnswers = { players: "", time: "", brainy: "", themes: [], mechanisms: [], cost: "" };

/* ---------- question structure (D-F4) ---------- */
check("6 questions", QUESTIONS.length === 6);
check("question order", eq(QUESTIONS.map(q => q.id), ["players", "time", "brainy", "themes", "mechanisms", "cost"]));
check("kinds", eq(QUESTIONS.map(q => q.kind), ["single", "single", "single", "multi", "multi", "single"]));
check("cost options", eq(QUESTIONS[5].options.map(o => o.value), ["free", "any"]));

/* ---------- hardMatches: players ---------- */
check("solo: A(1-2) in", hardMatches(A, { players: "solo" }) === true);
check("solo: B(2-7) out", hardMatches(B, { players: "solo" }) === false);
check("solo: C(1) in", hardMatches(C, { players: "solo" }) === true);
check("solo: D(3+) out", hardMatches(D, { players: "solo" }) === false);
check("2: A(1-2) in", hardMatches(A, { players: "2" }) === true);
check("2: B(2-7) in", hardMatches(B, { players: "2" }) === true);
check("2: C(1) out", hardMatches(C, { players: "2" }) === false);
check("2: D(3+) out", hardMatches(D, { players: "2" }) === false);
check("3-4: A(1-2) out", hardMatches(A, { players: "3-4" }) === false);
check("3-4: B(2-7) in", hardMatches(B, { players: "3-4" }) === true);
check("3-4: D(3+) in", hardMatches(D, { players: "3-4" }) === true);
check("5+: B(2-7) in", hardMatches(B, { players: "5+" }) === true);
check("5+: D(3+) in", hardMatches(D, { players: "5+" }) === true);
check("5+: A(1-2) out", hardMatches(A, { players: "5+" }) === false);
check("1-100 matches every count", hardMatches(E, { players: "2" }) === true && hardMatches(E, { players: "5+" }) === true);

/* ---------- hardMatches: time (cumulative) ---------- */
check("30min: A in", hardMatches(A, { time: "30" }) === true);
check("30min: B(120) out", hardMatches(B, { time: "30" }) === false);
check("60min: A in", hardMatches(A, { time: "60" }) === true);
check("60min: C(900 epic) out", hardMatches(C, { time: "60" }) === false);
check("120+: C(900 epic) in", hardMatches(C, { time: "120+" }) === true);
check("120+: D(120+) in", hardMatches(D, { time: "120+" }) === true);
check("120+: B(exactly 120) out", hardMatches(B, { time: "120+" }) === false);

/* ---------- hardMatches: cost ---------- */
check("free: A(Free) in", hardMatches(A, { cost: "free" }) === true);
check("free: B(Paid) out", hardMatches(B, { cost: "free" }) === false);
check("free: C(Name your price) in", hardMatches(C, { cost: "free" }) === true);
check("combined solo+30+free: A only",
  hardMatches(A, { players: "solo", time: "30", cost: "free" }) === true &&
  hardMatches(B, { players: "solo", time: "30", cost: "free" }) === false &&
  hardMatches(C, { players: "solo", time: "30", cost: "free" }) === false &&
  hardMatches(D, { players: "solo", time: "30", cost: "free" }) === false);

/* ---------- softScore ---------- */
check("theme recall: Fantasy A > B",
  softScore(A, { themes: ["Fantasy"] }, null) > softScore(B, { themes: ["Fantasy"] }, null));
check("theme recall scales with picks",
  softScore(A, { themes: ["Fantasy", "War"] }, null) < softScore(A, { themes: ["Fantasy"] }, null));
check("brainy light: A(LIGHT) > C(MED-HEAVY)",
  softScore(A, { brainy: "light" }, null) > softScore(C, { brainy: "light" }, null));
check("brainy medium: D(LIGHT-MEDIUM) > A(LIGHT)",
  softScore(D, { brainy: "medium" }, null) > softScore(A, { brainy: "medium" }, null));
check("unparseable complexity contributes 0",
  softScore({ ...A, "Gameplay Complexity": "" }, { brainy: "light" }, null) === 0);
{
  const withSolo = softScore(A, { players: "solo" }, null);
  const noSolo = softScore(A, { players: "" }, null);
  check("solo-mode bonus = +0.10", Math.abs((withSolo - noSolo) - 0.10) < 1e-9);
}
check("Roll&Write family matches Flip&Write",
  softScore(E, { mechanisms: ["Roll & Write"] }, null) >= 0.25);
check("quality tie-break applied",
  softScore(A, {}, voteStats) > softScore(B, {}, voteStats));

/* ---------- findGames: ranking + relaxation ---------- */
{
  const r = findGames(rows, { players: "solo", time: "30" }, voteStats);
  // hard = A (1-2, 30min) + E (1-100, 20min) — E is a legitimate solo+short match
  check("thin hard set (2) relaxes", r.relaxed === true && r.hardCount === 2);
  check("relaxed ranks best soft match first", r.results[0].row["Game Title"] === "Test Solo Fantasy");
  check("relaxed pool = whole library", r.results.length === 5);
}
{
  const r = findGames(rows, noAnswers, voteStats);
  check("no answers: no relaxation", r.relaxed === false && r.hardCount === 5);
  check("no answers: quality orders (A rated first)", r.results[0].row["Game Title"] === "Test Solo Fantasy");
}
{
  const r = findGames(rows, { players: "solo", time: "60", cost: "free" }, voteStats);
  // hard = A + E only (B/D fail solo, C fails the 60-min cap) -> 2 < 3 relaxes
  check("2 hard matches relaxes", r.relaxed === true && r.hardCount === 2);
}

/* ---------- reasonChips ---------- */
check("chips reflect matched answers", eq(
  reasonChips(A, { players: "2", time: "30", themes: ["Fantasy"], mechanisms: ["Deck Building"], brainy: "light" }),
  ["2 players", "Up to 30 min", "Fantasy", "Deck Building"]));
check("chips empty when nothing matches", eq(reasonChips(A, { themes: ["War"] }), []));
check("chips cap at 4", reasonChips(A, {
  players: "solo", time: "120+", themes: ["Fantasy", "Animals"], mechanisms: ["Deck Building"], brainy: "heavy",
}).length === 4);

/* ---------- deep links (D-F7) ---------- */
{
  const a = { players: "2", time: "60", brainy: "medium", themes: ["Fantasy", "Science Fiction"],
    mechanisms: ["Roll & Write"], cost: "free" };
  const q = encodeQ(a);
  check("encoded q shape", q.includes("fantasy|science-fiction") && q.includes("roll-write"));
  check("round-trip identity", eq(decodeQ(q), a));
}
check("empty q decodes to empty answers", eq(decodeQ(""), noAnswers));
check("partial q keeps rest empty", (() => {
  const d = decodeQ("2,,medium");
  return d.players === "2" && d.brainy === "medium" && d.themes.length === 0 && d.cost === "";
})());

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);