// Smoke test for functions/api/comment.js — zero dependencies.
// Run: node tests/comments-smoke.mjs
//
// Mirrors vote-smoke.mjs: mocks fetch (Turnstile, Google OAuth, Sheets API,
// GitHub contents) and KV, then drives onRequestPost through the scenarios
// from game-details-plan.md §6.4.

import { onRequestPost } from "../functions/api/comment.js";
import { createHash } from "node:crypto";

/* ---------- test scaffolding ---------- */
let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log(`  ok  ${name}`); }
  else { failed++; console.error(`FAIL  ${name}${detail ? " — " + detail : ""}`); }
}

const GAMES_CSV = [
  "Game Title,Designer",
  "Agent Decker,Someone",
  "He Who Watches With No Eyes,Another",
  '"Quoted, Title With Comma",Third',
].join("\n");

const calls = { append: [], siteverify: 0, token: 0, gamesCsv: 0 };
let turnstileOk = true;

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
}

globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.includes("challenges.cloudflare.com/turnstile/v0/siteverify")) {
    calls.siteverify++;
    return jsonRes({ success: turnstileOk });
  }
  if (u.includes("oauth2.googleapis.com/token")) {
    calls.token++;
    return jsonRes({ access_token: "fake-token", expires_in: 3600 });
  }
  if (u.includes("sheets.googleapis.com") && u.includes(":append")) {
    calls.append.push(JSON.parse(opts.body));
    return jsonRes({ updates: { updatedCells: 7 } });
  }
  if (u.includes("sheets.googleapis.com")) {
    return jsonRes({ values: [] }); // range read (KV-less dup fallback)
  }
  if (u.includes("api.github.com") && u.includes("games.csv")) {
    calls.gamesCsv++;
    return new Response(GAMES_CSV, { status: 200 });
  }
  throw new Error("unexpected fetch: " + u);
};

function fakeKV() {
  const m = new Map();
  return {
    get: async (k) => (m.has(k) ? m.get(k) : null),
    put: async (k, v) => { m.set(k, String(v)); },
    _map: m,
  };
}

/* Real RSA key so the function's JWT signing path actually executes. */
const kp = await crypto.subtle.generateKey(
  { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
  true, ["sign", "verify"]
);
const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
const pemB64 = Buffer.from(pkcs8).toString("base64").replace(/(.{64})/g, "$1\n");
const SERVICE_ACCOUNT = {
  client_email: "test@test.iam.gserviceaccount.com",
  private_key: `-----BEGIN PRIVATE KEY-----\n${pemB64}\n-----END PRIVATE KEY-----`,
};

function makeEnv(kv = fakeKV()) {
  return {
    TURNSTILE_SECRET_KEY: "test-secret",
    GOOGLE_SERVICE_ACCOUNT_JSON: JSON.stringify(SERVICE_ACCOUNT),
    VOTES_SPREADSHEET_ID: "sheet-123",
    COMMENTS_SHEET_TAB: "Comments",
    GITHUB_OWNER: "mgonzalvez",
    GITHUB_REPO: "pnpfinder-lite",
    VOTES_KV: kv,
  };
}

async function post(env, body, ip = "1.2.3.4") {
  const res = await onRequestPost({
    request: new Request("https://pnpfinder.com/api/comment", {
      method: "POST",
      headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip },
      body: JSON.stringify(body),
    }),
    env,
  });
  let data = null;
  try { data = await res.json(); } catch { /* no body */ }
  return { status: res.status, data };
}

const validComment = (over = {}) => ({
  gameKey: "agent_decker",
  gameTitle: "Agent Decker",
  comment: "Played this at a party and it went over huge.",
  name: "Test Person",
  email: "test@example.com",
  website: "",
  turnstileToken: "tok",
  ...over,
});

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

/* ---------- scenarios ---------- */
console.log("comment.js smoke test");

// 1. Happy path: appends a PENDING row in the right shape, records the KV dup key
{
  const kv = fakeKV();
  const env = makeEnv(kv);
  const { status } = await post(env, validComment());
  check("valid comment -> 200", status === 200, `got ${status}`);
  check("sheet appended once", calls.append.length === 1, `got ${calls.append.length}`);
  const row = calls.append[0]?.values?.[0];
  check("row shape correct (7 cols, pending)",
    Array.isArray(row) && row.length === 7 &&
    /^\d{4}-\d{2}-\d{2}T/.test(row[0]) &&
    row[1] === "agent_decker" && row[2] === "Agent Decker" &&
    row[3] === "Played this at a party and it went over huge." &&
    row[4] === "Test Person" && row[5] === "test@example.com" && row[6] === "pending",
    JSON.stringify(row));
  check("KV dup key written", kv._map.has(`comment:${sha256("test@example.com")}:agent_decker`));
  check("turnstile verified", calls.siteverify >= 1);
}

// 2. Duplicate: same email + game, different IP (so rate limits don't interfere)
{
  const env = makeEnv();
  await post(env, validComment(), "5.5.5.5");
  const { status, data } = await post(env, validComment(), "6.6.6.6");
  check("duplicate -> 409", status === 409, `got ${status} ${JSON.stringify(data)}`);
  check("duplicate message", /already commented/i.test(data?.error || ""), data?.error);
}

// 3. Honeypot filled -> spam
{
  const { status, data } = await post(makeEnv(), validComment({ website: "http://spam.example" }), "7.7.7.1");
  check("honeypot -> 400", status === 400 && /spam/i.test(data?.error || ""), `${status} ${data?.error}`);
}

// 4. Comment length bounds: 9 chars -> 400, 10 chars -> 200, 1001 -> 400
{
  const env = makeEnv();
  check("9-char comment -> 400", (await post(env, validComment({ comment: "too short", email: "s9@x.com" }), "8.8.1.1")).status === 400);
  check("10-char comment -> 200", (await post(env, validComment({ comment: "ten chars!", email: "s10@x.com" }), "8.8.1.2")).status === 200);
  check("1001-char comment -> 400", (await post(env, validComment({ comment: "x".repeat(1001), email: "s1001@x.com" }), "8.8.1.3")).status === 400);
}

// 5. Bad email / short name
{
  const env = makeEnv();
  check("bad email -> 400", (await post(env, validComment({ email: "nope" }), "8.8.2.1")).status === 400);
  check("short name -> 400", (await post(env, validComment({ name: "A", email: "ok@x.com" }), "8.8.2.2")).status === 400);
}

// 6. Turnstile failure -> 403
{
  turnstileOk = false;
  const { status } = await post(makeEnv(), validComment({ email: "tc@example.com" }), "8.8.3.1");
  check("turnstile fail -> 403", status === 403, `got ${status}`);
  turnstileOk = true;
}

// 7. Unknown game key -> 400 (catalog validation against games.csv)
{
  const { status, data } = await post(makeEnv(), validComment({ gameKey: "not_a_real_game", gameTitle: "Not A Real Game", email: "unk@example.com" }), "8.8.4.1");
  check("unknown game -> 400", status === 400 && /unknown game/i.test(data?.error || ""), `${status} ${data?.error}`);
  check("games.csv was consulted", calls.gamesCsv >= 1);
}

// 8. Per-IP rate limit: 4th comment from one IP within the hour -> 429 (3/hour)
{
  const env = makeEnv();
  const statuses = [];
  for (let i = 1; i <= 4; i++) {
    const r = await post(env, validComment({ email: `u${i}@example.com` }), "9.9.9.9");
    statuses.push(r.status);
  }
  check("first 3 comments -> 200", statuses.slice(0, 3).every((s) => s === 200), JSON.stringify(statuses));
  check("4th comment from one IP -> 429", statuses[3] === 429, JSON.stringify(statuses));
}

// 9. Comment KV keys must not collide with vote KV keys (shared binding)
{
  const kv = fakeKV();
  const env = makeEnv(kv);
  await post(env, validComment({ email: "ns@example.com" }), "10.0.1.1");
  check("dup key uses comment: namespace", [...kv._map.keys()].some((k) => k.startsWith("comment:")));
  check("rate keys use cmt-ip: namespace", [...kv._map.keys()].some((k) => k.startsWith("cmt-ip:")));
  check("no bare vote-style ip: keys", ![...kv._map.keys()].some((k) => k.startsWith("ip:")));
}

// 10. Dev mode: no Turnstile secret, no KV -> token accepted, sheet-scan dup fallback
{
  const env = makeEnv(null);
  delete env.TURNSTILE_SECRET_KEY;
  delete env.VOTES_KV;
  const { status } = await post(env, validComment({ email: "dev@example.com", turnstileToken: "dev-mode" }), "10.0.2.1");
  check("dev mode (no secret/KV) -> 200", status === 200, `got ${status}`);
}

// 11. Missing required env -> 500 with clear message
{
  const env = makeEnv();
  delete env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const { status, data } = await post(env, validComment({ email: "env@example.com" }), "10.0.3.1");
  check("missing env -> 500", status === 500 && /environment|json|secret/i.test(data?.error || ""), `${status} ${data?.error}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);