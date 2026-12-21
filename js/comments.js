/* PnPFinder — comments section (game.html). See game-details-plan.md §6.
   Pre-moderated comments: name + email + Cloudflare Turnstile, one comment
   per (email, game), enforced server-side by /api/comment. Approved comments
   publish via sync-comments.yml into data/comments.csv (the email is NEVER
   in that file). localStorage "commented" state is UX convenience only —
   never security. */

import { gameKeyOf } from "./gamekey.js";

const COMMENT_PREFIX = "commented:";
// Same cross-origin pattern as vote.js: pnpfinder.com is GitHub Pages (static
// only), so from there we call the pages.dev function cross-origin — it allows
// CORS (ACAO: * + OPTIONS preflight). pages.dev + local dev use the relative path.
const COMMENT_ENDPOINT = (location.hostname.endsWith(".pages.dev") ||
                          location.hostname === "localhost" ||
                          location.hostname === "127.0.0.1")
  ? "/api/comment"
  : "https://pnpfinder-lite.pages.dev/api/comment";
const COMMENTS_URL = "/data/comments.csv";

const $ = (s, p = document) => p.querySelector(s);

let gameKey = "";
let gameTitle = "";
let captchaToken = "";
let widgetId = null;
let hasSiteKey = false;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function formatDate(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

async function init() {
  const section = $("#commentsSection");
  if (!section) return;

  // Wait for details.js to announce the real game (same contract as vote.js —
  // reading #detailTitle directly would pick up the placeholder).
  const title = await waitForGame();
  if (!title) return; // not found (or timed out) — section stays hidden

  gameTitle = title;
  gameKey = gameKeyOf(title);
  if (!gameKey) return;

  section.hidden = false;
  const published = await loadComments();
  wireForm();
  setupTurnstile();
  await restoreDoneState(published);
}

function waitForGame(timeoutMs = 15000) {
  // Module race: details.js can finish before this module evaluates. Check the
  // flags details.js sets, then fall back to waiting for the event.
  if (window.__pnpGameLoadedTitle) return Promise.resolve(window.__pnpGameLoadedTitle);
  if (window.__pnpGameNotFound) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => { cleanup(); resolve(null); }, timeoutMs);
    function onLoaded(e) { cleanup(); resolve((e.detail && e.detail.title) || null); }
    function onNotFound() { cleanup(); resolve(null); }
    window.addEventListener("pnp:game-loaded", onLoaded, { once: true });
    window.addEventListener("pnp:game-not-found", onNotFound, { once: true });
    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener("pnp:game-loaded", onLoaded);
      window.removeEventListener("pnp:game-not-found", onNotFound);
    }
  });
}

/* ---------- approved comments (public CSV, no emails) ---------- */
async function loadComments() {
  const listEl = $("#commentsList");
  const heading = $("#commentsHeading");
  if (!listEl) return;

  let comments = [];
  try {
    const res = await fetch(COMMENTS_URL, { cache: "no-cache" });
    if (res.ok) {
      const text = await res.text();
      if (text.trim() && typeof Papa !== "undefined") {
        comments = Papa.parse(text, { header: true, skipEmptyLines: true }).data
          .filter((r) => String(r["Game Key"] || "").trim() === gameKey)
          .sort((a, b) => String(a["Timestamp"] || "").localeCompare(String(b["Timestamp"] || "")));
      }
    }
  } catch { /* first deploy before the first sync: treat as no comments */ }

  if (heading) {
    heading.textContent = comments.length ? `Comments (${comments.length})` : "Comments";
  }

  listEl.textContent = "";
  if (!comments.length) {
    const empty = document.createElement("p");
    empty.className = "comments-empty";
    empty.textContent = "No comments yet.";
    listEl.appendChild(empty);
    return comments;
  }

  for (const c of comments) {
    const art = document.createElement("article");
    art.className = "comment";

    const meta = document.createElement("div");
    meta.className = "comment-meta";
    const name = String(c["Name"] || "").trim() || "Anonymous";
    const date = formatDate(String(c["Timestamp"] || ""));
    meta.textContent = date ? `${name} · ${date}` : name;

    const text = document.createElement("p");
    text.className = "comment-text";
    // textContent, never innerHTML: comment text is user content.
    text.textContent = String(c["Comment"] || "");

    art.append(meta, text);
    listEl.appendChild(art);
  }
  return comments;
}

/* ---------- done-state: live vs pending, detected by hash ----------
   We store sha256 of the submitted text (never the text itself). On reload,
   match it against the published comments: a match means the comment is LIVE
   — hide the form and show no banner (the list above IS the confirmation);
   no match means it's still awaiting moderation. Legacy values (pre-hash
   timestamps) get a neutral, always-true message. Fixes the stale
   "awaiting moderation" banner that outlived the comment's approval. */
function normalizeCommentText(t){ return String(t || "").trim(); }
async function sha256Hex(s){
  try {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
    return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

async function restoreDoneState(published) {
  const stored = localStorage.getItem(COMMENT_PREFIX + gameKey);
  if (!stored) return;
  const form = $("#commentForm");
  if (/^[0-9a-f]{64}$/.test(stored)) {
    let isLive = false;
    for (const c of published || []) {
      const h = await sha256Hex(normalizeCommentText(c["Comment"]));
      if (h && h === stored) { isLive = true; break; }
    }
    if (isLive) {
      if (form) form.hidden = true; // published — no banner needed
      return;
    }
    showDone("Your comment is awaiting moderation on this device.");
  } else {
    showDone("You've commented on this game from this device.");
  }
}

function showDone(message) {
  const form = $("#commentForm");
  const done = $("#commentDone");
  const doneMsg = $("#commentDoneMsg");
  if (form) form.hidden = true;
  if (doneMsg) doneMsg.textContent = message || "Thanks — your comment is awaiting moderation.";
  if (done) done.hidden = false;
}

/* ---------- Turnstile (own widget + callback: vote.js has its own) ---------- */
function setupTurnstile() {
  const meta = document.querySelector('meta[name="turnstile-sitekey"]');
  const sitekey = meta ? meta.content.trim() : "";
  if (!sitekey) return; // development: server skips verification only when its secret is unset too
  hasSiteKey = true;

  window.__pnpCommentTurnstileOnload = () => {
    try {
      widgetId = window.turnstile.render("#commentTurnstileSlot", {
        sitekey,
        theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
        callback: (token) => { captchaToken = token; },
        "expired-callback": () => { captchaToken = ""; },
        "error-callback": () => { captchaToken = ""; },
      });
    } catch (err) {
      console.error("Comment Turnstile render failed:", err);
    }
  };

  const script = document.createElement("script");
  // Unique onload name so this does not clobber vote.js's __pnpTurnstileOnload.
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=__pnpCommentTurnstileOnload&render=explicit";
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
}

/* ---------- submit ---------- */
function wireForm() {
  const form = $("#commentForm");
  const errorEl = $("#commentError");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideError(errorEl);

    const comment = ($("#commentText") || {}).value || "";
    if (comment.trim().length < 10) {
      return showError(errorEl, "Please write at least 10 characters.");
    }

    // Resolve the captcha token before submitting — never send an empty one.
    let turnstileToken = "dev-mode"; // no sitekey configured (local dev); the
                                     // server skips verification only when its own secret is unset
    if (hasSiteKey) {
      if (!window.turnstile || widgetId == null) {
        return showError(errorEl, "Captcha failed to load — please refresh the page. If this persists, make sure your browser isn't blocking challenges.cloudflare.com.");
      }
      turnstileToken = window.turnstile.getResponse(widgetId) || "";
      if (!turnstileToken) {
        return showError(errorEl, "Please complete the captcha (it may have expired) — then submit again.");
      }
    }

    const payload = {
      gameKey,
      gameTitle,
      comment,
      name: ($("#commentName") || {}).value || "",
      email: ($("#commentEmail") || {}).value || "",
      website: ($("#commentHoneypot") || {}).value || "", // honeypot
      turnstileToken,
    };

    const submitBtn = $("#commentSubmit");
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await fetch(COMMENT_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      let data = {};
      try { data = await res.json(); } catch { /* ignore */ }

      if (res.ok) {
        const h = await sha256Hex(normalizeCommentText(comment));
        localStorage.setItem(COMMENT_PREFIX + gameKey, h || String(Date.now()));
        if (hasSiteKey && window.turnstile && widgetId != null) window.turnstile.reset(widgetId);
        captchaToken = "";
        showDone();
        return;
      }

      if (res.status === 409) {
        const h = await sha256Hex(normalizeCommentText(comment));
        localStorage.setItem(COMMENT_PREFIX + gameKey, h || String(Date.now()));
        showDone(data.error || "You have already commented on this game from this email.");
        return;
      }

      if (hasSiteKey && window.turnstile && widgetId != null) window.turnstile.reset(widgetId);
      captchaToken = "";
      showError(errorEl, data.error || "Something went wrong — please try again.");
    } catch {
      showError(errorEl, "Network error — please try again.");
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

function showError(el, msg) { if (el) { el.textContent = msg; el.hidden = false; } }
function hideError(el) { if (el) { el.textContent = ""; el.hidden = true; } }

init();