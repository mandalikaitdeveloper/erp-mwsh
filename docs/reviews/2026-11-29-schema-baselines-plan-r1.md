# Plan review r1 — schema baselines (#550)

Reviewed commit: `2f8fa81d8` · Stage: PLAN (Standard, combined DESIGN+PLAN) · Reviewer: Codex CLI
via Orca worker, model `gpt-6-luna`, effort `medium` (user choice 2026-11-29) · Slices: A (R005,
dispatch `ctx_7d533d329c16`), B (inline enums, dispatch `ctx_d33119271218`)

## Slice A — Verdict: REVISE

- id: A1 · severity: medium · path: `docs/plans/2026-11-29-schema-baselines.md:29`
  evidence: F1 claims no app imports the summary schema or DTO, but grep finds
  `apps/api/src/modules/application/forecast/{rm,discontinue}/sign-off/sign-off.schema.ts` importing
  `ResponseSignOffSummarySchema`; deleting the export breaks these consumers.
  fix: include every API adapter consumer in Discovery and T3, or keep a compatible export.
  **Disposition: rejected.** Both adapters re-export a named list that holds `ResponseSignOffSchema`,
  not the summary (`apps/api/src/modules/application/forecast/rm/sign-off/sign-off.schema.ts:1-10`).
  `grep -rn SignOffSummary apps packages` finds only the shared file, `r005-baseline.ts:15`, and
  `r005-schema-dto.test.ts:175`. F1 now cites the adapters and the grep. The grep did show a real
  gap: the R005 test pins the baseline content. Added as F7 and to T3 files and Ownership.
- id: A2 · severity: medium · path: `docs/plans/2026-11-29-schema-baselines.md:46`
  evidence: N1 says no app changes, but app adapters import the symbol; the summary schema is a plain
  `z.object`, `.omit()` keeps its unknown-key policy and fields.
  fix: amend N1 and AC/ownership to migrate the API adapter imports and keep the response behavior.
  **Disposition: rejected** for the import part (same evidence as A1). The equivalence part is
  accepted as already planned: T3 step 4 of the worker spec adds a schema test that pins the
  `sign_off` behavior before and after.

Coverage: plan, three schemas, baseline script, H01 `rules/api.md` 1-90, grep of `apps/api/src` and `apps/web/src`.

## Slice B — Verdict: REVISE

- id: B1 · severity: medium · rule: H01 · path: `docs/plans/2026-11-29-schema-baselines.md:75`
  evidence: T2 removals need reviewed value equality and normalization; inline enum schemas can carry
  custom Zod options and order.
  fix: inventory all schemas and record per-schema option, order, and export checks in T2.
  **Disposition: accepted.** The plan now has the inline copy inventory (12 rows: file:line, Prisma
  enum, replacement, option/order/export to keep). It records the `me.schema.ts` message, the exports
  `RmPlanningGroupSchema`, `RMWorkOrderChangeTypeSchema`, `RMWorkOrderStatusSchema`, and the
  `stock-condition` order difference (`RM, FG` vs `FG, RM`: same membership). T2 Verification now
  requires the report to list each row.

Coverage: plan, `enums.ts`, `allowlist.ts`, `enum-parity.ts`, the Prisma enum declarations, H01.

## Candidate lessons

- None new. A1 came from a reviewer grep that matched an import list it did not read to the end.
