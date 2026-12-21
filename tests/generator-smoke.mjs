// Smoke test for scripts/generate-game-pages.mjs — zero dependencies.
// Run: node tests/generator-smoke.mjs
// Mirrors the other smokes: fixture in, assertions out, no network/FS writes.

import { parseCsv, esc, ogDescription, getImageUrl, buildOgBlock, buildPage } from "../scripts/generate-game-pages.mjs";
import { slugOf, buildSlugMap, idxToSlugMap } from "../js/slug.js";

let pass = 0, fail = 0;
function check(name, cond, detail){
  if (cond){ pass++; console.log(`  ok  ${name}`); }
  else { fail++; console.error(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}

/* ---------- CSV parsing ---------- */
{
  const grid = parseCsv('a,b,c\n1,"two, comma",3\n4,"say ""hi""","multi\nline text"\n');
  check("parses quoted comma field", grid[1][1] === "two, comma", JSON.stringify(grid[1]));
  check("parses escaped quotes", grid[2][1] === 'say "hi"', JSON.stringify(grid[2]));
  check("parses embedded newline", grid[2][2] === "multi\nline text", JSON.stringify(grid[2][2]));
  check("row count", grid.length === 3, String(grid.length));
}

/* ---------- slug scheme ---------- */
{
  check("slugOf basic", slugOf("Agent Decker") === "agent-decker");
  check("slugOf apostrophe", slugOf("Galdor's Grip") === "galdor-s-grip");
  check("slugOf ampersand dropped", slugOf("Poll & Write 2024") === "poll-write-2024");
  check("slugOf empty fallback", slugOf("!!!") === "game");

  const rows = [
    { _idx: 0, "Game Title": "The Promise" },
    { _idx: 1, "Game Title": "Quests Over Coffee" },
    { _idx: 2, "Game Title": "the promise" },   // collision (case-insensitive base)
    { _idx: 3, "Game Title": "The Promise!" },  // collision (punctuation variant)
  ];
  const map = buildSlugMap(rows);
  check("collision suffixes deterministic",
    map.has("the-promise") && map.has("the-promise-2") && map.has("the-promise-3"),
    [...map.keys()].join(","));
  check("first occurrence bare", map.get("the-promise")._idx === 0);
  check("slug order follows row order", map.get("the-promise-2")._idx === 2 && map.get("the-promise-3")._idx === 3);

  const i2s = idxToSlugMap(rows);
  check("idxToSlugMap inverts", i2s.get(2) === "the-promise-2" && i2s.get(1) === "quests-over-coffee");
}

/* ---------- og:description ---------- */
{
  check("short description wins",
    ogDescription({ "One-Sentence Short Description": "A spy deck builder.", "Long Description": "Much longer text here." }) === "A spy deck builder.");
  const long = "x".repeat(250);
  const d = ogDescription({ "One-Sentence Short Description": "", "Long Description": long });
  check("long truncated with ellipsis", d.length <= 201 && d.endsWith("…"), `${d.length} chars`);
  check("no description at all -> empty", ogDescription({}) === "");
}

/* ---------- image normalization ---------- */
{
  check("plain https passthrough",
    getImageUrl({ "Game Image": "https://img.itch.zone/abc.png" }) === "https://img.itch.zone/abc.png");
  check("drive link normalized",
    getImageUrl({ "Game Image": "https://drive.google.com/file/d/ABC123/view" }) === "https://drive.google.com/uc?export=view&id=ABC123");
  check("http upgraded",
    getImageUrl({ "Game Image": "http://example.com/x.png" }) === "https://example.com/x.png");
  check("missing image -> empty", getImageUrl({ "Game Image": "" }) === "");
}

/* ---------- escaping ---------- */
{
  check("esc handles quotes/ampersand",
    esc('He said "hi" & <left>') === 'He said &quot;hi&quot; &amp; &lt;left&gt;');
}

/* ---------- OG block + page build ---------- */
{
  const row = {
    _idx: 0, "Game Title": 'Quote "Quest" & Co', "One-Sentence Short Description": "A <great> game.",
    "Game Image": "https://img.itch.zone/q.png", "Long Description": "",
  };
  const block = buildOgBlock(row, "quote-quest-co");
  check("og:title escaped", block.includes('content="Quote &quot;Quest&quot; &amp; Co"'), block.slice(0, 200));
  check("og:description escaped", block.includes("A &lt;great&gt; game."));
  check("og:image present", block.includes('property="og:image" content="https://img.itch.zone/q.png"'));
  check("twitter large card when image", block.includes('name="twitter:card" content="summary_large_image"'));
  check("canonical + og:url match pretty URL",
    block.includes('rel="canonical" href="https://pnpfinder.com/game/quote-quest-co/"') &&
    block.includes('property="og:url" content="https://pnpfinder.com/game/quote-quest-co/"'));
  check("markers wrap the block", block.startsWith("<!-- OG:START -->") && block.endsWith("<!-- OG:END -->"));

  const noImg = buildOgBlock({ "Game Title": "No Img", "One-Sentence Short Description": "d", "Game Image": "" }, "no-img");
  check("summary card without image", noImg.includes('content="summary"') && !noImg.includes("og:image"));

  const template = `<head><title>PnPFinder — Game Details</title><!-- OG:START --><meta property="og:title" content="default" /><!-- OG:END --></head><body data-x="1"></body>`;
  const page = buildPage(template, row, "quote-quest-co");
  check("page title replaced", page.includes("<title>Quote &quot;Quest&quot; &amp; Co — PnPFinder</title>"));
  check("default OG block replaced (no duplicate)",
    !page.includes('content="default"') && (page.match(/OG:START/g) || []).length === 1);
  check("body gets slug attribute", page.includes('data-game-slug="quote-quest-co"'));
  check("other body attributes preserved", page.includes('data-x="1"'));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);