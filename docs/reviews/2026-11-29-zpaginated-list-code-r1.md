# CODE review r1 — zPaginated list envelope (#537)

Reviewed commit: `eeb11cfcb` (base `95d9cdbd7`, the approved plan on top of #550) · Reviewer: Codex
CLI via Orca worker, model `gpt-6-luna`, effort `medium` (user choice 2026-11-29) · Review worktree
`../ERP-FLAMBOYAN-review-537` · Slices of at most 5 files, per track (Full tier)

| Slice | Track | Files | Dispatch | Verdict |
|---|---|---|---|---|
| C1 | contract | `lib/paginated.ts`, `paginated.test.ts`, `r014-list-envelope.ts`, `r014-list-envelope.test.ts`, `conventions/index.ts` | `ctx_530076cd5cb6` | REVISE |
| C2 | contract | `r014-baseline.ts`, activity-log, `forecast.schema.ts`, recipe, sales-analytics | `ctx_d1f329e7422f` | APPROVED |
| C3 | contract | RM buffer + test, RM note + test, rm-forecast | `ctx_6c53fd962584` | APPROVED |
| C4 | contract | FG stock, RM stock, item issuance, outlet stock, outlet upload | `ctx_4f4d5767c551` | APPROVED |
| C5 | contract | prodev options + test, `prodev.fields.ts`, projection + test | `ctx_acdb6bdecede` | APPROVED |
| C6 | contract | prodev recommendation + test, purchase tracking, QC handover, QC incoming | `ctx_95124f738c0a` | APPROVED |
| C7 | contract | QC issue, RBAC account/division/role, stock opname | `ctx_bb508302207c` | APPROVED |
| C8 | contract | warehouse stock, stock transfer | `ctx_1402241124e5` | APPROVED |
| B1 | be | 3 API schema re-exports, 2 services | `ctx_461219524b03` | APPROVED |
| B2 | be | 2 re-exports, 2 services, buffer route test | `ctx_f00a8e504e01` | APPROVED |
| B3 | be | 5 API tests | `ctx_ce0cbbd09cfa` | APPROVED |
| F1 | be + fe | last API test, 2 web services, 2 security evidence files | `ctx_86e24d2261e3` | REVISE |
| D1 | docs | `rules/api.md`, `rules.md`, `backend-code-review`, `frontend-api-client`, `check-conventions.md` | `ctx_05c40068749e` | APPROVED |
| D2 | docs | ADR 0022, ADR README | `ctx_18232e9d0aed` | APPROVED |

Every APPROVED slice reported no finding. Integrity classes and OWASP rows: n/a in every slice (no
route handler, query, auth, or data path changed).

## Findings and dispositions

- C1-1 · medium · R014 · `packages/shared/scripts/conventions/r014-list-envelope.ts:153`
  evidence: helper names are inferred only from helper objects whose literal has `items`, `total`, and
  `page`; paging-only helpers spread next to `items` can escape.
  **Disposition: accepted.** The author confirmed the gap at `r014-list-envelope.ts:63-68`:
  `resolveSpread` resolved only a same-file identifier. An imported paging helper
  (`...pagingFields`) or a called one (`...paging()`) passed the gate. Fixed in `b9d75979d`: the
  resolver follows import aliases through the type checker and resolves a call to a function that
  returns an object literal. 8 new tests, 5 failed before the fix; a real plant of an imported helper
  in `rbac/role/role.schema.ts` gave 2 R014 hits (0 with the old detector), reverted.
- C1-2 · low · `r014-list-envelope.test.ts:19`: tests call `makeR014` directly; no proof that the runner
  uses R014. **Disposition: accepted.** `b9d75979d` adds an assertion that the exported `rules` of
  `conventions/index.ts` contain `R014`.
- F1-1 · medium · AC6: the grep still matches historical review files.
  **Disposition: rejected.** AC6 scopes the grep to `-- packages apps/api/src apps/web/src`
  (plan, BR5 row). At `eeb11cfcb` that exact grep exits 1 with no hit. The unscoped hits are
  historical records that stay unchanged by rule (`docs/reviews/2026-11-11-rm-notes-*`,
  `docs/superpowers/**`, `apps/api/docs/superpowers/**`; plan F4) plus ADR 0022 and the plan, which
  name the old names to describe the rename.

## Candidate lessons

- C1-1: a convention check that resolves helpers by same-file lookup misses imported helpers. This is
  the L348 class (a gate blind after code moves across files). L348 is active and its guard (plant
  one violation per pattern) caught it once the review named the pattern. No new lesson; the fix
  commit adds the cross-file plant as a test.
