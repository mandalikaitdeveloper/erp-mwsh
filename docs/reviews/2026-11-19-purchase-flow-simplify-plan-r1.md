# Purchase PLAN review, round 1

Reviewed commit: `e41a7b6c4`
Reviewer: AGY 1.5.9, `gemini-4-hydrogen-high`, effort high
Verdict: REVISE

The initial attempt timed out. The retry returned this review.

**Verdict: REVISE**

## Summary

The plan aligns well with the approved design (`af8066f7f`) across schema/contract lock (`T4`), serialized policy locking (`N2`, `T8`), dual draft paths, PO scopes, and deferred QC boundaries (`T19`–`T20`). However, it has two High blockers and one Medium gap around cross-track integration, verification gating, code review scheduling, and rollout-gate ownership.

## Findings

1. **High — Missing BE/FE integration task and full post-integration verification (`N4`, `T11`, `T15`, `T17`, `T23`)**
   - **Evidence:** `N4` and `Ownership` split BE (`feature/purchase-flow-simplify-be`, `T7`–`T11`) and FE (`feature/purchase-flow-simplify-fe`, `T12`–`T16`, `T23`) into separate worktrees after `T6`. After both tracks hand off (`T11`, `T23`), `T17` (`Depends: T11, T23`) only updates docs/Postman and runs `postman:validate`. No task merges the BE and FE branches back into `feature/purchase-flow-simplify` or runs full `backend-verify`, `frontend-verify`, and `bun run check:parity --strict` on the integrated codebase before QA (`T19`–`T22`). Additionally, `T15` (`Depends: T12, T13`) requires running `bun run check:parity --strict` "after the backend is present" inside an isolated FE worktree where `T7`–`T9` do not exist.
   - **Fix:** Add an ARC integration task (`Depends: T11, T23`, blocking `T17` and `T18`) that merges both track branches into `feature/purchase-flow-simplify` and runs full `backend-verify`, `frontend-verify`, and `bun run check:parity --strict`. Move the parity check out of `T15` into that integration task.

2. **High — Independent code review tasks omitted from task DAG (`Execution Context`, `T10`, `T16`, `T20`)**
   - **Evidence:** `Execution Context` assigns `Code reviewer: agy:gemini-4-hydrogen-high` with `Review cap: 5 per stage`, yet no task schedules independent `backend-code-review` or `frontend-code-review`. `T10` and `T16` only run security self-reviews with targeted tests, and `T20` only checks pre-existing rule/abuse evidence during QA white-box review.
   - **Fix:** Add explicit `backend-code-review` and `frontend-code-review` tasks for `agy:gemini-4-hydrogen-high` after `T10`/`T16` (or against the integrated feature branch) before `T18`/`T19`.

3. **Medium — Unspecified implementation ownership for the `N2` rollout gate (`N2`, `T4`, `T7`, `Ownership`, `api.md`)**
   - **Evidence:** `N2` states "Gate runtime writes until rollout is complete" and `api.md` requires enabling runtime writes only after all API instances read the policy and the web client sends the revision. Neither `T4`, `T7`, nor `Ownership` includes `apps/api/src/config/env.ts` (if gated by an env flag) or specifies an operational/RBAC alternative.
   - **Fix:** Clarify in `N2` whether the gate is strictly operational (deployment sequencing / withholding `system:settings:manage` grant until rollout) or code-enforced via `apps/api/src/config/env.ts`—and if the latter, add `env.ts` to `T4` and `Ownership`.

## Coverage

- **Verified against design (`README.md`, `ui.md`, `api.md`, `data.md`, `flow.md`):**
  - Contract lock (`T4`–`T6`) precedes BE/FE tracks and includes `suppliers_name_trgm` restoration, `system:settings:manage`, `approval-policy` endpoints/revision, `candidates/ready` pagination, `PO` scopes (`open`, `all`), and `submit` policy revision.
  - Lock ordering (`N2`: policy lock before PO lock), idempotent replay before stale-revision rejection, immutable policy history + required reason (`T7`), and 27 Purchase / 7 deferred QC AC mapping (`T19`–`T20`) match the design.
  - FE wizard, default `"Draf & WO"` tab, shared category + split search URL state, stale-mode reconfirmation, `"Pengaturan System"`, and conditional approval navigation (`T12`–`T15`) match `ui.md`.

## Limitations

- Review performed solely from the supplied plan and design documents (`docs/plans/2026-11-19-purchase-flow-simplify.md` and `docs/modules/purchase/flow-simplify/*.md`); repository files, git commits (`e41a7b6c47cf55e50dbd0402b03140b9522f77fa`, `af8066f7f`), and existing schema/route paths were not inspected directly.

## Author dispositions

- F1: accepted. T24 merges the approved tracks. T15 runs warning-only parity in isolation. O7 runs full verification and strict parity after the records commit.
- F2: accepted scheduling gap. Record the independent CODE reviews as gates. The feature-plan skill, Task rules item 6, excludes gates from the task table.
- F3: accepted. T7 owns a deployment-time write gate, default off. N2 defines rollout order and isolated verification.
