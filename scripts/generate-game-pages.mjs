/* PnPFinder — static game-page generator (game-sharing-plan.md §4.2, Phase A).
   Zero dependencies. Reads data/games.csv + the game.html template and emits:

     game/<slug>/index.html   per-game shell: baked OG/Twitter meta, canonical,
                              real <title>, <body data-game-slug> for client resolution
     sitemap.xml              all game URLs + static pages (alphabetical, deterministic)
     robots.txt               allow-all + sitemap pointer
     .nojekyll                restored (AGENTS.md requirement; protects the
                              generated tree from Jekyll processing)

   Run: node scripts/generate-game-pages.mjs
   Deterministic output => the CI generate job's diff-gated commit stays quiet
   when nothing changed. Stale game/<slug>/ dirs (renamed titles) are pruned. */

import { readFile, writeFile, mkdir, rm, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { slugOf, buildSlugMap } from "../js/slug.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://pnpfinder.com";
const TEMPLATE_FILE = "game.html";
const OG_START = "<!-- OG:START -->";
const OG_END = "<!-- OG:END -->";

/* ---------- minimal CSV parser (quoted fields, "" escapes, newlines in fields) ---------- */
export function parseCsv(text){
  const rows = [];
  let row = [], field = "", inQ = false;
  for (let i = 0; i < text.length; i++){
    const c = text[i];
    if (inQ){
      if (c === '"'){
        if (text[i + 1] === '"'){ field += '"'; i++; }
        else inQ = false;
      } else field += c;
    } else {
      if (c === '"') inQ = true;
      else if (c === ','){ row.push(field); field = ""; }
      else if (c === '\n'){ row.push(field); field = ""; rows.push(row); row = []; }
      else if (c !== '\r') field += c;
    }
  }
  if (field !== "" || row.length){ row.push(field); rows.push(row); }
  return rows.filter(r => !(r.length === 1 && r[0].trim() === ""));
}

export function esc(s){
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/* ---------- image URL normalization — match script.js/details.js/related.js ---------- */
function firstUrlLike(raw){
  if (!raw) return "";
  for (const p of String(raw).split(/[;,|]/).map(s => s.trim().replace(/^['"]|['"]$/g, ""))){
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
export function getImageUrl(row){
  return normalizeImageHost(firstUrlLike(String(row["Game Image"] || "").trim()));
}

/* ---------- og:description: short description, else truncated long ---------- */
export function ogDescription(row){
  const short = String(row["One-Sentence Short Description"] || "").trim();
  if (short) return short;
  const long = String(row["Long Description"] || "").trim().replace(/\s+/g, " ");
  if (!long) return "";
  if (long.length <= 200) return long;
  const cut = long.slice(0, 200);
  const sp = cut.lastIndexOf(" ");
  return cut.slice(0, sp > 80 ? sp : 200).trim() + "…";
}

/* ---------- per-game OG block (replaces the template's site-default block) ---------- */
export function buildOgBlock(row, slug){
  const title = String(row["Game Title"] || "").trim() || "Untitled";
  const url = `${SITE}/game/${slug}/`;
  const desc = ogDescription(row);
  const img = getImageUrl(row);
  const lines = [
    OG_START,
    `  <link rel="canonical" href="${esc(url)}" />`,
    `  <meta property="og:type" content="website" />`,
    `  <meta property="og:site_name" content="PnPFinder" />`,
    `  <meta property="og:title" content="${esc(title)}" />`,
    `  <meta property="og:description" content="${esc(desc)}" />`,
    `  <meta property="og:url" content="${esc(url)}" />`,
  ];
  if (img) lines.push(`  <meta property="og:image" content="${esc(img)}" />`);
  lines.push(
    `  <meta property="og:locale" content="en_US" />`,
    `  <meta name="twitter:card" content="${img ? "summary_large_image" : "summary"}" />`,
    `  <meta name="twitter:title" content="${esc(title)}" />`,
    `  <meta name="twitter:description" content="${esc(desc)}" />`,
  );
  if (img) lines.push(`  <meta name="twitter:image" content="${esc(img)}" />`);
  lines.push(OG_END);
  return lines.join("\n");
}

/* ---------- full page = template with title + OG block + body slug ---------- */
export function buildPage(template, row, slug){
  const title = String(row["Game Title"] || "").trim() || "Untitled";
  let page = template;

  const tStart = page.indexOf("<title>"), tEnd = page.indexOf("</title>");
  if (tStart === -1 || tEnd === -1) throw new Error("template missing <title>");
  page = page.slice(0, tStart) + `<title>${esc(title)} — PnPFinder</title>` + page.slice(tEnd + "</title>".length);

  const s = page.indexOf(OG_START), e = page.indexOf(OG_END);
  if (s === -1 || e === -1 || e < s) throw new Error(`template missing ${OG_START}/${OG_END} markers`);
  page = page.slice(0, s) + buildOgBlock(row, slug) + page.slice(e + OG_END.length);

  const bodyMatch = page.match(/<body([^>]*)>/);
  if (!bodyMatch) throw new Error("template missing <body>");
  page = page.replace(/<body([^>]*)>/, `<body data-game-slug="${esc(slug)}"$1>`);
  return page;
}

/* ---------- main ---------- */
export async function main(){
  const csvText = await readFile(join(ROOT, "data/games.csv"), "utf8");
  const template = await readFile(join(ROOT, TEMPLATE_FILE), "utf8");

  const grid = parseCsv(csvText);
  const header = grid[0].map(h => h.trim());
  const rows = grid.slice(1).map((cells, i) => {
    const row = { _idx: i };
    header.forEach((h, j) => { row[h] = cells[j] ?? ""; });
    return row;
  });

  const slugMap = buildSlugMap(rows); // slug -> row, collision suffixes applied

  // Collision report (informational)
  const baseCounts = new Map();
  for (const r of rows){
    const b = slugOf(r["Game Title"]);
    baseCounts.set(b, (baseCounts.get(b) || 0) + 1);
  }
  const collisions = [...baseCounts].filter(([, c]) => c > 1);

  let written = 0, warned = 0;
  const expected = new Set(slugMap.keys());
  for (const [slug, row] of slugMap){
    const desc = ogDescription(row);
    if (!desc){ warned++; console.warn(`warn: no description for "${row["Game Title"]}" (${slug})`); }
    if (!getImageUrl(row)){ warned++; console.warn(`warn: no image for "${row["Game Title"]}" (${slug})`); }
    const dir = join(ROOT, "game", slug);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "index.html"), buildPage(template, row, slug));
    written++;
  }

  // Prune stale dirs (renamed/removed games)
  const gameRoot = join(ROOT, "game");
  if (existsSync(gameRoot)){
    for (const name of await readdir(gameRoot)){
      if (name.startsWith(".")) continue;
      if (!expected.has(name)){
        await rm(join(gameRoot, name), { recursive: true, force: true });
        console.log(`pruned stale: game/${name}/`);
      }
    }
  }

  // Sitemap (static pages first, then games alphabetically — deterministic)
  const staticPages = ["/", "/tutorials.html", "/spotlight.html", "/crowdfunding.html", "/submit.html"];
  const urls = staticPages.map(p => `  <url><loc>${SITE}${p}</loc></url>`);
  for (const slug of [...slugMap.keys()].sort()) urls.push(`  <url><loc>${SITE}/game/${slug}/</loc></url>`);
  await writeFile(join(ROOT, "sitemap.xml"),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`);

  await writeFile(join(ROOT, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  await writeFile(join(ROOT, ".nojekyll"), "");

  console.log(`generated ${written} game pages | collisions: ${collisions.map(([b, c]) => `${b}×${c}`).join(", ") || "none"} | warnings: ${warned}`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main().catch(err => { console.error(err); process.exit(1); });