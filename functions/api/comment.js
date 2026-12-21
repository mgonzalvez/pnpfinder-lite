// Cloudflare Pages Function: functions/api/comment.js
// Pre-moderated comments on games. See game-details-plan.md §6.
//
// Flow: honeypot + validation -> Turnstile verify -> per-IP rate limits (KV)
//       -> duplicate check (KV, sheet-scan fallback) -> append to private
//       Comments tab (service account, Status=pending) -> record KV dup key.
//       The site owner approves/rejects rows in the sheet; sync-comments.yml
//       publishes approved rows (name + comment + timestamp — the email NEVER
//       leaves the workbook) to data/comments.csv.
//
// Mirrors vote.js; reuses its infrastructure per game-details-plan.md §6.1:
// same Turnstile widget/secret, same service account, same VOTES_SPREADSHEET_ID
// (Comments is a tab in the same workbook), same VOTES_KV binding under the
// "comment:" / "cmt-ip:" key namespaces (no collision with vote keys).
//
// Env (Pages):  TURNSTILE_SECRET_KEY, GOOGLE_SERVICE_ACCOUNT_JSON,
//               VOTES_SPREADSHEET_ID, COMMENTS_SHEET_TAB (default "Comments"),
//               GITHUB_OWNER, GITHUB_REPO (games.csv validation),
//               KV binding VOTES_KV (optional but required for dup/IP limits in prod).

const IP_HOURLY_MAX = 3; // comments are chattier than ratings (§6.4)
const IP_DAILY_MAX = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const COMMENT_MIN = 10;
const COMMENT_MAX = 1000;

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function onRequestPost({ request, env }) {
  try {
    const required = ["GOOGLE_SERVICE_ACCOUNT_JSON", "VOTES_SPREADSHEET_ID"];
    const missing = required.filter((k) => !env[k]);
    if (missing.length) return json(500, { error: `Missing environment variables: ${missing.join(", ")}` });

    const raw = await request.text();
    if (!raw) return json(400, { error: "Empty request body" });
    if (raw.length > 8 * 1024) return json(413, { error: "Payload too large" });

    let body;
    try { body = JSON.parse(raw); } catch { return json(400, { error: "Invalid JSON" }); }
    const { gameKey, gameTitle, comment, name, email, website, turnstileToken } = body || {};

    // Honeypot (same trick as vote.js)
    if (website) return json(400, { error: "Spam detected" });

    // Validation
    const gk = String(gameKey || "").trim();
    if (!/^[\w]{1,200}$/.test(gk)) return json(400, { error: "Invalid game key" });
    const gt = String(gameTitle || "").trim();
    if (!gt || gt.length > 200) return json(400, { error: "Invalid game title" });
    const cm = String(comment || "").trim();
    if (cm.length < COMMENT_MIN || cm.length > COMMENT_MAX) {
      return json(400, { error: `Comment must be ${COMMENT_MIN}–${COMMENT_MAX} characters` });
    }
    const nm = String(name || "").trim();
    if (nm.length < 2 || nm.length > 80) return json(400, { error: "Name must be 2–80 characters" });
    const em = String(email || "").trim().toLowerCase();
    if (!EMAIL_RE.test(em) || em.length > 254) return json(400, { error: "A valid email address is required" });
    if (!String(turnstileToken || "")) return json(400, { error: "Missing captcha token" });

    // The game must exist in the current catalog (same check as vote.js)
    const knownKeys = await fetchKnownGameKeys(env);
    if (knownKeys && !knownKeys.has(gk)) return json(400, { error: "Unknown game" });

    // Turnstile (skipped only when no secret is configured — development mode)
    if (env.TURNSTILE_SECRET_KEY) {
      const ok = await verifyTurnstile(env.TURNSTILE_SECRET_KEY, turnstileToken, request.headers.get("CF-Connecting-IP"));
      if (!ok) return json(403, { error: "Captcha verification failed — please try again" });
    }

    const kv = env.VOTES_KV || null;

    // Per-IP rate limits — "cmt-ip:" namespace so the shared VOTES_KV binding
    // never mixes comment counters with vote counters. IPs are never stored.
    if (kv) {
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const now = new Date();
      const hourKey = `cmt-ip:${ip}:h${now.getUTCFullYear()}${now.getUTCMonth()}${now.getUTCDate()}${now.getUTCHours()}`;
      const dayKey = `cmt-ip:${ip}:d${now.getUTCFullYear()}${now.getUTCMonth()}${now.getUTCDate()}`;
      const hourCount = Number(await kv.get(hourKey)) || 0;
      if (hourCount >= IP_HOURLY_MAX) return json(429, { error: "Too many comments from your network — try again later" });
      const dayCount = Number(await kv.get(dayKey)) || 0;
      if (dayCount >= IP_DAILY_MAX) return json(429, { error: "Too many comments from your network today — try again tomorrow" });
      await kv.put(hourKey, String(hourCount + 1), { expirationTtl: 3700 });
      await kv.put(dayKey, String(dayCount + 1), { expirationTtl: 87000 });
    }

    // One comment per (email, game) — D-G9 identity model
    const dupKey = `comment:${await sha256Hex(em)}:${gk}`;
    if (kv) {
      if (await kv.get(dupKey)) return json(409, { error: "You have already commented on this game from this email" });
    } else if (await sheetHasPair(env, em, gk)) {
      return json(409, { error: "You have already commented on this game from this email" });
    }

    // Append to the private Comments tab — always pending; the owner moderates
    const tab = env.COMMENTS_SHEET_TAB || "Comments";
    const row = [
      new Date().toISOString(),
      gk,
      gt,
      cm,
      nm,
      em,
      "pending", // pre-moderation (D-G10): nothing is public until approved
    ];
    await appendCommentRow(env, tab, row);

    if (kv) await kv.put(dupKey, row[0]);

    return json(200, { ok: true });
  } catch (err) {
    console.error("comment error:", err);
    return json(500, { error: err.message || "Internal error" });
  }
}

/* ===== Turnstile ===== */
async function verifyTurnstile(secret, token, ip) {
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret, response: token, remoteip: ip || undefined }),
    });
    const data = await res.json();
    return Boolean(data && data.success);
  } catch {
    return false;
  }
}

/* ===== Catalog validation (games.csv via GitHub Contents API, raw) ===== */
async function fetchKnownGameKeys(env) {
  if (!env.GITHUB_OWNER || !env.GITHUB_REPO) return null; // validation optional in dev
  try {
    const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/data/games.csv?ref=${encodeURIComponent(env.GITHUB_BRANCH || "main")}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github.raw",
      },
    });
    if (!res.ok) return null; // fail open: catalog read unavailable
    const text = await res.text();
    const keys = new Set();
    const lines = text.split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) { // skip header
      const title = firstCsvField(lines[i]);
      const k = gameKeyOf(title);
      if (k) keys.add(k);
    }
    return keys;
  } catch {
    return null;
  }
}

// Extract the first CSV field of a row, honouring double-quoted fields.
function firstCsvField(line) {
  if (!line) return "";
  if (line.charCodeAt(0) === 34) { // "
    let i = 1;
    while (i < line.length) {
      if (line.charCodeAt(i) === 34) {
        if (line.charCodeAt(i + 1) === 34) { i += 2; continue; }
        return line.slice(1, i);
      }
      i++;
    }
    return line.slice(1);
  }
  const c = line.indexOf(",");
  return c === -1 ? line : line.slice(0, c);
}

// Keep in sync with js/gamekey.js
function gameKeyOf(title) {
  return String(title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/* ===== Google service account: JWT -> access token -> Sheets append ===== */
let cachedToken = null; // { value, expiresAt } — per-isolate cache is fine

async function getAccessToken(env) {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const creds = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: creds.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: "https://oauth2.googleapis.com/token",
    exp: now + 3600,
    iat: now,
  }));
  const signingInput = `${header}.${claims}`;
  const pem = creds.private_key;
  const pkcs8 = pem.replace(/-----[^-]+-----|\s+/g, "");
  const keyBytes = Uint8Array.from(atob(pkcs8), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "pkcs8", keyBytes,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false, ["sign"]
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(signingInput));
  const assertion = `${signingInput}.${b64urlBytes(new Uint8Array(sig))}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(`Google token exchange failed: ${data.error_description || data.error || res.status}`);
  }
  cachedToken = { value: data.access_token, expiresAt: Date.now() + (data.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

async function sheetsApi(env, token, path, init = {}) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(env.VOTES_SPREADSHEET_ID)}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Sheets API ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

async function appendCommentRow(env, tab, row) {
  const token = await getAccessToken(env);
  const range = encodeURIComponent(`'${tab}'!A:G`); // Comments tab has 7 columns
  await sheetsApi(env, token, `/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: "POST",
    body: JSON.stringify({ values: [row] }),
  });
}

// Fallback duplicate check when no KV binding: scan the sheet (small-data scale only).
// Column layout matches the Votes tab shape: B = Game Key, F = Email.
async function sheetHasPair(env, email, gameKey) {
  try {
    const token = await getAccessToken(env);
    const tab = env.COMMENTS_SHEET_TAB || "Comments";
    const range = encodeURIComponent(`'${tab}'!A:G`);
    const data = await sheetsApi(env, token, `/values/${range}`);
    const values = data.values || [];
    return values.some((row) =>
      String(row[1] || "").trim() === gameKey &&
      String(row[5] || "").trim().toLowerCase() === email
    );
  } catch {
    return false; // fail open only if the sheet is unreadable AND KV is absent
  }
}

/* ===== helpers ===== */
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}
function json(status, data) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...corsHeaders() } });
}
async function sha256Hex(s) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function b64url(s) {
  return b64urlBytes(new TextEncoder().encode(s));
}
function b64urlBytes(bytes) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}