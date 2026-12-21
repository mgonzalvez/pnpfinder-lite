/* PnPFinder — rating panel (game.html). See voting-plan.md.
   No-login 1–5 star rating: name + email + Cloudflare Turnstile, one submission
   per (email, game), enforced server-side by /api/vote. localStorage "Rated ✓"
   state is UX convenience only — never security. */

import { gameKeyOf } from "./gamekey.js";
import { ratingDisplayEl } from "./rating-display.js";

const RATE_PREFIX = "rated:";
// The rating backend runs on Cloudflare Pages. pnpfinder.com is GitHub Pages
// (static only, cannot serve /api/*), so from there we call the pages.dev
// function cross-origin — it allows CORS (ACAO: * + OPTIONS preflight).
// Any *.pages.dev host and local dev servers use the same-origin relative path.
const RATE_ENDPOINT = (location.hostname.endsWith(".pages.dev") ||
                       location.hostname === "localhost" ||
                       location.hostname === "127.0.0.1")
  ? "/api/vote"
  : "https://pnpfinder-lite.pages.dev/api/vote";
const COUNTS_URL = "/data/vote-counts.csv";

const $ = (s, p = document) => p.querySelector(s);

let gameKey = "";
let gameTitle = "";
let captchaToken = "";
let widgetId = null;
let hasSiteKey = false;

async function init() {
  const panel = $("#ratePanel");
  if (!panel) return;

  // Wait for details.js to announce the real game (it dispatches
  // pnp:game-loaded / pnp:game-not-found after rendering). Reading #detailTitle
  // directly would pick up the <h2> placeholder ("Game Title") before details.js
  // replaces it — that placeholder key would freeze into every vote.
  const title = await waitForGame();
  if (!title) return; // not found (or timed out) — panel stays hidden

  gameTitle = title;
  gameKey = gameKeyOf(title);
  if (!gameKey) return;

  panel.hidden = false;
  await Promise.all([loadSummary(), restoreRatedState()]);
  wireStars();
  wireForm();
  setupTurnstile();

  // #rate deep link: bring the panel into view and focus the first star
  // (ui-update-plan §4.3 — enables card-level rate links later if D4 says yes)
  if (location.hash === "#rate") {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    const firstStar = $("#rateStars input");
    if (firstStar) firstStar.focus({ preventScroll: true });
  }
}

function waitForGame(timeoutMs = 15000) {
  // Module race: details.js can finish (and fire its event) before this module
  // evaluates — vote.js imports gamekey.js, so its fetch resolves later. Check
  // the flags details.js sets, then fall back to waiting for the event.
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

/* ---------- aggregate readout ---------- */
async function loadSummary() {
  const summaryEl = $("#rateSummary");
  if (!summaryEl) return;
  try {
    const res = await fetch(COUNTS_URL, { cache: "no-cache" });
    if (!res.ok) return;
    const text = await res.text();
    if (!text.trim() || typeof Papa === "undefined") return;
    const rows = Papa.parse(text, { header: true, skipEmptyLines: true }).data;
    for (const r of rows) {
      if (String(r["Game Key"] || "").trim() !== gameKey) continue;
      const votes = parseInt(r["Votes"], 10) || 0;
      const avg = parseFloat(r["Avg Rating"]);
      if (votes > 0) {
        const el = ratingDisplayEl({ votes, avg: Number.isFinite(avg) ? avg : 0 });
        if (el) {
          summaryEl.replaceChildren(el);
          summaryEl.hidden = false;
        }
      }
      break;
    }
  } catch { /* no ratings yet — readout simply stays hidden */ }
}

/* ---------- "already rated on this browser" convenience ---------- */
async function restoreRatedState() {
  if (!localStorage.getItem(RATE_PREFIX + gameKey)) return;
  showDone("Your rating is already recorded on this device.");
}

function showDone(message) {
  const form = $("#rateForm");
  const done = $("#rateDone");
  const doneMsg = $("#rateDoneMsg");
  if (form) form.hidden = true;
  if (doneMsg) doneMsg.textContent = message || "Thanks — rating recorded.";
  // Close the loop: after rating, offer the rated view (ui-update-plan §4.3)
  if (done && !$("#rateDoneLink")) {
    const link = document.createElement("a");
    link.id = "rateDoneLink";
    link.className = "rate-done-link";
    link.href = "/?sort=top-rated&rated=1";
    link.textContent = "Browse top rated →";
    done.appendChild(link);
  }
  if (done) done.hidden = false;
}

/* ---------- star picker (native radios, JS-painted) ---------- */
function wireStars() {
  const group = $("#rateStars");
  if (!group) return;
  const labels = [...group.querySelectorAll(".star")];
  group.addEventListener("change", (e) => {
    const value = Number(e.target.value);
    labels.forEach((label, i) => label.classList.toggle("filled", i < value));
    group.setAttribute("aria-label", `Your rating: ${value} of 5 stars`);
  });
}

/* ---------- Turnstile ---------- */
function setupTurnstile() {
  const meta = document.querySelector('meta[name="turnstile-sitekey"]');
  const sitekey = meta ? meta.content.trim() : "";
  if (!sitekey) return; // development: server skips verification only when its secret is unset too
  hasSiteKey = true;

  window.__pnpTurnstileOnload = () => {
    try {
      widgetId = window.turnstile.render("#turnstileSlot", {
        sitekey,
        theme: document.documentElement.dataset.theme === "light" ? "light" : "dark",
        callback: (token) => { captchaToken = token; },
        "expired-callback": () => { captchaToken = ""; },
        "error-callback": () => { captchaToken = ""; },
      });
    } catch (err) {
      console.error("Turnstile render failed:", err);
    }
  };

  const script = document.createElement("script");
  // The API only invokes a named callback when the URL carries ?onload=<name>;
  // render=explicit stops auto-render (we render manually below).
  script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=__pnpTurnstileOnload&render=explicit";
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
}

/* ---------- submit ---------- */
function wireForm() {
  const form = $("#rateForm");
  const errorEl = $("#rateError");
  if (!form) return;

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideError(errorEl);

    const ratingInput = form.querySelector('input[name="rating"]:checked');
    const rating = ratingInput ? Number(ratingInput.value) : 0;
    if (!rating) return showError(errorEl, "Please choose a star rating.");

    // Resolve the captcha token before submitting — never send an empty one.
    let turnstileToken = "dev-mode"; // no sitekey configured (local dev); the server
                                     // skips verification only when its own secret is unset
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
      rating,
      name: ($("#rateName") || {}).value || "",
      email: ($("#rateEmail") || {}).value || "",
      website: ($("#rateHoneypot") || {}).value || "", // honeypot
      turnstileToken,
    };

    const submitBtn = $("#rateSubmit");
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await fetch(RATE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      let data = {};
      try { data = await res.json(); } catch { /* ignore */ }

      if (res.ok) {
        localStorage.setItem(RATE_PREFIX + gameKey, String(Date.now()));
        if (hasSiteKey && window.turnstile && widgetId != null) window.turnstile.reset(widgetId);
        captchaToken = "";
        showDone("Thanks — rating recorded.");
        loadSummary();
        return;
      }

      if (res.status === 409) {
        localStorage.setItem(RATE_PREFIX + gameKey, String(Date.now()));
        showDone("This email has already rated this game.");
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