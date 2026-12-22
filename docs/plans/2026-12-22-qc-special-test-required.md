# Plan: QC special test required per item (#1028)

Date: 2026-12-22 · Branch: `feature/item-s12d-followups` (flow §2.0) · Tier: Full (branch tier) · Plan c of 4
Modules: [qc/special-test-required](../modules/qc/special-test-required/README.md) ([ui](../modules/qc/special-test-required/ui.md),
[api](../modules/qc/special-test-required/api.md), [data](../modules/qc/special-test-required/data.md),
[flow](../modules/qc/special-test-required/flow.md)); builds on [qc/special-test](../modules/qc/special-test/README.md).
Master plan, shared `Execution Context`, and joint QA: [2026-12-22-item-s12d-followups](2026-12-22-item-s12d-followups.md).

## Change brief

Issue #1028, decided by Kujangga (2026-12-21) and the user (2026-12-22): the item master gets the flag
`special_test_required` ("Wajib uji khusus") for purchasable items (README BR1–BR4). A check of a lot of a flagged item
that takes a new sample with a plan must hold a special test: the server refuses with 422 `QC_SPECIAL_TEST_REQUIRED` in
`planDecision` (api.md → Refusal), and the "Cek Kualitas" dialog shows the tick on and locked (BR5–BR10). One migration
adds the column, its archive mirror, and the CHECK `items_special_test_required_purchasable_check` (data.md §1–§2).
Every writer that turns `plan_purchase` off clears the flag (data.md §3: form, bulk, CSV). Non-goals: default test names
per item, a bulk flag action, a list filter (README A1); other QC flows.

## Per position

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready 2026-12-22; ui.md | ARC (Mikael) |
| ARC | Mikael | T4–T6, T16–T17 | Contract commit (migration + shared), records | BE, FE; after T16: QA (master T10) |
| BE | Mikael | T7–T11 | Item writers and QC rule with tests; typecheck green | ARC |
| FE | Mikael | T12–T15 | Item forms and the locked tick with tests | ARC |
| QA | Mikael | master T10–T13 | Joint QA report | User |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/qc/special-test-required/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready 2026-12-22; ui.md committed `82eef69be` | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | `self-review SA` row in the master ledger | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off SHA `82eef69be`, draft PR #1052 | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (`Item`, `ItemArchive`), `apps/api/prisma/migrations/<ts>_item_special_test_required/migration.sql`, `packages/shared/src/item/item.schema.ts` (request fields of the four RM and FG create and update schemas, optional response field, report key list `:18-26`), `item.schema.test.ts`, `packages/shared/src/item/import/import.schema.ts` (`SPECIAL TEST REQUIRED`), `packages/shared/src/qc/incoming/incoming.schema.ts` (optional lot field `special_test_required`), `incoming.schema.test.ts` | `backend-database`, `backend-module`, `backend-testing` | D01, D13, H01, H06 | Two phases (`orchestrator` O4): schema edit → main session `migrate diff` into the migration folder → hand-written CHECK appended (N1). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration`. Shared tests fail first (flag accepted on RM, response field optional, CSV column listed): `cd packages/shared && bun test src/item src/qc/incoming`; `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T5 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Plan self-review before the start bundle (`feature-plan` step 8), so it runs before T4: `self-review ARC` row in the master ledger (master T5) | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA of the branch (master N3), next BE and FE | T4 |
| T7 | be | BE | service | `apps/api/src/modules/application/item/item.service.ts` (create, update, `mapItem`), `item-create.shared.ts`, `item/fg/fg-plan-purchase.service.ts`, `item-log.service.ts` (`TRACKED_FIELDS`), `item-report.service.ts`, `item/retention/item-retention.service.ts`, `apps/api/src/test/item/item-special-test-required.test.ts` (new), `apps/api/src/test/item/item-log.test.ts` | `backend-module`, `backend-database`, `backend-testing` | A04, D03, S10 | AC1–AC4, AB2, AB3 fail first: RM flag saved; FG without `plan_purchase` → 422 `ITEM_SPECIAL_TEST_NOT_PURCHASABLE`; form and bulk Rencanakan Pembelian off clear the flag; log "Wajib uji khusus: Tidak → Ya"; QC-only user → 403; retention copies the column. `bun run --cwd apps/api test src/test/item`; `bun run --cwd apps/api typecheck` | T6 |
| T8 | be | BE | import | `apps/api/src/modules/application/item/import/import.schema.ts`, `import/bulk/bulk.upsert.ts`, `import/import-purchase.shared.ts`, `apps/api/src/test/item/import/` (new cases in a new file `item-import-special-test.test.ts`) | `import-pipeline`, `backend-testing` | J01, S10 | AC5: export column `Ya`/`Tidak`; import sets it, empty keeps it, FG row with `Ya` and `plan_purchase` false after the row → row error, FG row turning `plan_purchase` off writes `false` (N2). `bun run --cwd apps/api test src/test/item/import`; `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-rules.shared.ts` (`planDecision`), `incoming/internal/incoming-decision-view.shared.ts` (lot field), `apps/api/src/test/qc/incoming/incoming.special-test-required.test.ts` (new) | `backend-module`, `backend-testing` | A04, D12, S10 | AC6 (detail field), AC7–AC13, AB1 fail first: flagged + Release without tests → 422 `QC_SPECIAL_TEST_REQUIRED`, nothing stored; with one test → 201; REJECT_LOT → 201; no plan → 201; no Default Uji Khusus → 422 with the BR8 message; flag turned on after the detail read → 422 (BR9); unflagged → 201. `bun run --cwd apps/api test src/test/qc/incoming`; `bun run --cwd apps/api typecheck` | T6 |
| T10 | be | BE | self-review | – | `backend-security-review` | – | Ledger row `self-review BE` with the security checklist; affected tests and `bun run --cwd apps/api typecheck` green | T7, T8, T9 |
| T11 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s12d-followups-be-1028` merged (O7); next ARC | T10 |
| T12 | fe | FE | form | `apps/web/src/features/item/rm/rm-item-form.schema.ts`, `rm/components/rm-item-form-sheet.tsx`, `features/item/fg/builder/builder.schema.ts`, `fg/builder/components/fg-builder-step-detail.tsx`, `fg-builder-step-review.tsx`, `features/item/components/item-report-keys.ts`, `apps/web/src/test/item/rm/rm-item-form-sheet.test.tsx`, `rm-item-form.schema.test.ts`, `apps/web/src/test/item/fg/builder/` (new case file `fg-builder-special-test.test.tsx`) | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF02, FU01, DS-O01 | AC1–AC3 UI: the RM checkbox below Others; the FG checkbox only with Rencanakan Pembelian, hidden and cleared when it turns off; Review row; report key. `bun run --cwd apps/web test:ui src/test/item`; `bun run --cwd apps/web test:logic src/test/item`; `bun run --cwd apps/web typecheck`; visual: RM side panel and FG Builder Detail step | T6 |
| T13 | fe | FE | form | `apps/web/src/features/qc/incoming/incoming-decision-forms.ts`, `incoming-decision-form.schema.ts`, `components/special-test-card.tsx`, `apps/web/src/test/qc/incoming/incoming-special-test-required.test.tsx` (new), `use.incoming-decision-form.test.tsx` | `frontend-forms`, `frontend-testing` | FF02, FF05, DS-M02 | AC6: flagged lot with a plan → tick on, disabled, hint "Item ini wajib uji khusus", first card open, no "Keluarkan" on the last card; AC7, AC12: 422 `QC_SPECIAL_TEST_REQUIRED` → Alert above "Simpan" and a refetch of the detail; unflagged lot unchanged. `bun run --cwd apps/web test:ui src/test/qc/incoming`; `bun run --cwd apps/web test:logic src/test/qc`; `bun run --cwd apps/web typecheck`; visual: Cek Kualitas of a flagged lot | T6 |
| T14 | fe | FE | self-review | – | `frontend-security-review` | – | Ledger row `self-review FE`; every Elements row and matrix line of `ui.md` checked against the components | T12, T13 |
| T15 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/item-s12d-followups-fe-1028` merged; next ARC | T14 |
| T16 | docs | ARC | docs | `docs/modules/qc/special-test-required/` (status `implemented`), `docs/modules/qc/special-test/README.md` (the #1028 deferral lines 29–30, 114, 314 point to the new folder), `docs/modules/item/README.md` (flag row), `docs/prd/README.md` (row → `qa`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (item request field) | `module-documentation` | – | status edits; links resolve; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T11, T15 |
| T17 | docs | ARC | hand-off | – | none (hand-off) | – | Records SHA; QA continues with master T10 | T16 |

Notes:
- N1 (T4): Prisma cannot express the CHECK (D13). Append it by hand after the generated `ALTER TABLE` lines, as
  `20261129130000_item_purchase_data/migration.sql:42-43` does. The CHECK name is new; grep `apps/api/src/test/migration`
  for exact constraint-name lists first (plan-checks L148).
- N2 (T8): `bulk.upsert.ts:292` writes `plan_purchase = COALESCE(t.plan_purchase, i.plan_purchase)`. The flag column must
  use the same row's resolved `plan_purchase`: `CASE WHEN <type> = 'FG' AND COALESCE(t.plan_purchase, i.plan_purchase) = false
  THEN false ELSE COALESCE(t.special_test_required, i.special_test_required) END`, or the CHECK rejects the whole batch.
- N3 (T9): `planDecision` reads the item flag with the lot (`lot.item_id`), after the lot lock and the replay read
  (`incoming.decision.service.ts:251`). It throws before `planSpecialTests`, and only when `history.sample` is undefined,
  `result` is not `REJECT_LOT`, and the live plan is APPLICABLE (api.md → Refusal). Add `result` to the `choice` type.
- N4 (T7, T9): no held-lock test is new: the item update keeps its row lock (`item.service.ts:634`); the QC rule runs under
  the existing lot lock, whose tests stay (rule 11).
- N5 (T9, T13, cross-plan): plan d (#1026) moves the QC read gate to `qc:category:<category>:read`. Its keys exist at the
  contract SHA (master N3), before both be tracks fork. The actors of the two new test files hold both
  `purchase:po:<category>:read` and `qc:category:<category>:read`, so they pass before and after the plan d merge.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (`claude:sonnet`) | `feature/item-s12d-followups` | the T4 files | `apps/web/`, `apps/api/src/` |
| be | BE (`claude:sonnet`) | `feature/item-s12d-followups-be-1028` | the T7, T8, T9 files | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE (`claude:sonnet`) | `feature/item-s12d-followups-fe-1028` | the T12, T13 files | `apps/api/`, `packages/` |
| docs | ARC (orchestrator) | `feature/item-s12d-followups` | the T16 files | `apps/*/src/`, `packages/` |

## Execution Context

See the [master plan](2026-12-22-item-s12d-followups.md#execution-context). QA report: the joint report (master
T10–T13), cases AC1–AC13, BR1–BR10.

## Ledger

Rows go to the [master plan ledger](2026-12-22-item-s12d-followups.md#ledger), tagged `plan c`.
