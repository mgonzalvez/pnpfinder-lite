/* Shared prominent rating display — used on game cards, list rows, and the
   game detail page. Visual language: gold stars (site token --star), big
   tabular score, the word "rating", and a quiet mono vote count.
   Flat colors only, per the Gonzhome PnP Design Standard. */

export function ratingDisplayEl(stats) {
  // stats: { votes: number > 0, avg: number }
  const votes = Math.max(0, parseInt(stats.votes, 10) || 0);
  const raw = Number.isFinite(parseFloat(stats.avg)) ? parseFloat(stats.avg) : 0;
  const avg = Math.min(5, Math.max(0, raw));
  if (votes <= 0) return null;

  const wrap = document.createElement("div");
  wrap.className = "rating-display";
  wrap.setAttribute("role", "img");
  wrap.setAttribute(
    "aria-label",
    `Rated ${avg.toFixed(1)} out of 5 from ${votes} ${votes === 1 ? "vote" : "votes"}`
  );

  const stars = document.createElement("span");
  stars.className = "rd-stars";
  stars.setAttribute("aria-hidden", "true");
  const filled = Math.round(avg);
  for (let i = 1; i <= 5; i++) {
    const s = document.createElement("span");
    s.className = i <= filled ? "rd-star on" : "rd-star";
    s.textContent = "★";
    stars.appendChild(s);
  }

  const score = document.createElement("span");
  score.className = "rd-score";
  score.textContent = avg.toFixed(1);

  const word = document.createElement("span");
  word.className = "rd-word";
  word.textContent = "rating";

  const count = document.createElement("span");
  count.className = "rd-count";
  count.textContent = `(${votes} ${votes === 1 ? "vote" : "votes"})`;

  wrap.append(stars, score, word, count);
  return wrap;
}