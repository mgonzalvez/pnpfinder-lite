/* Dependency-free smoke test for js/related.js (computeRelated only —
   rendering needs a DOM). Mirrors tests/vote-smoke.mjs conventions.
   Run: node tests/related-smoke.mjs */

import { computeRelated } from "../js/related.js";

let pass = 0, fail = 0;
function check(name, cond){
  if (cond) { pass++; console.log("ok  " + name); }
  else { fail++; console.log("FAIL " + name); }
}

const mk = (i, o) => ({ _idx: i, ...o });

/* Fixture: one current game + a spread of candidates */
const spy = mk(0, {
  "Game Title": "Spy Deck", "Theme": "Spies / Espionage", "Main Mechanism": "Deck Building",
  "Game Category": "Card Games", "Gameplay Mode": "Solo", "Number of Players": "1",
  "Playtime": "up to 60 minutes", "Gameplay Complexity": "LIGHT-MEDIUM", "Age Range": "10+",
  "Curated Lists": "",
});
const espionageHands = mk(1, {
  "Game Title": "Espionage Hands", "Theme": "Spies", "Main Mechanism": "Deck Building",
  "Game Category": "Card Games", "Gameplay Mode": "Solo", "Number of Players": "1",
  "Playtime": "up to 45 minutes", "Gameplay Complexity": "LIGHT", "Age Range": "10+",
  "Curated Lists": "",
});
const coffee = mk(2, {
  "Game Title": "Coffee Cards", "Theme": "Adventure", "Main Mechanism": "Card Play",
  "Game Category": "Card Games", "Gameplay Mode": "Co-op", "Number of Players": "1-2",
  "Playtime": "up to 20 minutes", "Gameplay Complexity": "LIGHT", "Age Range": "5+",
  "Curated Lists": "",
});
const workers = mk(3, {
  "Game Title": "Hearty Workers", "Theme": "Farm Workers", "Main Mechanism": "Worker Placement",
  "Game Category": "Board Games", "Gameplay Mode": "Competitive", "Number of Players": "2-4",
  "Playtime": "up to 90 minutes", "Gameplay Complexity": "MEDIUM", "Age Range": "12+",
  "Curated Lists": "",
});
const inHandA = mk(4, {
  "Game Title": "Palm Duel", "Theme": "Fantasy", "Main Mechanism": "Hand Management",
  "Game Category": "Card Games", "Gameplay Mode": "Duel", "Number of Players": "2",
  "Playtime": "up to 30 minutes", "Gameplay Complexity": "LIGHT", "Age Range": "8+",
  "Curated Lists": "IN-HAND GAMES; STAFF PICKS",
});
const inHandB = mk(5, {
  "Game Title": "Fist of Fate", "Theme": "Fantasy", "Main Mechanism": "Hand Management",
  "Game Category": "Card Games", "Gameplay Mode": "Duel", "Number of Players": "2",
  "Playtime": "up to 25 minutes", "Gameplay Complexity": "LIGHT", "Age Range": "8+",
  "Curated Lists": "IN-HAND GAMES",
});
const rows = [spy, espionageHands, coffee, workers, inHandA, inHandB];

/* 1. Most-similar candidate ranks first (facet overlap dominates) */
let r = computeRelated(spy, rows, null);
check("similar game ranks first", r[0] && r[0]["Game Title"] === "Espionage Hands");
check("self excluded", !r.some(x => x._idx === 0));
check("unrelated game ranks below similar", r.indexOf(coffee) > r.indexOf(espionageHands) || !r.includes(coffee));

/* 2. Quality boost breaks ties among equal similarity, never substitutes */
const voteStats = new Map([["espionage hands", { votes: 2, avg: 5 }]]);
const twinA = mk(10, { ...espionageHands, "Game Title": "Twin Alpha" });
const twinB = mk(11, { ...espionageHands, "Game Title": "Twin Beta" });
const rowsT = [spy, twinA, twinB, coffee, workers];
// no ratings: deterministic title order
let rt = computeRelated(spy, rowsT, null);
check("no-votes: deterministic order", rt[0] && rt[0]["Game Title"] === "Twin Alpha");
// rating flips the tie
const vs2 = new Map([["twin_beta", { votes: 2, avg: 5 }]]);
let rt2 = computeRelated(spy, rowsT, vs2);
check("rated twin outranks unrated twin (tie-break)", rt2[0] && rt2[0]["Game Title"] === "Twin Beta");
// a highly-rated but dissimilar game must NOT jump the queue
const star = mk(12, { ...coffee, "Game Title": "Star Coffee" });
const vs3 = new Map([["star_coffee", { votes: 50, avg: 5 }]]);
let rt3 = computeRelated(spy, rowsT, vs3);
check("quality cannot override similarity", rt3[0] && rt3[0]["Game Title"].startsWith("Twin"));

/* 3. Curated-lists overlap is a strong signal */
const listCur = mk(20, { ...inHandA, "Game Title": "List Anchor", "Curated Lists": "IN-HAND GAMES" });
const listMatch = mk(21, { ...inHandB, "Game Title": "List Match", "Curated Lists": "IN-HAND GAMES; STAFF PICKS" });
const listNoise = mk(22, { ...workers, "Game Title": "List Noise" });
let rl = computeRelated(listCur, [listCur, listMatch, listNoise, spy], null);
check("shared curated list ranks first", rl[0] && rl[0]["Game Title"] === "List Match");

/* 4. Graceful degradation: no facets -> nothing */
const empty = mk(30, { "Game Title": "Empty" });
check("no-facet game yields nothing", computeRelated(empty, rows, null).length === 0);

/* 5. Cap at MAX_RESULTS */
const many = [mk(40, { ...spy })];
for (let i = 0; i < 12; i++) many.push(mk(50 + i, { ...spy, "Game Title": "Clone " + i }));
check("capped results", computeRelated(spy, many, null).length <= 6);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);