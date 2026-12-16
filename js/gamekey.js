/* Shared game-key normalization.
   A game's voting identity is its normalized title (voting-plan.md §4.3, decision 6).
   MUST stay byte-identical to the copy inside functions/api/vote.js and the
   normalization used by .github/workflows/sync-votes.yml. */

export function gameKeyOf(title) {
  return String(title || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w]+/g, "_")
    .replace(/^_+|_+$/g, "");
}