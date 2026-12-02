# Plan: PO number format per PO category

Date: 2026-12-02 · Branch: `feature/po-number-format` (flow §2.0) · Tier: Full
Modules: [purchase/po-number-format](../modules/purchase/po-number-format/README.md)

## Change brief

A PO that becomes `ORDERED` gets a number in the format of its PO category: `POI` or `POL` with
the PO date as `YYYYMMDD` and a daily 3-digit sequence, or the fragrance prefix of the deployment
with `DDMMYYYY-NNN` and a yearly sequence (README BR1–BR8). The existing amend number change
gives and accepts the new formats: an automatic number on a date change, "Format baru" for an old
number, and a manual 3-digit sequence value (BR9–BR15). Stored numbers stay readable and are not
migrated (BR15, BR16). The change action gets an idempotency key and a replay (BR17), and the
"Ubah PO" sheet and the approve and submit dialogs adopt the uncertain outcome of a lost answer
(user Q22, Q24). Design: [ui.md](../modules/purchase/po-number-format/ui.md),
[api.md](../modules/purchase/po-number-format/api.md),
[data.md](../modules/purchase/po-number-format/data.md),
[flow.md](../modules/purchase/po-number-format/flow.md); DESIGN review r1–r6
(`docs/reviews/2026-12-01-po-number-format-design-r6.md`, `APPROVED` on `f86b5ff45`). Non-goals: a
migration of stored numbers, a `PRO` prefix, a letter suffix, the Purchase receipt number, a
permission refresh inside the session.

## Per position

Hand-off order: SA → ARC → BE / FE → BE (post-merge contract) → ARC (records) → QA. Solo mode:
one developer holds every position; the orchestrator session runs the self-review and hand-off rows.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed (2026-12-01); SA self-review copied to the ledger | ARC (Mikael) |
| ARC | Mikael | T4–T6, T25, T19–T20 | Start bundle approved; contract SHA with the `packages/shared` gate and both type checks; records: module docs, PRD row, Postman, `docs/DESIGN.md` Known Deviations | BE, FE; after T19: QA |
| BE | Mikael | T7–T10, T16–T18 | `be` tasks in the ledger, affected tests and API type check green, security evidence, merged; T16 after both merges | ARC for records |
| FE | Mikael | T11–T15 | `fe` tasks in the ledger, logic and UI tests and web type check green, security evidence, merged | BE (T16) |
| QA | Mikael | T21–T24 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in
`branch-finish` §2 (flow §1 principle 8). It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-number-format/README.md`, `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-01; DESIGN review `APPROVED` on `f86b5ff45` (done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every rejecting BR has a negative AC, every `ui.md` element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off in README `## Ready` (solo: next ARC, same holder) | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_po_number_format/migration.sql`, new `apps/api/src/test/migration/po-number-format.migration.test.ts`, `apps/api/src/test/migration/purchase-order-numbers.migration.test.ts`, `apps/api/src/test/setup.ts`, new `packages/shared/src/purchase/po/po-number-series.ts` and `po-number-series.test.ts`, `packages/shared/src/purchase/po/amend/amend.schema.ts`, `amend.schema.test.ts`, `packages/shared/src/purchase/po/po.schema.ts`, `po.schema.test.ts`, `po.discount.schema.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | D11, D13, D14, H06, A03, L148, L212, L247, L290 | One contract-lock commit (L111), two phases (`orchestrator` O4, N2). From `apps/api`: `env DATABASE_URL=<contract dev db> bunx prisma migrate deploy`; same with `migrate status`; the `_prisma_migrations.checksum` of the new migration equals `shasum -a 256` of its `migration.sql` (O4); `bunx prisma generate`; `env DATABASE_URL=<contract test db> bunx prisma migrate deploy`; `bun run test:migration` (the new migration test fails first: no table, no series columns, no guards; it covers AC36, the SQL side of AC54, AB4, AB11, the CHECKs, the backfill of a legacy pair, and the owner lock before each advisory lock). Then `bun test packages/shared/src/purchase/po` (AC54 parser cases, the `sequence` cases of AC29, and the strict mode objects of AC30 fail first); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`. Red after T4 until its owner task: see N1 | T5 |
| T25 | contract | ARC | migration rehearsal | none in the repo; evidence in the ledger | `backend-database` | D13, AC36, L023 | Target: a local copy of the development clone `erp_mandalika_20261027` (Docker container `erp-pos-demo-postgres-1`, `127.0.0.1:55440`); the source is only read. The orchestrator restores it with `pg_dump` into local `flamboyan_pnf_rehearsal`. The clone stops at `20261116043337_sso_provider` and has no registry table, so it first runs, from `apps/api` (`prisma.config.ts`), `env DATABASE_URL=<rehearsal db> bunx prisma migrate deploy` at the parent commit of T4. Then it records the `po_number` of every PO and every registry row, runs the same `migrate deploy` from `apps/api` at the contract SHA, and records: every `po_number` and registry `po_number` equal per row before and after (AC36), the series counts per key, the legacy pair `POL20260930005-A` and `-B` kept, and `env DATABASE_URL=<rehearsal db> bunx prisma migrate status` from `apps/api` clean. The rehearsal database is dropped after the ledger row | T4 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, every BR and AC maps to a Verification, one owner per path | T3 |
| T6 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA recorded in `Execution Context`; T25 rehearsal row in the ledger; next BE and FE | T4, T5, T25 |
| T7 | be | BE | service | new `apps/api/src/modules/application/purchase/internal/purchase-order-number.shared.ts`, `apps/api/src/modules/application/purchase/po/approval/approval.service.ts`, `apps/api/src/config/env.ts`, `apps/api/.env.example`, `apps/api/scripts/reset-purchase-v15.ts`, new `apps/api/src/test/purchase/po/po.number-format.test.ts`, `apps/api/src/test/config/env.test.ts`, `apps/api/src/test/purchase/po/po.decision.routes.test.ts`, `po.flag-off-publish.test.ts`, `po.approval.test.ts`, `po.publish-races.test.ts`, `po.date-rule.test.ts`, `po.service.test.ts` | `backend-database`, `backend-endpoint`, `backend-testing` | A02, A03, D09, D12, D13, D14, E02, S10, S11, T07, BR1–BR8, BR16 | `bun run --cwd apps/api test src/test/purchase/po/po.number-format.test.ts src/test/purchase/po/po.decision.routes.test.ts src/test/purchase/po/po.flag-off-publish.test.ts src/test/purchase/po/po.approval.test.ts src/test/purchase/po/po.publish-races.test.ts src/test/purchase/po/po.date-rule.test.ts src/test/purchase/po/po.service.test.ts src/test/config/env.test.ts src/test/forecast/rm/rm-forecast.work-order.service.test.ts src/test/forecast/rm/rm-forecast.routes.test.ts src/test/qc/incoming/incoming.receive.test.ts` (AC1–AC16, AC38, AC47, AC48, AC49, AC51, AC57, AC58, AC69 for both commands, AC70, AC71 order, AC74, AB1, AB2, and the guard conflict of N3 fail first; the `PO-YYYYMM` expectations move to the new formats); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; the approve and submit code audit of N8 in the ledger | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `amend.utils.ts`, `amend.controller.ts`, `apps/api/src/modules/application/purchase/po/approval/decision-request.shared.ts` (moved to new `apps/api/src/modules/application/purchase/internal/purchase-request-replay.shared.ts`), `apps/api/src/modules/application/purchase/po/approval/approval.service.ts` (import only), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`, `apps/api/src/modules/application/purchase/internal/purchase-document-number.shared.ts`, `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts` (detail `number_series`), tests `apps/api/src/test/purchase/po/amend/amend.number.test.ts`, `amend.number.routes.test.ts`, `amend.service.test.ts`, new `apps/api/src/test/purchase/po/amend/amend.replay.routes.test.ts`, new `apps/api/src/test/purchase/po/po.number-locks.test.ts`, `apps/api/src/test/purchase/po/po.detail-number.test.ts`, `apps/api/src/test/integration/purchase-order.routes.test.ts`, and the amend callers of N6 | `backend-endpoint`, `backend-database`, `backend-auth`, `backend-testing` | A02, S02, S05, S10, S11, D09, D12, D13, D14, H06, T07, T09, BR9–BR15, BR17 | `bun run --cwd apps/api test src/test/purchase/po/amend/ src/test/purchase/po/po.number-locks.test.ts src/test/purchase/po/po.detail-number.test.ts src/test/integration/purchase-order.routes.test.ts src/test/purchase/po/po.decision.routes.test.ts src/test/purchase/po/po.flag-off-publish.test.ts` plus the N6 files (AC17–AC35, AC37, AC39–AC45, AC50, AC53, AC56 route, AC64, AC67, AB3, AB4 route with exactly one owner of `030` after two parallel requests, AB5–AB10, AB12, AB13, the interim `po_number` refusal of N4, and the D09 check of N4 fail first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`; `bun run --cwd apps/api build`; the amend code audit of N8 in the ledger | T7 |
| T9 | be | BE | self-review | – | `backend-security-review` | – | Affected tests of T7–T8 and the API type check green; security evidence file `docs/reviews/2026-12-02-po-number-format-be-security.md`; ledger row `self-review BE` | T8 |
| T10 | be | BE | hand-off | – | none (hand-off) | – | Track branch `feature/po-number-format-be` settled; CODE track review loop `APPROVED`; merged into the plan branch | T9 |
| T11 | fe | FE | api-client | `apps/web/src/features/purchase/po/po.service.ts`, `apps/web/src/features/purchase/po/use.po.ts`, new `apps/web/src/features/purchase/po/use.po-command.ts`, new `apps/web/src/test/purchase/po/use.po-command.test.tsx`, `apps/web/src/test/purchase/po/use.po.test.tsx`, `use.po-decision-key.test.tsx`, `use.po-amend-number-taken.test.tsx`, `po.service.test.ts` | `frontend-api-client`, `frontend-testing` | FA02, FS10, FS12, FQ08, BR17 | The code lists of each hook come from `flow.md` → Lost answer, mapped to the planned service order in N9 before the build; the BE audit of N8 checks the built services after the merge. `bun run --cwd apps/web test:logic src/test/purchase/po/use.po-command.test.tsx src/test/purchase/po/use.po.test.tsx src/test/purchase/po/use.po-decision-key.test.tsx src/test/purchase/po/use.po-amend-number-taken.test.tsx src/test/purchase/po/po.service.test.ts` (FQ08 paths 1–4 for the amend, approve, and submit hooks, one slot per PO, the key reuse of a resend, a resend that gets a code of the list and ends the uncertain state, and a resend that gets `FORBIDDEN` and keeps it, fail first; see N5); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | T6 |
| T12 | fe | FE | form | `apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx`, `amend-form.ts`, `amend-drawer.tsx`, `amend-summary.tsx`, `apps/web/src/features/purchase/po/po-amend-payload.ts`, `apps/web/src/features/purchase/po/components/actions/use-amend-drawer-state.ts`, tests `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx`, `amend-summary.test.tsx`, `po-actions.test.tsx`, `apps/web/src/test/purchase/po/amend-form.test.ts`, `po-amend-payload.test.ts`, `po-amend-flags.test.ts`, `use-amend-drawer-state.test.ts` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF, FS10, FS12, FQ07, DS-O02, DS-M01, DS-M07, BR9–BR14, BR17 | `bun run --cwd apps/web test:logic src/test/purchase/po/amend-form.test.ts src/test/purchase/po/po-amend-payload.test.ts src/test/purchase/po/po-amend-flags.test.ts src/test/purchase/po/use-amend-drawer-state.test.ts` (AC40 preview, AC62 reset, the `po_number_change` and `idempotency_key` payload, the key on a flags-only amend, the error mapping by code fail first; `po-amend-flags.test.ts:12-30` gets the key input and payload); `bun run --cwd apps/web test:ui src/test/purchase/po/components/amend-po-number.test.tsx src/test/purchase/po/components/amend-summary.test.tsx src/test/purchase/po/components/po-actions.test.tsx` (AC23 sheet, AC27, AC46, AC56, AC63 section, AC66 fail first); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck` | T11 |
| T13 | fe | FE | ui | `apps/web/src/features/purchase/po/components/po-detail-header.tsx`, `po-detail-page.tsx`, `po-detail.tsx`, `po-detail-actions.tsx`, `apps/web/src/features/purchase/po/po-capability-guard.tsx`, `apps/web/src/features/purchase/po/components/actions/approve-dialog.tsx`, `submit-dialog.tsx`, tests `apps/web/src/test/purchase/po/components/po-detail.test.tsx`, `po-detail-cta.test.tsx`, `approve-dialog.test.tsx`, `submit-dialog.test.tsx`, `submit-dialog.policy.test.tsx`, `po-list.test.tsx`, new `po-detail-page.test.tsx`, `apps/web/src/test/purchase/po/po-list-tabs.test.ts` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FU, FS12, DS-B05, DS-O03, DS-M07, BR8, BR15, BR16, BR17 | `bun run --cwd apps/web test:ui src/test/purchase/po/components/po-detail.test.tsx src/test/purchase/po/components/po-detail-cta.test.tsx src/test/purchase/po/components/approve-dialog.test.tsx src/test/purchase/po/components/submit-dialog.test.tsx src/test/purchase/po/components/submit-dialog.policy.test.tsx src/test/purchase/po/components/po-detail-page.test.tsx src/test/purchase/po/components/po-list.test.tsx` (AC23 pencil and "Nomor lama", AC37 title of an old and a legacy number, AC52, AC55, AC59, AC60, AC61, AC63 pencil, AC65, AC68, AC72, AC73, and the focus on "Tanggal PO" after the pencil fail first; the AC71 column order of the four numbers is a regression test, because `po-list-table.tsx:159-171` already renders the endpoint order); `bun run --cwd apps/web test:logic src/test/purchase/po/po-list-tabs.test.ts` (AC71 URL mapping); `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web typecheck`; `bun run check:parity`; each `ui.md` Elements row and permission matrix line checked against the components (L230) | T12 |
| T14 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests of T11–T13 and the web type check green; security evidence file `docs/reviews/2026-12-02-po-number-format-fe-security.md`; ledger row `self-review FE` | T13 |
| T15 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `feature/po-number-format-fe` settled; CODE track review loop `APPROVED`; merged into the plan branch | T14 |
| T16 | be | BE | shared contract | `packages/shared/src/purchase/po/amend/amend.schema.ts`, `amend.schema.test.ts`, `packages/shared/src/purchase/po/po-date-rule.ts`, `po-date-rule.test.ts`, `apps/api/src/test/purchase/po/amend/amend.number.routes.test.ts` | `backend-endpoint`, `backend-testing` | H06, S11, L121, L246 | On the plan branch after T10 and T15 (L246, N6): `bun test packages/shared/src/purchase/po` (the root `po_number` and the missing `idempotency_key` cases fail first); `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test src/test/purchase/po/amend/` (AC29 root field 400, a missing key 400); `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun run --cwd apps/web test:logic src/test/purchase/po/` | T10, T15 |
| T17 | be | BE | self-review | – | `backend-security-review` | – | T16 diff added to the be security evidence file; ledger row `self-review BE (post-merge)` | T16 |
| T18 | be | BE | hand-off | – | none (hand-off) | – | T16 commit on the plan branch; next ARC for records | T17 |
| T19 | docs | ARC | docs | `docs/modules/purchase/po-number-format/`, `docs/modules/purchase/po-number-edit/README.md`, `docs/modules/purchase/po-number-six-digits/README.md`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/DESIGN.md` (Known Deviations row of DS-M07), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Links resolve; items `implemented`; replaced rules of the two older docs marked; PRD row `qa` with `Next: QA`; the DS-M07 deviation row no longer lists the PO amend sheet and the PO approve and submit dialogs; the amend Postman body has `po_number_change` and `idempotency_key`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T18 |
| T20 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA | T19 |
| T21 | qa | QA | black box | `docs/qa/2026-12-02-po-number-format.md` → Black box | `frontend-testing`, `backend-testing` | DS-A02, FU05 | One BB case per AC1–AC74 with negative and boundary cases; every row PASS. Visual evidence of the pencil, the "Ubah PO" section, and the uncertain notice at desktop and at 375 px width, with keyboard focus; a browser run only after the user says yes (`docs/conventions/testing-policy.md`) | T20 |
| T22 | qa | QA | white box | `docs/qa/2026-12-02-po-number-format.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR17 with `path:line` and its test; security evidence files PASS; the O7 baseline of N7 recorded; CODE branch review `APPROVED` | T20 |
| T23 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T21, T22 |
| T24 | qa | QA | hand-off | `docs/qa/2026-12-02-po-number-format.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop | T23 |

T4 is the contract lock: one task and one commit for the migration and the shared schemas (L111).
It is additive for `apps/api` (L212): the request keeps `po_number`, `po_number_change` and
`idempotency_key` are optional, and `number_series` is an optional response field. T16 removes
`po_number`, makes `idempotency_key` required, and removes the old manual number schema after both
tracks merge (L246).

Notes (only decisions a skill template cannot show):

- N1 (red after T4): `apps/api/src/test/purchase/po/po.approval.test.ts:270` deletes the registry
  row of a live PO in `finally`; the delete guard of T4 refuses it until T7 deletes that PO instead.
  `apps/api/src/test/setup.ts:66-67` deletes registry rows before the POs; T4 removes that line,
  because the cascade of `purchaseOrder.deleteMany()` (`:68`) removes them. Tests that expect
  `PO-YYYYMM-NNNNNN` from approve and submit stay green after T4: the generator changes in T7.
- N2 (migration, `orchestrator` O4): phase A, the contract worker edits `schema.prisma` only: model
  `PurchaseOrderNumberSequence` (`prefix` `VarChar(3)`, `period_key` `VarChar(8)`, `last_value`
  `Int`, `updated_at`; `@@id([prefix, period_key])`; `@@map("purchase_order_number_sequences")`),
  and on `PurchaseOrderNumber` the fields `series_key String? @db.VarChar(12)`, `series_value Int?`,
  `@@index([series_key, series_value])`. It stops with `Outcome: checkpoint`. The orchestrator
  writes the migration file with `bunx prisma migrate diff --from-config-datasource --to-schema
  prisma/schema.prisma --script` against the contract dev database (L085). Phase B, the worker
  appends the hand-written SQL in the order of `data.md` → Migration: the CHECKs, the two series
  functions, the column CHECK, the backfill `UPDATE`, `CREATE OR REPLACE` of
  `purchase_order_numbers_equivalent_check()` with `PERFORM 1 FROM "purchase_orders" WHERE id =
  NEW.po_id FOR KEY SHARE` as its first statement, then the series guard and the delete guard with
  their functions. The advisory lock namespace of the series guard is `7302003` (`7302001` and
  `7302002` are taken: `auth.access-revocation.test.ts:315`,
  `migrations/20261126111219_po_number_six_digits/migration.sql:53`). No `DROP` of any other object.
- N3 (T7): `approval.service.ts:71-76` builds the number with `formatPurchaseDocumentNumber("PO",
  ...)` and `lockPurchaseDocumentSequence(tx, "PO", periodKey)`. T7 replaces it with the allocation of
  `purchase-order-number.shared.ts` (`flow.md` → Allocation). The free-value search is one query:
  the lowest value of `generate_series(last_value + 1, 999)` with no registry row of that
  `series_key` and value. The two new 409 codes come from `PURCHASE_ORDER_ERROR_CODE` (T4). T7
  keeps the `PO` branch of `formatPurchaseDocumentNumber`: `takePurchaseDocumentNumber`
  (`purchase-order.shared.ts:778-785`) still calls it for the amend (`amend.service.ts:111`) until
  T8. A guard conflict of the automatic number maps to 409 `PURCHASE_ORDER_NUMBER_TAKEN` without a
  field: `approval.service.ts:87-89` uses `numberTakenError()`, which puts the field `po_number`
  (`purchase-order.shared.ts:788-790`). The fixture of `po.approval.test.ts:229-268` places the
  candidate before the approve, so the new search skips it. T7 replaces it with a held-lock test: a
  SQL transaction inserts a registry row for another PO (not the PO under approval) with another
  text of the same series value (for example `POL20261203001-A` while the candidate is
  `POL20261203001`), so the older equivalence guard does not match it, and stays open. The approve searches, picks `001`, and waits on the series guard; the test proves the wait
  (`pg_locks` shows the approve waiting on the advisory lock) before the SQL transaction commits.
  The SQL transaction commits; the approve gets 409 `PURCHASE_ORDER_NUMBER_TAKEN` without a field and
  writes nothing; a retry takes `002`.
- N4 (T8): `amend.service.ts:47-112` runs the number section before the line quantity locks
  (`:183`). T8 moves the number step after every other lock (`flow.md` step 7), looks up the
  replay right after the permission check, writes the activity log with
  `logActivityForTransaction`, and keeps `logActivity` in the controller as the fallback
  (`receipt.controller.ts:25` pattern). `decision-request.shared.ts` moves to
  `purchase/internal/purchase-request-replay.shared.ts` with an `amend` action; the import at
  `approval.service.ts:4` moves with it. T8 removes the PO helpers that lose their last caller
  (`flow.md` → Removed) and narrows `formatPurchaseDocumentNumber` to `RECEIPT`. From T8 to T16 the
  request schema still accepts the root `po_number` (L212, L246). In that window the amend service
  refuses any request that carries it, alone or with other fields, with 400 `VALIDATION_ERROR` on
  `po_number` and no write; a test proves that no partial save happens. D09: a test counts the
  queries of the detail with one line and with many lines (equal), checks with the query log that
  building `number_series` adds no query on `suppliers` beyond the existing detail read, and checks
  that the list rows carry no `number_series`. Held-lock tests AB3, AB10, AB12, AB13 follow `backend-testing` (held-lock race).
- N5 (T11–T13): the slot owner is `PurchaseOrderDetailPage` (`po-detail-page.tsx:7-27`), the
  pattern of `tracking-detail.tsx:100-104`, `:171`, `:227-231`. The capability guard reads without
  the throw only while an attempt exists (`po-capability-guard.tsx:135-139`). The approve and submit
  dialogs map 409 by code (`approve-dialog.tsx:64-67`, `submit-dialog.tsx:91-103`). FQ08 path 5 and
  path 6 are UI tests of T13 (AC68, AC73).
- N7 (O7 baseline, flow §1 principle 8): after T16 and the records commit (T19), and before the
  CODE branch review of T22, the orchestrator runs `backend-verify` and `frontend-verify` in full
  and `bun scripts/check-parity.ts --strict` on the integrated branch, matches the resend code
  lists (N8), and records the output in the ledger. `branch-finish` §2 reuses it when every later commit only adds the QA report, review
  records, or ledger rows.
- N8 (resend codes, P2-F2): T7 records, for approve and submit, and T8 records, for the amend, the
  codes that the built service raises after its replay lookup and that nothing before it raises
  (a ledger row with `path:line`). In N7, the orchestrator compares the built services and the T11
  hooks with the planned order of N9 (`flow.md` → Lost answer). A service that deviates from N9 gets
  the fix dispatch (its owner, BE); a hook that deviates gets it (FE). A hook list is never trimmed
  to match a service that deviates.
- N9 (planned order before the build, P3-F1): each code of the lists in `flow.md` → Lost answer,
  mapped to the planned service order. Before the replay lookup only the route and the PO lock
  raise: 400 `VALIDATION_ERROR` (route schema, also the interim root `po_number` of N4), 401, 429,
  403 `FORBIDDEN` (`requireAnyPerm` and the category key), 403 `ACT_AS_BLOCKED` (`forbidActAs` on
  approve and submit, `approval.route.ts:19-21`), 404 `NOT_FOUND` (`lockPurchaseOrder`). At the
  lookup: 409 `IDEMPOTENCY_CONFLICT` (`decision-request.shared.ts:61`). So these keep the uncertain
  state. After the lookup:

  | Command | Planned order after the replay lookup (source) | Codes |
  |---|---|---|
  | Amend | status and version (`flow.md` step 3), change block and date rules (step 5), quantities, rates, charges, terms (step 6), number step (step 7), PO update with the registry guards (step 8, the second source of `PURCHASE_ORDER_NUMBER_TAKEN`) | `STALE_PURCHASE_ORDER_VERSION`; `VALIDATION_ERROR` (generic, keeps the state uncertain); `AMEND_CURRENCY_PAID_TERM_EXISTS`, `AMEND_CURRENCY_REQUIRES_ALL_PRICES`, `AMEND_CURRENCY_REQUIRES_CHARGES`, `AMEND_PAYMENT_TERMS_REQUIRED`, `AMEND_RATE_PAID_TERM_EXISTS`, `AMEND_TOTAL_BELOW_PAID`, `PURCHASE_EXCHANGE_RATE_CHANGED`, `PURCHASE_EXCHANGE_RATE_UNAVAILABLE`, `PO_DISCOUNT_EXCEEDS_SUBTOTAL`; `PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`; and, found by CODE branch r1 WB1-1 after the build, `PO_CHARGE_CHOICE_CONFLICT`, `PAID_PAYMENT_TERM_LOCKED`, `PAID_PAYMENT_TERM_AMOUNT_LOCKED`, `PAYMENT_TERMS_TOTAL_MISMATCH`, `PAYMENT_TERMS_EXCEED_TOTAL`, `PAYMENT_TERM_HAS_DOCUMENTS` |
  | Approve | status, version, pending approval, creator and submitter rule, lines, publish checks, approval decision, totals, date rule, allocation and PO update (`approval.service.ts:282-297`, `:55-91`: totals at `:58`, date rule at `:70`) | `PURCHASE_ORDER_INVALID_STATUS`, `STALE_PURCHASE_ORDER_VERSION`, `FORBIDDEN` (creator and submitter: same code as before the lookup, so it keeps the state uncertain), `PO_INCOMPLETE`, `WORK_ORDER_ALLOCATION_OVERFLOW`, `PO_DISCOUNT_EXCEEDS_SUBTOTAL`, `PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` |
  | Submit | policy revision, status, version, `publish` key, lines, publish checks, date rule, totals, writes; with the PO approval off, the publish step: totals, the second date check, allocation and PO update (`approval.service.ts:133-226`, `:55-91`) | `STALE_PURCHASE_APPROVAL_POLICY_REVISION`, `PURCHASE_ORDER_INVALID_STATUS`, `STALE_PURCHASE_ORDER_VERSION`, `FORBIDDEN` (the `publish` key: keeps the state uncertain), `PO_INCOMPLETE`, `WORK_ORDER_ALLOCATION_OVERFLOW`, `PO_DISCOUNT_EXCEEDS_SUBTOTAL`, `PURCHASE_ORDER_NUMBER_TAKEN`, `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET` |

  No code of the "ends it" lists of `flow.md` is raised before the lookup in this order.
- N6 (L121): T16 makes `idempotency_key` required. T8 adds a key to every API amend call first:
  `apps/api/src/test/inventory/rm/supplier-currency.races.test.ts`,
  `apps/api/src/test/purchase/po/po-discount.fixture.ts`, `po.charge-choices.test.ts`,
  `po.detail-extras.test.ts`, `po.discount.routes.test.ts`, `po.flag-off-publish.test.ts`,
  `po.routes.test.ts`, `po.service.test.ts`, `apps/api/src/test/qc/incoming/incoming.coverage.test.ts`,
  `apps/api/src/test/integration/purchase-order.routes.test.ts`, and the `amend/` tests. T12 sends
  the key from the web (`po-amend-payload.ts`, `po.service.ts`, `use.po.ts`) and updates
  `po-actions.test.tsx` and `po.service.test.ts`. The shared schema users are
  `amend.route.ts`, `po.discount.routes.test.ts`, `po-amend-payload.ts`, `amend.schema.test.ts`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | `claude:opus` (Main executor) | `feature/po-number-format` (this worktree) | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `apps/api/src/test/migration/po-number-format.migration.test.ts`, `apps/api/src/test/migration/purchase-order-numbers.migration.test.ts`, `apps/api/src/test/setup.ts`, `packages/shared/src/purchase/po/` | `apps/web/`, `apps/api/src/modules/`, other tests |
| be | `claude:opus` (Main executor, solo) | `feature/po-number-format-be` | `apps/api/src/modules/application/purchase/`, `apps/api/src/config/env.ts`, `apps/api/.env.example`, `apps/api/scripts/reset-purchase-v15.ts`, `apps/api/src/test/purchase/`, `apps/api/src/test/config/env.test.ts`, `apps/api/src/test/integration/purchase-order.routes.test.ts`, `apps/api/src/test/inventory/rm/supplier-currency.races.test.ts`, `apps/api/src/test/qc/incoming/incoming.coverage.test.ts`, the run-only regression files of T7, its security evidence file | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | `codex:gpt-6.1-terra`, effort `xhigh` | `feature/po-number-format-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/`, its security evidence file; for CODE fe r1 FC-7 only: new `apps/web/src/features/auth/auth-scope.ts` and `apps/web/src/features/purchase/tracking/tracking-scope.ts` (delegation, exported names kept) | `apps/api/`, `packages/`, `apps/web/src/hooks/`, `apps/web/src/components/` |
| be (post-merge, T16) | `claude:opus` | `feature/po-number-format`, after T10 and T15 | `packages/shared/src/purchase/po/amend/`, `packages/shared/src/purchase/po/po-date-rule.ts`, `po-date-rule.test.ts`, `apps/api/src/test/purchase/po/amend/`; added after the merge: `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` (remove the N4 interim refusal, which reads the removed field) and an `apps/api/src/test/` file that the API type check names for the removed field or the required key | `apps/web/src/features/` |
| docs | orchestrator (`claude:claude-opus-5-5`) | `feature/po-number-format`, after T18 | `docs/modules/purchase/`, `docs/modules/README.md`, `docs/prd/README.md`, `docs/DESIGN.md` (the Known Deviations row only), Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | orchestrator session for the QA holder | `feature/po-number-format`, after the records commit | `docs/qa/2026-12-02-po-number-format.md`, its review records, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

No permission key, route, or `routeTree.gen.ts` change. `packages/shared/src/purchase/po/` belongs
to the contract track until the contract SHA, then to `be`; T16 is the only `be` write there, on
the plan branch after both merges (the `fe` track has settled). `approval.service.ts` is written by
T7 and T8 in one track, in order.

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-12-02 start bundle on the plan approved at `a4cae55fe` plus the N9 low fixes)
- Transport: `orca` (Orca 1.4.283; this session is an Orca terminal)
- Orchestrator: `claude:claude-opus-5-5` (this session; the roster of 2026-12-01 named `claude:claude-fable-5-2`, and the user switched the session model with `/model` after DESIGN r1; same family)
- Doc author: `claude:claude-opus-5-5` (this session; discovery and design r0 by `claude:claude-fable-5-2`)
- Doc reviewer: `codex:gpt-6.2-sol`, effort `high`
- Main executor (contract; solo: also `be`): `claude:opus` (user, 2026-12-01)
- Parallel executors: `be = claude:opus (Main executor, solo); fe = codex:gpt-6.1-terra, effort xhigh` (user, 2026-12-01)
- Code reviewer: `agy:gemini-4-neon-xhigh`; fallback code reviewer: none (user, 2026-12-01)
- Fallback code reviewer (user, 2026-12-02, after the agy quota stop): `fe` code → `claude:opus` in a new session; `be` code → `codex:gpt-6.2-sol` (high). Each differs from the family of the code it reviews
- Review cap: 5 per stage
- Finish: push + draft PR + CI check
- GitHub tracking: `no`
- Team mode: `solo`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-02-po-number-format.md` (README QA scope: black box AC1–AC74, white box BR1–BR17)
- Smoke tests (O3): `codex:gpt-6.1-terra` and `agy:gemini-4-neon-xhigh` have no passing row on `orca` in `orchestrator/references/transports.md`; probe both before T4
- Contract SHA: `e42831ab0`
- Fork SHA (track worktrees start here): `e42831ab0`
- Base commit: `950ab91f8` (HEAD before the first task)
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): test Redis = Docker container `pnf-test-redis` on `127.0.0.1:6380` (redis:7-alpine, `--save ''`, `--appendonly no`; the parallel API runner needs port 6380, `apps/api/src/test/test-environment.ts:17`; `mandalika-redis` on 56379 belongs to another app and is not used). Postgres `127.0.0.1:5432`. contract = `flamboyan_pnf_contract` / `flamboyan_pnf_contract_test`, worktree `feature/po-number-format` (this one). be = `flamboyan_pnf_be` / `flamboyan_pnf_be_test`, worktree `feature/po-number-format-be` (O5). `.env` REDIS_DB 15, `.env.test` REDIS_DB 14 per worktree; only one API test runner at a time (T4 before T7). fe = Vitest only. No API or Vite dev server

## Discovery

The discovery, the codebase findings, and the clarifications are in the module README
([README.md](../modules/purchase/po-number-format/README.md) → Codebase findings, Clarifications).
DESIGN reviews: `docs/reviews/2026-12-01-po-number-format-design-r1.md` to `-r6.md`.

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:claude-fable-5-2, claude:claude-opus-5-5 | `9c95a70c8` | discovery checklist (`feature-discovery` step 7) | pass | README `## Ready`: every BR has an AC, rejecting BRs have negative ACs, `ui.md` elements name their sources |
| review-DESIGN | r1 | codex:gpt-6.2-sol (high) | `966c4edf0` | Orca worker, `.agents/prompt-review.md` stage DESIGN | REVISE, 2 high, 13 medium | `docs/reviews/2026-12-01-po-number-format-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6.2-sol (high) | `9acbefce5` | delta round | REVISE, 2 high, 11 medium | `docs/reviews/2026-12-01-po-number-format-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6.2-sol (high) | `4d8f9fc39` | delta round | REVISE, 1 high, 7 medium | `docs/reviews/2026-12-01-po-number-format-design-r3.md` |
| review-DESIGN | r4 | codex:gpt-6.2-sol (high) | `c0aea5d81` | delta round | REVISE, 0 high, 8 medium | `docs/reviews/2026-12-01-po-number-format-design-r4.md` |
| review-DESIGN | r5 | codex:gpt-6.2-sol (high) | `7d102abe7` | delta round (cap) | REVISE, 0 high, 3 medium | `docs/reviews/2026-12-01-po-number-format-design-r5.md` |
| review-DESIGN | r6 | codex:gpt-6.2-sol (high) | `f86b5ff45` | fix-only round | APPROVED, 1 low (fixed with this plan) | `docs/reviews/2026-12-01-po-number-format-design-r6.md` |
| self-review ARC | T5 | claude:claude-opus-5-5 | `0fbd99e2e` → plan commit | `feature-plan` checklist; script check of every README AC, BR, and AB against the task Verification and Rules cells; column count of every task row | pass | 24 task rows; AC1–AC74, BR1–BR17, AB1–AB13 each map to a task; one owner per path; L111, L121, L148, L212, L230, L246, L247, L290, L319 applied |
| context (not the start bundle) | – | user | `0b50d03a8` | early answer during the PLAN review | "oke jalankan", then mode "1 = Full execution" | session 2026-12-02. Not an approval: the start bundle is asked after the PLAN review is `APPROVED`, on the reviewed commit, and recorded in the approval commit (flow §5, PLAN r2 P2-F4) |
| review-PLAN | r1 | codex:gpt-6.2-sol (high) | `0b50d03a8` | Orca worker, `.agents/prompt-review.md` stage PLAN | REVISE, 0 high, 9 medium, 2 low | `docs/reviews/2026-12-02-po-number-format-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6.2-sol (high) | `985fb2600` | delta round | REVISE, 0 high, 4 medium, 2 low | `docs/reviews/2026-12-02-po-number-format-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6.2-sol (high) | `c22f27400` | delta round | REVISE, 0 high, 2 medium, 2 low | `docs/reviews/2026-12-02-po-number-format-plan-r3.md` |
| smoke (O3) | – | codex:gpt-6.1-terra (xhigh), Orca worker | `c22f27400` (throwaway branch `probe/pnf-codex-smoke`, removed) | `transports.md` §4 worker probe; `docker ps` in place of `redis-cli` (no host Redis CLI) | pass | file create and delete, `bun --version` 1.4.5, `git status`, `pg_isready` 5432, two commits, `worker_done`; Orca message `msg_6613517fc6cf` |
| smoke (O3) | – | agy:gemini-4-neon-xhigh, Orca reviewer (`--agent antigravity`) | `c22f27400` (detached probe worktree, removed) | read-only reviewer probe | pass | verdict line in `worker_done`, `git status` empty after; Orca message `msg_1d66dd7fc040` |
| review-PLAN | r4 | codex:gpt-6.2-sol (high) | `a4cae55fe` | delta round | APPROVED, 2 low (fixed in N9 in the approval commit) | `docs/reviews/2026-12-02-po-number-format-plan-r4.md` |
| start bundle | – | user | `a4cae55fe` + N9 low fixes | AskUserQuestion, 2026-12-02 | approved; Execution mode 1 | "Setuju, mode 1": design and plan approved as one set; environment: `pnf-test-redis` on 6380 and the four track databases created |
| baseline | T4 | claude:claude-opus-5-5 (Orca worker, `--agent claude --model opus`) | `950ab91f8` | check:bun; shared gate; api gate; web typecheck; check:parity; test:migration | 0 (all) | shared 2125 pass; api gate green; test:migration 443 pass, 3 static skips of the base |
| launch | T4 phase A | claude:claude-opus-5-5 (Orca dispatch `ctx_31925ff8c1d1`) | `950ab91f8` → uncommitted | schema edit; `prisma validate`; `prisma format` on a /tmp copy (L182) | 0 | checkpoint: +19 lines `schema.prisma`; migration name `po_number_format` |
| migrate diff | T4 | orchestrator | `950ab91f8` | `prisma migrate diff --from-config-datasource` against `flamboyan_pnf_contract` (L085) | 0 | `20261202041237_po_number_format`; three unintended `DROP INDEX` lines removed by the worker in phase B (L014) |
| task | T4 | claude:claude-opus-5-5 (Orca dispatch `ctx_ce8bb43add1e`) | `950ab91f8` → `e42831ab0` | RED migration test; migrate deploy and status (contract dev); prisma generate; migrate deploy (contract test); test:migration; RED and GREEN shared tests; shared gate; check:parity; turbo typecheck api+web | 0 (RED runs 1, as planned) | contract lock; test:migration 486 pass; shared 2177 pass; N1 red at `po.approval.test.ts:270` left for T7. The worker also ran a rolled-back dry run of the SQL on the test database (no persistent change). For T19: Zod reports an unknown `mode` at `po_number_change.mode`, not `po_number_change` (`api.md` → Validation paths). no lesson |
| accept | T4 | orchestrator | `e42831ab0` | `shasum -a 256` of `migration.sql` vs `_prisma_migrations.checksum` on both contract databases (O4); rerun `bun test packages/shared/src/purchase/po`; transcript scan (L166) | 0 | checksums equal (`eec505cb…`); 328 pass; no forbidden command, gate exit codes kept before each grep |
| task | T25 | orchestrator | `e42831ab0` | `pg_dump` read-only of `erp_mandalika_20261027` (127.0.0.1:55440) → local `flamboyan_pnf_rehearsal`; `migrate deploy` with a /tmp config of the 155 pre-T4 migrations (to `20261130084623`); snapshot; `migrate deploy` of T4; `migrate status` | 0 | AC36: 148 `purchase_orders.po_number` and 147 registry rows equal per row; series rows POI 89 (50 keys), POL 40 (28), PRO 14 (9), no series 4 (`ALK120260506`, `PRO2026051801`, `PRO2026051802`, `PRO202606022001`); legacy shared values kept (`POI:20260519` 1, `POL:20260930` 5); sequence table empty; rehearsal database dropped, data files removed. The first prepare command was denied (user permission); the user then allowed it without `rm -rf` |
| hand-off | T6 | orchestrator | `e42831ab0` | contract SHA recorded | – | next BE (`claude:opus`) and FE (`codex:gpt-6.1-terra`, xhigh); fork SHA `e42831ab0` |
| task | T7 | claude:claude-opus-5-5 (Orca dispatch `ctx_78173e5e6e29`) | `e42831ab0` → `209f820c6` | baseline (10 Verification files); RED; T7 Verification; API typecheck; check:conventions; check:arch; N8 audit of approve and submit | 1 (baseline, N1 red as planned), 1 (RED), 0 | 412 pass; tsc 0; conventions 0 error; arch 74 pass; N8 audit pass against N9 |
| task | T11 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_0dfbe5130dd9`) | `e42831ab0` → `2f8b8a30b` | baseline web gate and PO UI; RED hook and service; five-file test:logic; web typecheck | 0, 1 (RED), 0 | baseline 4201 and 674 pass; 99 logic tests; code-list and identity mutations red then green |
| task | T12 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_42642b0cc0eb`) | `2f8b8a30b` → `d75c4e0b0` | four-file test:logic; three-file test:ui; po.service test:logic; web typecheck | 0 | 74 logic and 54 UI tests; RED and mutation evidence in the report |
| task | T13 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_6c8b01a633a9`) | `d75c4e0b0` → `ee055e05d` | seven-file test:ui; po-list-tabs test:logic; check:parity; web typecheck | 0 | 130 UI and 16 logic tests; L230 check of ui.md elements done, backend checks wait for the merge |
| security | T14 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_6c8b01a633a9`) | `ee055e05d` → `81908f6ea` | `frontend-security-review`; affected logic and UI | 0, 1 | evidence REVISE: verification blocked (7 UI failures in the affected selection, 11 in the full PO UI run of the orchestrator) |
| security | T14 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_3fc311e1c927`) | `81908f6ea` → `b517039c6` | web gate; full PO test:ui; verify-greps --include-ui; check:parity | 0 | 11 tests decided per ADR 0015 and ui.md, no component change; gate 4241 pass; PO UI 707 pass; `docs/reviews/2026-12-02-po-number-format-fe-security.md` Status: PASS |
| self-review FE | T14 | codex:gpt-6.1-terra (xhigh) | `b517039c6` | `frontend-security-review` checklist | 0 | PASS |
| task | T8 | claude:claude-opus-5-5 (Orca dispatch `ctx_83d55aa58d75`) | `209f820c6` → `dd78a5fbb` | RED; T8 Verification and N6 files (20 files); API typecheck; build; check:conventions; check:arch; wider serial run; N8 audit of amend | 1 (RED), 0 | 580 pass; build 0; arch 74 pass; 3109 pass in purchase, integration, qc, forecast/rm, inventory/rm, config; N8 audit pass against N9 |
| accept | T8 | orchestrator | `dd78a5fbb` | `check-commit-msg --range e42831ab0..dd78a5fbb`; transcript scan (L166); rerun of amend.replay.routes, po.number-locks, po.detail-number, amend.number.routes, amend.number | 0 | 2 subjects ok; no forbidden command, no piped gate; 80 pass 0 fail |
| launch | T9 | orchestrator | `dd78a5fbb` | Orca dispatch `ctx_ac88d56f07a3`, spec includes the T8 follow-up (one copy of the sequence lock) | – | running |
| review-CODE fe | r1 | agy:gemini-4-neon-xhigh, 4 slices | `b517039c6` | `e42831ab0..b517039c6`, slices A to D | REVISE | A: 3 high, 4 medium, 2 low; B: 1 high, 3 medium, 4 low; C: 7 medium, 3 low; D: 3 medium, 3 low; all accepted (FA-8, FB-7, FD-6 merged into FC-7); `docs/reviews/2026-12-02-po-number-format-code-fe-r1-{a,b,c,d}.md` |
| plan change | fe | orchestrator | – | ownership row `fe` | – | FC-7 adds `apps/web/src/features/auth/auth-scope.ts` and `apps/web/src/features/purchase/tracking/tracking-scope.ts` (delegation only); no other track writes `apps/web/` |
| security | T9 | claude:claude-opus-5-5 (Orca dispatch `ctx_ac88d56f07a3`) | `dd78a5fbb` → `8878c33ba` | `backend-security-review` of `950ab91f8..HEAD`; T7, T8 and N6 files (28 files); API typecheck; check:conventions; check:arch; `check:security -- --base 950ab91f8 --head HEAD` | 0 | `docs/reviews/2026-12-02-po-number-format-be-security.md`: 0 high, 0 medium, 2 low, 3 info, Status: PASS; SEC-03 (one sequence lock, `02ab048e7`) and SEC-04 (error-body test, `7f19d3013`) fixed; 789 pass |
| self-review BE | T9 | claude:claude-opus-5-5 | `8878c33ba` | `backend-security-review` checklist | 0 | every finding has a disposition |
| accept | T9 | orchestrator | `8878c33ba` | commit-msg (4 ok, 1 subject over 72 chars warned); transcript scan (L166); `check:security -- --base 950ab91f8 --head HEAD`; po.number-locks and amend.number.routes | 0 | security-quality PASS (48 files); 31 pass 0 fail; no forbidden command |
| launch | review-CODE be r1 | agy:gemini-4-neon-xhigh, 3 slices | `8878c33ba` | `950ab91f8..8878c33ba -- apps/api packages/shared`; detached worktree `po-number-format-review-be`; dispatches `ctx_b1e65c250e88` (A contract and data), `ctx_aac68935c932` (B allocation, approve, submit), `ctx_67a865698ed5` (C amend) | – | running; every changed file lies in one slice |
| fix | CODE fe r1 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_87cfc8f7f984`) | `b517039c6` → `482ea99e7` | 25 commits; web gate; PO and tracking test:ui; tracking test:logic; verify-greps --include-ui; check:parity | 0 (first gate and PO UI 1, fixed) | 30 findings fixed with RED or mutation proof; gate 4255 pass; PO UI 743; tracking UI 273, logic 323 |
| accept | CODE fe r1 | orchestrator | `482ea99e7` | commit-msg (25 ok); `git diff --name-only b517039c6..HEAD` against the ownership row | 0 | one defect from the spec: the folder-wide `rg` ban made the worker rewrite two base imports (`po-tracking-link.tsx`, `use.po-reject-followup.ts`); correction dispatch `ctx_d28beac61c19`; lesson L373 |
| fix | CODE fe r1 correction | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_d28beac61c19`) | `482ea99e7` → `8847c3f03` | `git diff e42831ab0` of the two files; web gate; PO and tracking test:ui; `rg tracking-scope` | 0 (rg 1, as expected) | both files equal to the base; gate 4255 pass; PO UI 743; tracking UI 273 |
| accept | CODE fe r1 | orchestrator | `8847c3f03` | commit-msg (2 ok); ownership diff; rerun PO test:ui; transcript scan (L166) | 0 | 743 pass; no forbidden command in 1116 worker commands |
| launch | review-CODE fe r2 | agy:gemini-4-neon-xhigh, 2 slices | `8847c3f03` | delta `b517039c6..8847c3f03`; dispatches `ctx_866ae13beea7` (findings FA, FD, FC-1, FC-7), `ctx_6dfe745c9b0b` (FB, FC-2 to FC-6, FC-8 to FC-10) | – | running; every delta file lies in one slice |
| review-CODE be | r1 (B, C) | agy:gemini-4-neon-xhigh | `8878c33ba` | slices B and C of `950ab91f8..8878c33ba` | REVISE | B: 1 medium (BB-1 own current number counted as held, BR10), 2 low; C: 1 medium (BC-1 same-day timestamp renumbers, BR9 to BR12), 3 low; all accepted; `docs/reviews/2026-12-02-po-number-format-code-be-r1-{b,c}.md`; slice A still running |
| incident | review-CODE fe r2 slice 2 | agy:gemini-4-neon-xhigh (dispatch `ctx_6dfe745c9b0b`) | `8847c3f03` | Orca escalation `msg_rest_20faa41725d33c57ffb7988c` | errored | "Individual quota reached", reset in about 1 h 42 min; no reply; the roster has no fallback code reviewer |
| incident | review-CODE fe r2 slice 1 | agy:gemini-4-neon-xhigh (dispatch `ctx_866ae13beea7`) | `8847c3f03` | Orca escalation `msg_rest_73b9930d4ec37ce92e1b2467` | errored | same quota stop; both fe r2 dispatches stopped with `worker-stop` |
| roster | fallback reviewer | user | – | AskUserQuestion, 2026-12-02 13:52 WIB | – | "Cadangan beda keluarga": fe code → `claude:opus` (new session), be code → `codex:gpt-6.2-sol` (high) |
| launch | T9 fix batch | orchestrator | `8878c33ba` | CODE be r1 fixes BA-1, BB-1 to BB-3, BC-1 to BC-4; Orca dispatch `ctx_5c6c7e48c7c1` | – | running; BA-2 goes to T19 |
| fix | CODE be r1 | claude:claude-opus-5-5 (Orca dispatch `ctx_5c6c7e48c7c1`) | `8878c33ba` → `8d13d19c2` | per-finding RED or mutation; 28-file test run; API typecheck; check:conventions; check:arch; `check:security -- --base 950ab91f8 --head HEAD` | 0 (RED runs 1) | 7 commits; 797 pass; security-quality PASS; approve and submit read no request date (BC-1 needs no change there) |
| accept | CODE be r1 | orchestrator | `8d13d19c2` | commit-msg (7 ok); ownership diff; transcript scan (L166); rerun amend.number, po.number-locks, env.test | 0 | 59 pass 0 fail; lessons L374 (BC-1) and L375 (BA-1); BB-1 no lesson: one missing filter, test added |
| launch | review-CODE be r2 | codex:gpt-6.2-sol (high), fallback | `8d13d19c2` | delta `8878c33ba..8d13d19c2` | – | see the next row |
| review-CODE fe | r2 | claude:claude-opus-5-5 (fallback, new sessions; dispatches `ctx_e5d914580232`, `ctx_8b39729b895b`) | `8847c3f03` | delta `b517039c6..8847c3f03`, 2 slices | REVISE | slice 1: 1 medium (R21-1 T16 name in a test), 4 low; slice 2: APPROVED, 3 low; all 30 round 1 findings fixed; R22-3 is a follow-up chore; `docs/reviews/2026-12-02-po-number-format-code-fe-r2-{1,2}.md` |
| review-CODE be | r2 | codex:gpt-6.2-sol (high), fallback (dispatch `ctx_d51ea2cb735f`) | `8d13d19c2` | delta `8878c33ba..8d13d19c2` | REVISE | 1 medium (R2B-1 two-digit year in `Date.UTC`), 2 low; R2B-1 and R2B-3 accepted, R2B-2 rejected with evidence; all round 1 findings fixed (BA-2 in T19); `docs/reviews/2026-12-02-po-number-format-code-be-r2.md` |
| decision | CODE be r2 R2B-1 | orchestrator | `2560d92e5` (R2B-3 committed) | worker question `msg_a1c6eda1c354`; answer `msg_ca61ac3a7127` (sent twice, same text) | – | `setUTCHours` alone gives a 500: the shared `zDate` check rejects years 0 to 99 when the change row is read back. Chosen: the amend refuses a request day that `zDate` cannot hold, 422 on the field; `packages/shared` unchanged (a change there widens every endpoint). Follow-up: the boundary accepts a timestamp whose UTC day it rejects |
| fix | CODE be r2 | claude:claude-opus-5-5 (Orca dispatch `ctx_6a429306aced`) | `8d13d19c2` → `c79393bfa` | R2B-1 RED (1999 date and POL19991231001) and B' proof; amend folder, number-locks, number-format, env tests; API typecheck; check:conventions; check:arch; check:security | 0 (RED runs 1) | 184 pass; security-quality PASS; R2B-2 unchanged (rejected) |
| accept | CODE be r2 | orchestrator | `c79393bfa` | commit-msg (2 ok); ownership diff; transcript scan (L166); rerun amend.number and po.number-locks | 0 | 46 pass 0 fail; L374 extended with R2B-1; follow-up: draft create and replace still store a year-99 UTC day from a timestamp (pre-existing, `packages/shared` boundary) |
| review-CODE be | r3 | codex:gpt-6.2-sol (high), fallback (dispatch `ctx_1c6cc2fc6e09`) | `c79393bfa` | delta `8d13d19c2..c79393bfa` | APPROVED | no finding; be loop closed at round 3 of 5; `docs/reviews/2026-12-02-po-number-format-code-be-r3.md` |
| hand-off | T10 | orchestrator | `c79393bfa` → `70aa5165f` | `git merge --no-ff --no-edit feature/po-number-format-be` into the plan branch | 0 | be track merged (36 files); no conflict; next: the fe track (round 2 fixes running), then T16 |
| fix | CODE fe r2 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_f2812cfd7f70`) | `8847c3f03` → `edfa6c247` | 8 commits; web gate; PO test:ui; verify-greps; check:parity; a virtual T16 web typecheck with an in-memory schema (no package edit) | 0 (virtual T16 first 1: three amend fixture keys, fixed) | R21-1 to R21-5, R22-1, R22-2 with RED or mutation proof; gate 4256 pass; PO UI 748 |
| accept | CODE fe r2 | orchestrator | `edfa6c247` | commit-msg (8 ok); ownership diff; transcript scan (L166); rerun PO test:ui and test:logic | 0 | 748 and 709 pass |
| launch | review-CODE fe r3 | claude:claude-opus-5-5 (fallback, new session; dispatch `ctx_72f4417d7300`) | `edfa6c247` | delta `8847c3f03..edfa6c247` (13 files) | – | running |
| review-CODE fe | r3 | claude:claude-opus-5-5 (fallback, dispatch `ctx_72f4417d7300`) | `edfa6c247` | delta `8847c3f03..edfa6c247` | REVISE | 1 medium (R3F-1 restored amend sheet stays open after the earlier mount commits), 1 low; both accepted; round 2 findings fixed; `docs/reviews/2026-12-02-po-number-format-code-fe-r3.md` |
| fix | CODE fe r3 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_faeb30500984`) | `edfa6c247` → `f5cfade32` | R3F-1 RED and GREEN; R3F-2 mutation; web gate; PO test:ui; verify-greps; check:parity | 0 (RED runs 1) | 3 commits; gate 4256 pass; PO UI 749 |
| accept | CODE fe r3 | orchestrator | `f5cfade32` | commit-msg (3 ok); ownership diff; transcript scan (L166); rerun PO test:ui | 0 | 749 pass |
| launch | review-CODE fe r4 | claude:claude-opus-5-5 (fallback, new session; dispatch `ctx_2c60e6f3f269`) | `f5cfade32` | delta `edfa6c247..f5cfade32` (5 files) | – | running |
| review-CODE fe | r4 | claude:claude-opus-5-5 (fallback, dispatch `ctx_2c60e6f3f269`) | `f5cfade32` | delta `edfa6c247..f5cfade32` | APPROVED | no finding; fe loop closed at round 4 of 5; `docs/reviews/2026-12-02-po-number-format-code-fe-r4.md` |
| hand-off | T15 | orchestrator | `f5cfade32` → `492ec4c99` | `git merge --no-ff --no-edit feature/po-number-format-fe` | 0 | fe track merged; no conflict |
| check | merge | orchestrator | `492ec4c99` | `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`; `bun scripts/check-parity.ts --strict` | 0 | 3 tasks green; module-parity 0 error, 0 warn |
| plan change | T16 | orchestrator | `492ec4c99` | `git grep` of the removed names | – | `amend.service.ts:120-121` reads `body.po_number`; the T16 ownership row adds that file and API tests that the type check names (L216, L121) |
| task | T16 | claude:claude-opus-5-5 (Orca dispatch `ctx_6a00ed8fb5dd`) | `ba6d0428b` → `48ce518c8` | RED shared and route; shared PO tests; shared gate; amend tests; turbo typecheck api and web; web test:logic PO; check:conventions; check:arch; wider PO and N6 run | 1 (RED), 2 (typecheck: two test helper types), 0 | shared 317 pass; gate 2166; amend 136; web logic 709; wider 1119 pass; no web change needed |
| security | T17 | claude:claude-opus-5-5 (Orca dispatch `ctx_6a00ed8fb5dd`) | `48ce518c8` → `c5542fc18` | `backend-security-review` of the T16 diff; `check:security -- --base 950ab91f8 --head HEAD` | 0 | Post-merge (T16) section: 0 high, 0 medium, 0 low, 3 info; Status: PASS; 110 files, 2 scopes |
| self-review BE (post-merge) | T16, T17 | claude:claude-opus-5-5 | `c5542fc18` | diff against the ownership row; `git grep` of the removed names | 0 | only owned files; removed names have no code user |
| fix | T16 follow-up | claude:claude-opus-5-5 (Orca dispatch `ctx_c49dd982d74f`) | `c5542fc18` → `841a6d99c` | API typecheck; amend tests; check:conventions; check:arch | 0 | `amendRequestKey` never null (dead branch after T16); 136 pass |
| accept | T16, T17 | orchestrator | `841a6d99c` | commit-msg (3 ok); ownership diff; transcript scan (L166) | 0 | accepted; lesson candidates (zod 4 refine after `unrecognized_keys`, typed test helpers for L121) go to the close-out |
| hand-off | T18 | orchestrator | `841a6d99c` | – | – | T16 and T17 on the plan branch; next ARC records (T19) |
| task | T19 | orchestrator (ARC, `module-documentation`) | `841a6d99c` → this commit | `bun run --cwd apps/api postman:validate`; Zod probe of the `mode` issue paths | 0 | po-number-format docs `implemented` (52 markers); api.md BA-2 paths, the UTC-day note, two new error rows; replaced rules marked in `po-number-edit` and `po-number-six-digits` (and the removed `po_number` field of `po-number-edit/api.md`, PM-03); purchase and modules indexes; PRD row `qa`, Next `QA`; DS-M07 deviation row; Postman: `idempotency_key` in 3 amend bodies, `po_number_change` example |
| hand-off | T20 | orchestrator | this commit | – | – | records committed; next: O7 baseline (N7), whole-branch CODE review, QA (T21–T24) |
| baseline O7 | N7 | orchestrator | `c845057c3` | `backend-verify --skip security` (bun, prisma, migrate dev and test, conventions, arch, typecheck, shared, test); full API test rerun; `--only parity,web`; `check:security -- --base $(git merge-base origin/main HEAD)` (origin/main `35c7f9024`, merge base `e4948a95d`); `test:migration`; web gate; web test:ui; route tree; verify-greps | 1, then 0 | first API run 8737 pass, 1 fail: AC5 needs a Redis on 6379 and the host had none (lesson L367); throwaway `pnf-shared-redis` on 6379, full rerun 8738 pass 0 fail, 0 keys on 6379. Migrations up to date (158); conventions 0/0; arch 74; shared 2166; enum and module parity 0 error; security-quality PASS (135 files, 2 scopes); test:migration 486 pass, 3 skip; web gate 0 error 2 warn in untouched files, logic 4256, arch 10; test:ui 3251; route tree unchanged; greps no hit (2101 added lines). Build and audit skipped: no route, config, or dependency change |
| match N8 | N7 | orchestrator | `c845057c3` | T7 and T8 audit rows against `PO_COMMAND_POST_REPLAY_CODES` (`use.po-command.ts:23-29`) | pass | amend 13 codes, approve 8, submit 9: each list equals the exclusive codes after the replay lookup; generic `VALIDATION_ERROR`, `CONFLICT` (BB-2), `FORBIDDEN`, and `NOT_FOUND` keep the state uncertain (ADR 0015 §7) |
| launch | review-CODE branch r1 (O7) | agy:gemini-4-neon-xhigh (quota reset; dispatch `ctx_79193fd369ba`) | `31c4b25b9` | `git diff 950ab91f8..31c4b25b9`; focus list of the "verify after merge" items; parity output attached | – | running in the detached worktree `po-number-format-review` |
| decision | T21 black box | user | – | AskUserQuestion, 2026-12-02 15:35 WIB | – | "Browser lokal + HTTP": local API and web on the track database, screenshots, HTTP cases; the user signs the black box |
| qa env | T21 | QA (orchestrator) | `31c4b25b9` | `SEED_TARGET_DB=flamboyan_pnf_contract bun run --cwd apps/api seed`; API `:3000` with `PURCHASE_FRAGRANCE_PO_PREFIX=FOM`; web `:3001` | 0 | the track `.env` got a local throwaway `OIDC_SIGNING_KEYS` (gitignored, never printed); `apps/web/.env` copied from the example |
| qa black box | T21 | QA (orchestrator) | `31c4b25b9` | `.design-board/qa/po-number-format/scenarios.ts` (HTTP) and `cdp.ts` (cached Chromium 1255 over the DevTools Protocol, no download) | 0 | 19/19 HTTP cases PASS (`evidence.json`); 10 screenshots at 1440 px and 375 px with keyboard focus; AC46 lost answer: the response was dropped after the server saved, "Kirim Ulang" replayed it, one AMENDED row |
| review-CODE branch | r1 | agy:gemini-4-neon-xhigh (dispatch `ctx_79193fd369ba`) | `31c4b25b9` | whole branch `950ab91f8..31c4b25b9`, focus items 1-8 | REVISE | 2 medium (WB1-1 six amend resend codes missing, WB1-2 `expected_delivery_date` 422 unmapped), 2 low; all accepted; `docs/reviews/2026-12-02-po-number-format-code-branch-r1.md` |
| correction | match N8 | orchestrator | `31c4b25b9` | WB1-1 | – | The row "match N8" above is wrong for amend: 19 codes end the uncertain state, not 13. The T8 audit's "Note for N7" named the six missing codes. `flow.md` (Lost answer) and N9 now list them; the fe fix follows. Lesson L376 |
| fix (records) | CODE branch r1 | orchestrator | `31c4b25b9` → this commit | WB1-1 docs part, WB1-4; `postman:validate` | 0 | `flow.md` and N9 list the six codes; `api.md` citations (`amend.schema.ts:68`, `purchase-order.mapper.shared.ts:428-431`, `purchase-request-replay.shared.ts:79-88`); Postman "Amend PO" names the required key |
| fix | CODE branch r1 | codex:gpt-6.1-terra (xhigh) (Orca dispatch `ctx_53a11285c3e0`) | `d2e734f7c` → `a670a4fee` (fe branch fast-forwarded to the plan head first) | RED then GREEN per finding; web gate; PO test:ui; verify-greps; check-parity --strict | 0 (RED runs 1) | WB1-1 amend list 19 codes and a resend-unlock test; WB1-2 `expected_delivery_date` on its field; WB1-3 fallback path; gate 4258 pass; PO UI 751 |
| accept | CODE branch r1 | orchestrator | `a670a4fee` | commit-msg (4 ok); ownership diff; transcript scan of the fe session (cwd `po-number-format-fe`, all rounds: clean); rerun PO test:ui and test:logic | 0 | 751 and 711 pass; merged with `git merge --no-ff` |
| review-CODE branch | r2 | agy:gemini-4-neon-xhigh (dispatch `ctx_f9cfe37b5164`) | `f13eec97b` | delta `31c4b25b9..f13eec97b` | APPROVED | no finding; WB1-1 to WB1-4 fixed; the amend list (19 codes) equals `flow.md` and the service order; `docs/reviews/2026-12-02-po-number-format-code-branch-r2.md` |
| qa report | T21, T22 | QA (orchestrator) | `f13eec97b` | report built from the README AC and BR rows, the test titles this branch added (other modules' tags filtered), `evidence.json`, and the screenshots | – | `docs/qa/2026-12-02-po-number-format.md`: 88 BB rows PASS, 17 WB rows PASS, security PASS on both tracks, CODE branch review APPROVED; Result PENDING until the user signs the black box |
| self-review QA | T23 | QA (orchestrator) | this commit | `docs/qa/README.md` checklist | – | every BB and WB row has evidence; no high or medium finding open; no password, token, or cookie in the evidence; the black box sign-off waits for the user (solo) |
| merge main | branch-finish §1 | orchestrator | `e5f008d0f` + `origin/main` `35c7f9024` (123 commits) | `git merge --no-ff origin/main` | 0 after resolution | conflicts: `po-list-tabs.test.ts` (kept the number-sort test of T13 and main's seven-tab title) and `docs/lessons/README.md`; lessons renumbered after main's L360-L370 (L118): L360→L371, L361→L372, L362→L373, L363→L374, L364→L375, L366→L376; L365 is a twin of main's L367 and is kept as retired L377; citations updated; `lessons.ts merge-check` and `check` ok; no migration or ADR collision (L138, L280); PRD row `implemented`, Next `-` (solo, §3) |
