# DESIGN review r6 — issuance-mode (scope: fix-only)

- Reviewed commit: c11ee5b6a (delta ffec6dafa..c11ee5b6a)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_a6b31b72c551`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] F45, F46, and F47 are fixed in the design delta. AC40 leaves BOM usage unspecified, so its fixture can bypass the fallback it is meant to verify. Specify a fixture that forces the updated_at fallback and distinguishes it from demand ordering.

Previous findings (reviewer): F45 fixed; F46 fixed; F47 fixed.

## Findings and dispositions

- F48 medium (T06) `README.md:156` — AC40 excludes RM Issuance only; BOM usage in the reference month would take the demand branch; tied zero demand by id can mimic the fallback.
  - Disposition: **accepted**. AC40 now fixes the mode (inactive), excludes both RM Issuance and BOM usage in 2026-10 for the filtered set, omits `sortBy` and `status`, and adds RM `G` whose `updated_at` order conflicts with its id order. Fixed in the next commit.

Round 6 is the fix-only round after the cap (`review-loop.md` step 7): a medium finding goes to the user, not to another round. Decision (user, 2026-11-30): close the DESIGN loop; the PLAN review re-checks AC40 at the plan commit.
