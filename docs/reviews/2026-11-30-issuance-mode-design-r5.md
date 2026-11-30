# DESIGN review r5 — issuance-mode (review cap)

- Reviewed commit: ffec6dafa (delta dfc4645ec..ffec6dafa)
- Reviewer: Codex CLI (Orca worker, dispatch `ctx_3fce1a30a280`), model `gpt-6.2-sol`, effort `high`
- Author: Claude Code (`claude-opus-5-5`)
- Review worktree `git status --short` before and after: empty (review valid)

Verdict: REVISE
Summary: [Certain] I reviewed the DESIGN delta at ffec6dafa and verified the AC39 values. AC30 can pass its second check without a save, and the expanded Others fallback can paginate tied rows without a stable order. The retry description also needs to distinguish a successful resubmit from a rejected one.

Previous findings (reviewer): F39, F40, F41 (substance), F42 (precedence), F43, F44 (first save) fixed; AC39 recomputed: base 10, MAE 0.33, quantity 0.55, ratio 5.50, inactive 0.

## Findings and dispositions

- F45 medium (FQ02, T06) `README.md:154` — AC30 case 2 could reuse the saved role, give an empty diff, and pass without a request.
  - Disposition: **accepted**. AC30 uses a fresh target per case, copies while active in both, flips to inactive before the save in case 2, and asserts one request with exactly three keys plus the stored set.
- F46 medium (D10) `flow.md:40` — the expanded fallback orders the list by `updated_at` only (`rm-forecast.read.shared.ts:494-505`) while the report adds `rm.id` (`:395`); ties can skip or repeat rows across pages.
  - Disposition: **accepted**. Step 2 is decided over the filtered set before pagination; step 3 keeps its field and direction and adds `rm.id ASC` in list and report. AC40 covers ties across a page boundary.
- F47 low (DS-M07) `ui.md:79` — the retry text did not separate a successful resubmit from a rejected one (`issuance.service.ts:321-336`, `issuance.controller.ts:28-30`).
  - Disposition: **accepted**.

Cap reached (5) with REVISE; every accepted finding is fixed in the next commit. Per `review-loop.md` step 7 (Full), one `scope: fix-only` round r6 may close the loop; a high or medium finding in r6 goes to the user.
