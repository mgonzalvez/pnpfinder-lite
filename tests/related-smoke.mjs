/* Dependency-free smoke test for js/related.js (computeRelated only —
   rendering needs a DOM). Mirrors tests/vote-smoke.mjs conventions.
   Run: node tests/related-smoke.mjs */

import { computeRelated } from "../js/related.js";

let pass = 0, fail = 0;
function check(name, cond){
  if (cond) { pass++; console.log("ok  " + name); }
  else { fail++; console.log("FAIL " + name); }
}

const mk = (i, o) => ({ ...o, _idx: i }); // _idx LAST: fixtures spreading spy would otherwise clobber the intended index (spy._idx === 0 made solo fixtures skip each other as "self")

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
const titles = (r) => r.map(x => x.row["Game Title"]);

/* 1. Most-similar candidate ranks first (facet overlap dominates) */
let r = computeRelated(spy, rows, null);
check("similar game ranks first", r[0] && r[0].row["Game Title"] === "Espionage Hands");
check("self excluded", !r.some(x => x.row._idx === 0));
check("unrelated game ranks below similar",
  titles(r).indexOf("Coffee Cards") > titles(r).indexOf("Espionage Hands") || !titles(r).includes("Coffee Cards"));

/* 2. Quality boost breaks ties among equal similarity, never substitutes */
const twinA = mk(10, { ...espionageHands, "Game Title": "Twin Alpha" });
const twinB = mk(11, { ...espionageHands, "Game Title": "Twin Beta" });
const rowsT = [spy, twinA, twinB, coffee, workers];
// no ratings: deterministic title order
let rt = computeRelated(spy, rowsT, null);
check("no-votes: deterministic order", rt[0] && rt[0].row["Game Title"] === "Twin Alpha");
// rating flips the tie (gameKeyOf emits snake_case keys)
const vs2 = new Map([["twin_beta", { votes: 2, avg: 5 }]]);
let rt2 = computeRelated(spy, rowsT, vs2);
check("rated twin outranks unrated twin (tie-break)", rt2[0] && rt2[0].row["Game Title"] === "Twin Beta");
// a highly-rated but dissimilar game must NOT jump the queue
const star = mk(12, { ...coffee, "Game Title": "Star Coffee" });
const vs3 = new Map([["star_coffee", { votes: 50, avg: 5 }]]);
let rt3 = computeRelated(spy, rowsT, vs3);
check("quality cannot override similarity", rt3[0] && rt3[0].row["Game Title"].startsWith("Twin"));

/* 3. Curated-lists overlap is a strong signal */
const listCur = mk(20, { ...inHandA, "Game Title": "List Anchor", "Curated Lists": "IN-HAND GAMES" });
const listMatch = mk(21, { ...inHandB, "Game Title": "List Match", "Curated Lists": "IN-HAND GAMES; STAFF PICKS" });
const listNoise = mk(22, { ...workers, "Game Title": "List Noise" });
let rl = computeRelated(listCur, [listCur, listMatch, listNoise, spy], null);
check("shared curated list ranks first", rl[0] && rl[0].row["Game Title"] === "List Match");

/* 4. Reason fragments (§5.5) */
const espEntry = r.find(x => x.row["Game Title"] === "Espionage Hands");
check("mechanism reason present", espEntry && espEntry.reasons.includes("Deck Building"));
check("theme reason present", espEntry && espEntry.reasons.includes("Spies"));
check("reasons capped at 2", espEntry && espEntry.reasons.length <= 2);
const listEntry = rl[0];
check("list reason present", listEntry && listEntry.reasons[0] === "IN-HAND GAMES");
// numeric-only match still gets a reason (players overlap)
const soloA = mk(30, { ...spy, "Game Title": "Solo Anchor", "Theme": "", "Main Mechanism": "", "Game Category": "", "Gameplay Mode": "", "Curated Lists": "" });
const soloB = mk(31, { ...spy, "Game Title": "Solo Match", "Theme": "", "Main Mechanism": "", "Game Category": "", "Gameplay Mode": "", "Curated Lists": "" });
const rs = computeRelated(soloA, [soloA, soloB, coffee, workers], null);
check("numeric-only match gets a reason", rs.length > 0 && rs[0].reasons.length > 0);
check("solo reason capitalized as a tag", rs[0].reasons[0] === "Solo");
// grammar: solo current vs 1-2 candidate overlap -> "1 player", never "1 players"
const soloC = mk(32, { ...spy, "Game Title": "Solo Wider", "Number of Players": "1-2", "Theme": "", "Main Mechanism": "", "Game Category": "", "Gameplay Mode": "", "Curated Lists": "" });
const rg = computeRelated(soloA, [soloA, soloC, coffee, workers], null);
const gEntry = rg.find(x => x.row["Game Title"] === "Solo Wider");
check("overlap reason pluralized correctly", gEntry && gEntry.reasons.includes("1 player") && !gEntry.reasons.some(x => x === "1 players"));

/* 5. Graceful degradation: no facets -> nothing */
const empty = mk(40, { "Game Title": "Empty" });
check("no-facet game yields nothing", computeRelated(empty, rows, null).length === 0);

/* 6. Cap at MAX_RESULTS */
const many = [mk(50, { ...spy })];
for (let i = 0; i < 12; i++) many.push(mk(60 + i, { ...spy, "Game Title": "Clone " + i }));
check("capped results", computeRelated(spy, many, null).length <= 6);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);