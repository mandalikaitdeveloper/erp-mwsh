# Plan: Recommendation Work Order approval and correction

Date: 2026-10-23 · Branch: `feature/recommendation-approval` (flow §2.0) · Tier: Standard
Modules: [forecast](../modules/forecast/README.md), purchase candidates (no module docs; legacy
`apps/api/docs/application/forecast/rm/`)

## Change brief

- Today, only the Purchase Draft sheet (`CandidateWorkOrderPanel`) can approve a Work Order or
  propose a correction. The Recommendation table shows one "Work Order" button and a correction
  badge in the Material column.
- Add the same Approve and Correction actions to the Recommendation table. The Purchase Draft
  panel stays as it is (user decision 2026-10-23).
- Split the Recommendation "Work Order" column into three columns: WO quantity, Correction
  (quantity + reason), and WO status (`Belum ada`, `Pending`, `Koreksi`, `Approved`).
- Color each row by WO status: left strip + light tint. Green = Approved, red (destructive) =
  Koreksi, neutral = Pending or no WO (user decision 2026-10-23).
- Non-goals: no PO approval status (PO `PurchaseApproval.decision`) in this table; no new
  endpoint; no new permission key; no Prisma change; no change to the Purchase Draft panel.

Design note:
- **Approach.** Reuse the candidate endpoints
  `POST|PUT|DELETE /purchase/po/candidates/<category>/:rm_slug/{work-order/approve,correction}`
  and the hooks in `features/purchase/po/candidates/use.candidates.ts`. The Recommendation row
  opens one dialog that renders the existing `CandidateWorkOrderPanel`, so the behavior is
  identical (FA03 allows a cross-feature component and hook import).
- **Permissions.** Unchanged. The backend checks `purchase:po:<category>:candidate-approve` and
  `purchase:po:<category>:candidate-correction`. The UI gates with `poPermission(scope, ...)`.
- **Data change.** None. Inspected models: `RMWorkOrder` (status `DRAFT|APPROVED`, `version`),
  `RMRecommendationCorrection` (quantity, reason, version), `SupplierMaterial.is_preferred`.
- **Contract change.** Add `purchase_category: "FRAGRANCE" | "IMPORT" | "LOCAL" | null` to
  `ResponseRmPlanningSchema`. The frontend needs it to pick the candidate endpoint (see N1).
- **Codebase findings.**
  - `candidates.service.ts:312` `assertCandidateScope` accepts a row only when the RM has
    exactly one preferred, non-deleted supplier whose bucket matches the URL category.
  - `rm-planning.scope.shared.ts:280` `fetchPlanningGroupMap` already resolves that bucket
    through `resolvePlanningGroup` (`rm-planning.utils.ts:92`). It then replaces it with
    `TESTER` or a category fallback, so `planning.group` cannot select the endpoint.
  - `candidate-work-order-panel.tsx` holds approve, save correction, and delete correction with
    optimistic `expected_version` and the 409 message. Its hooks already invalidate
    `forecastRmKeys.all`.
  - `data-table-grid.tsx` styles only cells (`meta.getCellClassName(row)`); it has no row class.
    The row color goes through `getCellClassName`, which the Recommendation columns already set.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/forecast/rm/rm-planning.schema.ts`, `packages/shared/src/forecast/rm/rm-planning.schema.test.ts` | `backend-dev-flow`, `backend-module` | H01 | `cd packages/shared && bun test src/forecast/rm` (new `purchase_category` case fails first); `bun run --cwd packages/shared gate` | – |
| T2 | be | service | `apps/api/src/modules/application/forecast/rm/internal/rm-planning.{scope,read,utils}.shared.ts` (only what N1 needs), `apps/api/src/test/forecast/rm/rm-planning.scope.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.anchor.test.ts` | `backend-database`, `backend-testing` | A04, D03, N (no N+1) | `bun test --serial --timeout 60000 src/test/forecast/rm/rm-planning.{scope,anchor,utils}.test.ts` in `apps/api` (FRAGRANCE/IMPORT/LOCAL, TESTER RM keeps its supplier bucket, no valid preferred → null; fails first); API typecheck | T1 |
| T3 | fe | logic | `apps/web/src/features/forecast/rm/recommendation-state.ts`, `apps/web/src/test/forecast/rm/recommendation-state.test.ts` | `frontend-api-client`, `frontend-testing` | FA04, FT02 | `bun run --cwd apps/web test:logic src/test/forecast/rm/recommendation-state.test.ts` (`workOrderReviewState`: none / pending / correction / approved; fails first) | T1 |
| T4 | fe | ui | `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `apps/web/src/features/forecast/rm/components/recommendation-work-order-dialog.tsx` (new), `apps/web/src/features/forecast/rm/components/index.tsx`, `apps/web/src/test/forecast/rm/components/recommendation-columns.test.tsx`, `apps/web/src/test/forecast/rm/components/recommendation-work-order-dialog.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FA03, FU (DS tokens), DS-N01–N04, FS (permission gating) | `bun run --cwd apps/web test:ui src/test/forecast/rm/components` (3 split columns, row strip class per state, Approve/Koreksi button gated by `poPermission`, hidden when `purchase_category` is null or readOnly; fails first); `visual: /forecast/rm Rekomendasi` | T2, T3 |
| T5 | docs | docs | `docs/modules/forecast/README.md`, `apps/api/docs/application/forecast/rm/README.md`, `docs/testing/forecast-rm-recommendation-fe-uit.md` | `module-documentation` | – | links resolve; UIT section "WO approval in Recommendation (2026-10-23)"; runs before the CODE review | T4 |

Notes:
- N1: `purchase_category` = the bucket of `resolvePlanningGroup(preferred)` mapped
  `FFO→FRAGRANCE`, `FP_IMPORT→IMPORT`, `FP_LOCAL→LOCAL`, else `null`. It ignores the `TESTER`
  override and the category fallback, so it equals what `assertCandidateScope` accepts. Read it
  from the same `supplierMaterial.findMany` in `fetchPlanningGroupMap`; no extra query.
- N2: State rule. No WO → `Belum ada` (neutral, no strip). `DRAFT` without correction quantity →
  `Pending` (neutral strip). `DRAFT` with correction quantity → `Koreksi` (`border-destructive`
  strip, `bg-destructive/5`). `APPROVED` → `Approved` (`border-success` strip, `bg-success/5`).
  Approve and correction show only for `DRAFT`, like the panel.
- N3: The strip goes on the first visible cell; the tint on every cell through
  `getCellClassName`. Pinned cells keep their `--column-pin-tint` background, so the tint
  sets that variable instead of `bg-*` on pinned cells. `data-table-grid.tsx` does not change.
- N4: Remove `CorrectionBadge` from the Material column; the new Correction column replaces it.
  The CSV/print `recommendation_correction` column does not change.

### Follow-up after the draft PR (user request 2026-10-23 15:01 WIB)

- A Recommendation row without a Work Order can get a correction too (when it has a need). Status
  `Koreksi` (red) like a DRAFT with a correction; only the correction action shows (no Approve).
  A Work Order created later keeps the correction of its period.
- New filter "Status WO" on Recommendation: Semua, Kosong, Pending, Koreksi, Approved. Values match
  the Status WO column: `EMPTY` = no WO and no correction quantity; `PENDING` = DRAFT without a
  correction quantity; `CORRECTION` = a correction quantity and no APPROVED WO; `APPROVED`. The filter
  runs in SQL before paging, so CSV and print follow it.
- Contract: `QueryForecastRmSchema.work_order_review` (`EMPTY` | `PENDING` | `CORRECTION` | `APPROVED`).

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T6 | contract | shared contract | `packages/shared/src/forecast/rm/rm-planning.schema.ts`, `rm-planning.schema.test.ts` | `backend-module` | H01 | `cd packages/shared && bun test src/forecast/rm` (fails first) | – |
| T7 | be | service | `apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts`, `rm-planning.scope.shared.ts`, `rm-forecast.read.shared.ts`, `apps/api/src/test/forecast/rm/rm-forecast.work-order-correction.service.test.ts`, `rm-planning.scope.test.ts` | `backend-database`, `backend-testing` | A04, D03, D12 | `bun test --serial --timeout 60000` on the two test files (fails first): correction without WO saves and deletes; APPROVED still rejects (400); filter per value before paging. No finalized-period guard: the DRAFT correction path has none today (only approve and Work Order save use `assertWorkOrderPeriodOpen`), so both paths stay the same | T6 |
| T8 | fe | ui | `apps/web/src/features/forecast/rm/recommendation-state.ts`, `planning-state.ts`, `components/recommendation-columns.tsx`, `components/recommendation-work-order-dialog.tsx`, `components/index.tsx`, `use.rm.ts`, `apps/web/src/features/purchase/po/candidates/components/candidate-work-order-panel.tsx` (`workOrder` may be `null`), tests under `apps/web/src/test/forecast/rm/` | `frontend-ui`, `frontend-testing` | FA04, FT02, DS | `test:logic` + `test:ui src/test/forecast/rm` (fails first) | T6 |
| T9 | docs | docs | `apps/api/docs/application/forecast/rm/README.md`, `docs/testing/forecast-rm-recommendation-fe-uit.md` | `module-documentation` | – | links resolve | T7, T8 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus-5.5 | `feature/recommendation-approval` | `packages/shared/src/forecast/rm/` | `apps/web/`, `apps/api/src/` |
| be | claude:opus-5.5 | `feature/recommendation-approval` | `apps/api/src/modules/application/forecast/rm/internal/`, `apps/api/src/test/forecast/rm/` | `apps/web/`, `packages/` |
| fe | claude:opus-5.5 | `feature/recommendation-approval` | `apps/web/src/features/forecast/rm/`, `apps/web/src/test/forecast/rm/` | `apps/api/`, `packages/`, `apps/web/src/features/purchase/` |
| docs | claude:opus-5.5 | `feature/recommendation-approval`, after T4 | `docs/modules/forecast/`, `apps/api/docs/application/forecast/rm/`, `docs/testing/forecast-rm-recommendation-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; user answer "1" in the session on 2026-10-23, after the plan was shown)
- Transport: `inline`
- Orchestrator: `none`
- Doc author: `claude:opus-5.5`
- Doc reviewer: `none`
- Main executor (contract + be): `claude:opus-5.5`
- Parallel executors (fe, be-<module>, or `none`): `none`
- Code reviewer: `codex:gpt-6.1-sol` (effort medium)
- Review cap: `3`
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `n/a` (inline, one branch)
- Fork SHA (track worktrees start here): `n/a`
- Base commit: `e0556402`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): main checkout; test DB `flamboyan_test` (remote until 13:22 WIB, then local `127.0.0.1` by user request), `REDIS_DB` 1; no dev server

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| T1 | T1 | claude:opus-5.5 | e0556402 → 39f8b6c0 | `cd packages/shared && bun test src/forecast/rm` (RED 1 fail → GREEN 77 pass); `bun run --cwd packages/shared gate` | 0 | 894 pass |
| T2 | T2 | claude:opus-5.5 | 39f8b6c0 → 4654eb62 | `bun test --serial --timeout 30000 src/test/forecast/rm/rm-planning.{scope,anchor}.test.ts` (RED: missing `purchaseCategory` → GREEN 44 pass); API `tsc --noEmit` (8 GB heap) | 0 | Default 5 s timeout failed a hook on the remote test DB (L029). A two-preferred case was dropped: the partial unique index forbids it; `resolvePlanningGroup` unit test covers it |
| docs | – | claude:opus-5.5 | d804b1aa → 04cd6d88 | `bun .agents/skills/lessons-learned/scripts/lessons.ts check` | 0 | User request mid-run: removed mentions of other projects from lessons and the lessons-learned skill |
| T3 | T3 | claude:opus-5.5 | 04cd6d88 → ccea422e | `bun run --cwd apps/web test:logic src/test/forecast/rm/recommendation-state.test.ts` (RED 4 fail: not a function → GREEN 12 pass) | 0 | – |
| T4 | T4 | claude:opus-5.5 | ccea422e → 4f90434e | `bun run --cwd apps/web test:ui src/test/forecast/rm` (RED 7 + import fail → GREEN 111 pass); `bun run --cwd apps/web gate` | 0 | gate: conventions 0 error (1 pre-existing F003 warn in settings), arch, tsc, logic 1759 pass. `index.test.tsx` header list updated: "Work Order" → "Qty WO", "Koreksi", "Status WO". Dialog reads the live row by slug, so it shows APPROVED after an approval. Visual check pending user go-ahead |
| T5 | T5 | claude:opus-5.5 | 4f90434e → d32101bb | link check by hand (module README, legacy RM README, UIT) | 0 | No Postman change: no endpoint added or changed |
| security | be, fe | claude:opus-5.5 | d32101bb | `bun run check:security` | 0 | [`2026-10-23-recommendation-approval-security.md`](../reviews/2026-10-23-recommendation-approval-security.md): no finding, PASS |
| docs | – | claude:opus-5.5 | 65a57292 → 5dbe58c5 | `git grep -i` for other project names outside `docs/superpowers/` → no hit; `lessons.ts check` | 0 | User request: deleted 17 review records of the other project in `docs/reviews/`, neutral evidence in L012, neutral server note in `docs/testing/fg-builder-uit.md`; `docs/superpowers/` kept by user decision. No script reads the deleted files (`check-security-quality.ts` reads only `*-security.md`) |
| review | slice B r1 | codex:gpt-6.1-sol (medium) | 5dbe58c5 | DESIGN review, workflow docs | – | REVISE: F1 medium, F2–F3 low; all accepted, fixed in 0a6b8047 ([r1](../reviews/2026-10-23-recommendation-approval-design-r1.md)) |
| review | slice B r2 | codex:gpt-6.1-sol (medium) | 0a6b8047 | fix diff only | – | APPROVED, F1–F3 closed ([r2](../reviews/2026-10-23-recommendation-approval-design-r2.md)) |
| review | slice A r1 | codex:gpt-6.1-sol (medium) | 5dbe58c5 | CODE review, branch | – | REVISE: F1, F2 medium; F3, F4 low; all accepted ([r1](../reviews/2026-10-23-recommendation-approval-code-branch-r1.md)); fixes test-first, `test:ui src/test/forecast/rm` 113 pass, web tsc 0 |
| review | slice A r2 | codex:gpt-6.1-sol (medium) | d6e62338 | CODE review, fix diff + full slice A | – | APPROVED: F1, F2, F4 closed; F3 low reopened for the delete replay status (404), fixed in the evidence text only ([r2](../reviews/2026-10-23-recommendation-approval-code-branch-r2.md)) |
| verify | be | claude:opus-5.5 | 7a1ab0c8 | `backend-verify` (remote test DB) | stopped | Stopped by the user's question: two seed-test timeouts on the remote test DB. `.env.test` moved to local `flamboyan_test` (103/103 migrations). Lesson: L023 evidence updated |
| verify | be | claude:opus-5.5 | 7a1ab0c8 | `backend-verify` (local test DB `flamboyan_test`, `REDIS_DB` 1) | 0 | bun, prisma, migrate (dev + test), conventions, arch 22, typecheck, shared 894, API test 3963 pass / 0 fail (312 files, 337 s), parity strict, web typecheck, check:security PASS |
| verify | fe | claude:opus-5.5 | 7a1ab0c8 | `apps/web check`, `test:logic`, `test:ui`, `verify-greps.ts`, route tree | 1 → 0 | check 0 error (1 pre-existing F003 warn), arch 9, tsc 0; logic 1759 pass; UI 1148 pass, 1 fail `qc/handover/handover-receive-dialog.test.tsx` (not touched by this branch; known parallel-run flake, L027), passes alone 4/4; greps no hit (332 added lines); routeTree unchanged. Build skipped: no route, config, or dependency change |
| change | fe | claude:opus-5.5 | afc348ea → 954cf8bf | `bun run --cwd apps/web test:ui src/test/forecast/rm` (RED: no "Work Order" group header → GREEN 113 pass); `apps/web check` | 0 | User request after PR #162: one "Work Order" group header over Qty WO, Koreksi, Status WO. Leaf ids unchanged, so CSV/print columns do not change. The grouped header turns off drag reorder on this table (`data-table-grid.tsx`: drag needs one header row). Visual not run. Invalidates code review r2 (new code after the approved commit) |
| review | slice A r3 | codex:gpt-6.1-sol (medium) | 954cf8bf | CODE review, grouped header diff | – | REVISE: F1 medium, a pinned group header used the pin of any leaf and offset 0. Accepted; user chose to keep pinning, so the shared DataTable computes pin side and offset per header segment ([r3](../reviews/2026-10-23-recommendation-approval-code-branch-r3.md)); tests RED → GREEN; UI 139, logic 18 pass. Round 4 runs past the cap of 3 by user decision ("Lanjutkan ronde sampai approved") |
| review | slice A r4 | codex:gpt-6.1-sol (medium) | 95240438 | CODE review, pin fix diff | – | REVISE: F1 medium, a right-pinned last leaf merged with its center siblings in one header cell. Accepted; header rows now built from left, center, and right header groups ([r4](../reviews/2026-10-23-recommendation-approval-code-branch-r4.md)); full UI 1150 pass, 1 known flake (L027) |
| review | slice A r5 | codex:gpt-6.1-sol (medium) | 015a51c7 | CODE review, grouped header + pin fixes since 954cf8bf | – | APPROVED: round 3 and 4 F1 closed, no new finding ([r5](../reviews/2026-10-23-recommendation-approval-code-branch-r5.md)). Open: no browser visual check; the first-leaf-left-adjacent case is checked statically only |
| change | fe | claude:opus-5.5 | 318d393e → 82c49c61 | `test:logic src/test/components/table` 23 pass; `test:ui src/test/components/table` 24 pass; `test:ui src/test/forecast/rm src/test/outlet` 117 pass; web tsc 0 | 0 | User correction: the group header had turned off header drag reorder (`canDrag` needed one header row); the author accepted that trade-off without asking. Fix: `column-order.ts` `reorderByHeaderRow` applies a drag in any header row to the leaf order (a group moves its leaves, a leaf stays in its group, pinned and hidden columns keep their slots); the grid gives each header row its own drag items. Tests RED first (`column-order.test.ts` missing module; grid test: group header not draggable). Lesson L030 |
| change | fe | claude:opus-5.5 | 82c49c61 → dbd834bc | `test:ui src/test/forecast/rm` 113 pass (RED first: legend present; PDF had `recommendation_correction`); `apps/web check` 0 error | 0 | User requests: remove the Needs Buy legend line (user screenshot); PDF without Koreksi (CSV keeps it); smaller gap between the filter card and the table (CardHeader bottom padding 0). Visual not run |
| review | slice A r6 | codex:gpt-6.1-sol (medium) | dbd834bc | CODE review, drag + legend + PDF + gap | – | REVISE: F1 medium (drag identity by column id merges split group segments), F2 medium (nested array remounts headers on swap). Both accepted, fixed test-first ([r6](../reviews/2026-10-23-recommendation-approval-code-branch-r6.md)); UI 143, logic 24 pass |
| T6 | T6 | claude:opus-5.5 | 6e5d3182 → 5be06382 | `bun test src/forecast/rm` in `packages/shared` (RED 1 fail → 78 pass); shared gate 895 pass | 0 | – |
| T7 | T7 | claude:opus-5.5 | 5be06382 → 2a15e364 | `bun test --serial --timeout 60000` correction service (RED 2 → 7 pass), candidate routes 30 pass, scope (RED 1 → 10 pass), forecast routes; API tsc 0; conventions 0 | 0 | Correction allowed without a Work Order (`lockCorrectableWorkOrder`); APPROVED still 400. The candidate route test that required a Work Order now asserts the new rule. Status WO filter joins `rm_work_orders` and `rm_recommendation_corrections` on (rm, anchor period); both are unique on (rm_id, month, year), so no row fan-out |
| T8 | T8 | claude:opus-5.5 | 2a15e364 → 0def0b13 | `test:logic src/test/forecast/rm` (RED 2 → 131 pass); `test:ui src/test/forecast/rm src/test/purchase/po/candidates` (RED 3 → 182 pass); full `test:ui` 1157 pass; full `test:logic` 1767 pass; `apps/web check` 0 error; verify-greps no hit | 0 | `CandidateWorkOrderPanel.workOrder` is now nullable (no Work Order: correction only, no Approve). Review button on rows without a Work Order is gated by the correction key only. The Status WO filter shows only on Recommendation tabs (`table.group`) |
| T9 | T9 | claude:opus-5.5 | 0def0b13 → bffc7dbe | link check by hand | 0 | Legacy RM README and UIT updated. No Postman change: no route added; one query param added to `GET /forecast/rm` |
| verify | be | claude:opus-5.5 | c6eec1b1 | `bun run --cwd apps/api test` (local test DB) | 0 | 3966 pass, 0 fail (312 files, 393 s) |
| review | slice A r7 | codex:gpt-6.1-sol (medium) | c6eec1b1 | CODE review, T6–T9 + r6 fixes | – | REVISE: F1 medium (list did not send the filter), F2 medium (CSV/PDF did not send it; report contract lacked it), F3 medium (no race test). All accepted, fixed test-first; mutation check for F3 ([r7](../reviews/2026-10-23-recommendation-approval-code-branch-r7.md)) |
| review | slice A r8 | codex:gpt-6.1-sol (medium) | 0cc0ebbe | fix diff r7 | – | REVISE: F1, F2 closed; F3 medium (race helper did not release the lock on a failed setup); F4 low (service test asserted only the last call). Both accepted and fixed ([r8](../reviews/2026-10-23-recommendation-approval-code-branch-r8.md)). Incident: overlapping test runs on one slot gave false failures; lesson L031; full suite rerun alone |
| verify | be | claude:opus-5.5 | 48fef499 | `bun run --cwd apps/api test` (local test DB, alone on the slot) | 0 | 3968 pass, 0 fail (312 files, 431 s) |
| review | slice A r9 | codex:gpt-6.1-sol (medium) | 48fef499 | fix diff r8 | – | **APPROVED**: F3, F4 closed, no new finding ([r9](../reviews/2026-10-23-recommendation-approval-code-branch-r9.md)) |
