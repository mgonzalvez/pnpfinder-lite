// Local dev server: serves the static site AND runs functions/api/vote.js
// in-process, with Turnstile/Google/GitHub fetches mocked. Lets you exercise
// the full rating flow in a browser without Cloudflare credentials.
//
// Run: node tests/dev-server.mjs [port]   (default 8125)
// Then open http://127.0.0.1:8125/game.html?id=0
//
// Appended "sheet rows" are recorded to tests/last-append.json for inspection.

import { createServer } from "node:http";
import { readFile, writeFile, stat as statFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { onRequestPost as onVotePost } from "../functions/api/vote.js";
import { onRequestPost as onCommentPost } from "../functions/api/comment.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = Number(process.argv[2] || 8125);
const APPEND_LOG = join(ROOT, "tests", "last-append.json");

/* ---------- mocked externals ---------- */
const appendedRows = [];
let kvStore = new Map();

const GAMES_CSV = await readFile(join(ROOT, "data", "games.csv"), "utf8");

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const json = (o, status = 200) =>
    new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });

  if (u.includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
    let body = {};
    try { body = JSON.parse(opts.body); } catch {}
    // Accept anything non-empty as a valid token in dev.
    return json({ success: Boolean(body.response) });
  }
  if (u.includes("oauth2.googleapis.com/token")) {
    return json({ access_token: "dev-token", expires_in: 3600 });
  }
  if (u.includes("sheets.googleapis.com") && u.includes(":append")) {
    const body = JSON.parse(opts.body);
    appendedRows.push(body.values[0]);
    await writeFile(APPEND_LOG, JSON.stringify(appendedRows, null, 2));
    console.log("[dev] sheet append:", body.values[0]);
    return json({ updates: { updatedCells: 8 } });
  }
  if (u.includes("sheets.googleapis.com")) {
    // KV-less dup fallback reads the sheet; serve back what we've "appended".
    const values = [["Timestamp", "Game Key", "Game Title", "Rating", "Name", "Email", "Status", "Source"],
      ...appendedRows.map((r) => r.map(String))];
    return json({ values });
  }
  if (u.includes("api.github.com") && u.includes("games.csv")) {
    return new Response(GAMES_CSV, { status: 200 });
  }
  throw new Error("dev-server: unexpected fetch " + u);
};

/* Real RSA key so the function's JWT signing path executes. */
const kp = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
  true, ["sign", "verify"]
);
const pemB64 = Buffer.from(new Uint8Array(await crypto.subtle.exportKey("pkcs8", kp.privateKey)))
  .toString("base64").replace(/(.{64})/g, "$1\n");

const env = {
  TURNSTILE_SECRET_KEY: "dev-secret",
  GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify({
    client_email: "dev@dev.iam.gserviceaccount.com",
    private_key: `-----BEGIN PRIVATE KEY-----\n${pemB64}\n-----END PRIVATE KEY-----`,
  }),
  VOTES_SPREADSHEET_ID: "dev-sheet",
  VOTES_SHEET_TAB: "Votes",
  COMMENTS_SHEET_TAB: "Comments",
  GITHUB_OWNER: "mgonzalvez",
  GITHUB_REPO: "pnpfinder-lite",
  VOTES_KV: {
    get: async (k) => (kvStore.has(k) ? kvStore.get(k) : null),
    put: async (k, v) => { kvStore.set(k, String(v)); },
  },
};

/* ---------- static file serving ---------- */
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".md": "text/plain; charset=utf-8",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/vote" || url.pathname === "/api/comment") {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
      return res.end();
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString("utf8");
    const request = new Request("http://localhost/api/vote", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": req.socket.remoteAddress || "127.0.0.1" },
      body,
    });
    const handler = url.pathname === "/api/comment" ? onCommentPost : onVotePost;
    const response = await handler({ request, env });
    res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    res.end(Buffer.from(await response.arrayBuffer()));
    return;
  }

  // Static
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  if (path === "/" || path === "\\") path = "/index.html";
  let file = join(ROOT, path);
  if (!file.startsWith(ROOT)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    return res.end("Forbidden");
  }
  // Directory -> index.html (pretty game URLs: /game/<slug>/ serves the generated shell)
  try {
    const st = await statFile(file);
    if (st.isDirectory()) file = join(file, "index.html");
  } catch { /* let readFile produce the 404 */ }
  try {
    const stat = await readFile(file);
    let body = stat;
    // Local dev: blank the Turnstile site key so the widget doesn't try to
    // render on localhost (hostname not allowed by the widget) — vote.js then
    // uses its dev-mode path, which the in-process function accepts.
    if (extname(file) === ".html") {
      body = Buffer.from(stat.toString("utf8").replace(
        /name="turnstile-sitekey" content="[^"]*"/,
        'name="turnstile-sitekey" content=""'
      ));
    }
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not found");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`dev server on http://127.0.0.1:${PORT} — appends logged to ${APPEND_LOG}`);
});