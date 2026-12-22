# Item S12f — DESIGN+PLAN review r9

- Reviewed SHA: `daa0bd230`; delta `06ecbac5d..daa0bd230` (Q67: next-step `peran` → `role`, `pj_name` → `pic_name`; O3 environment; T4 reports).
- Reviewer: `codex:gpt-6-luna` medium, `cli` read-only, `CODEX_HOME=~/.codex`; review worktree at `daa0bd230`, `git status --short` empty after each run.
- Runs: one whole-delta run stopped unread (BLOCKED R91: its `cat` output was cut, L557). Then two slices: a (module docs) and b (plan). Slice b stopped unread once (BLOCKED, `sed` ranges not read) and ran again with stepwise commands.
- Dispositions:
  - R9a1 (medium) rejected: it reports that `next-step.schema.ts` and `next-step.labels.ts` still hold `peran` and `pj_name`. The design is planned; T4, T7, and T13 change that code (data.md §10 "Planned", plan T4/T7/T13 Files). No doc defect.
  - R9b1 (medium) rejected: T7 Files names `apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts` (plan line 46), and the `be` May write path `apps/api/src/modules/application/warehouse/` covers it. The reviewer's T7 output was cut (its own Limitations line).
- Result: **APPROVED by disposition** (no open finding; docs unchanged).

## Slice a
Verdict: REVISE
Summary: **[Certain]** BR36 and Q67 specify new wire names and role codes, but current schema and UI still use `peran`, `pj_name`, and Indonesian wire values. AC67 conflicts with existing contract, so slice lacks a consistent design.
Findings:
- id: R9a1
  severity: medium
  rule: -
  path: packages/shared/src/warehouse/next-step.schema.ts:27
  evidence: Schema still defines `WAREHOUSE_NEXT_STEP_PERAN` as `"Staf Gudang"`, `"Kepala Gudang"`, `"PJ"` and fields `peran` and `pj_name` at lines 27–47. UI helper reads those same fields and values in `apps/web/src/features/warehouse/next-step.labels.ts:54–55`. AC67 requires `role` values `staff`, `head`, `pic` and `pic_name`, but does not resolve this mismatch.
  fix: Update wire schema and UI design to use `role`, `pic_name`, and `staff`/`head`/`pic`; keep Indonesian labels in UI.
Findings:
- id: R9a1
  severity: medium
  rule: -
  path: packages/shared/src/warehouse/next-step.schema.ts:27
  evidence: Schema still defines `WAREHOUSE_NEXT_STEP_PERAN` as `"Staf Gudang"`, `"Kepala Gudang"`, `"PJ"` and fields `peran` and `pj_name` at lines 27–47. UI helper reads those same fields and values in `apps/web/src/features/warehouse/next-step.labels.ts:54–55`. AC67 requires `role` values `staff`, `head`, `pic` and `pic_name`, but does not resolve this mismatch.
  fix: Update wire schema and UI design to use `role`, `pic_name`, and `staff`/`head`/`pic`; keep Indonesian labels in UI.
Coverage: `r9a.diff` lines 1–80; `packages/shared/src/warehouse/next-step.schema.ts` lines 1–80; `packages/shared/src/rbac/warehouse-roles.ts` lines 1–25; `apps/web/src/features/warehouse/next-step.labels.ts` lines 40–80; integration-client search returned no matches.
Limitations: Slice b and other repository files not read. Did not check schema tests, API contracts, or implementation changes.

## Slice b (retry)
Verdict: REVISE  
Summary: [Certain] Q67 callers mostly land in T4/T7/T13, and T13/T19 name AC67. T7’s `Files` list omits `apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts`, so its declared ownership does not cover every API caller found by `rg`.  
Findings:
- id: R9b1
  severity: medium
  rule: -
  path: docs/plans/2026-12-21-item-s12f-full-history.md:46
  evidence: `rg` finds `apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts`; T7’s `Files` list includes warehouse stock-opname and other API paths, but not this transfer file or a covering `apps/api/src/modules/application/warehouse/transfer/` path. Q67 calls out this API caller.
  fix: Add the transfer caller to T7’s `Files` and ensure its track’s May write paths cover it.
Coverage: `r9b.diff` lines 1–110; `apps/api/src`, `apps/web/src`, and `packages/shared/src` `rg -l` results; plan rows T4, T7, T13, T19 and ownership rows contract, be, fe. Confirmed no pipe inside task-row cells in inspected outputs; ownership write paths do not overlap.  
Limitations: [Certain] Tool truncated long diff and T7 output. Cannot confirm all statements in those truncated portions. No Git commands run; no files changed.