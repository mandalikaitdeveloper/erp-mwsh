# Plan: PO cancel allocation unit

Date: 2026-12-24 · Branch: `bugfix/po-cancel-allocation-unit` (flow §2.0, from `staging` `72f15a9da9`) · Tier: Standard (coordinator launch; see N1)
Modules: [purchase/po-cancel-allocation-unit](../modules/purchase/po-cancel-allocation-unit/README.md)

## Change brief

- What changes: the PO cancel stores the allocation `cancelled_qty` in the item unit (BR1–BR4). Each allocation keeps a
  running line-unit total `cancelled_line_qty`. A close derives its split on the server with the storage rule RA1 + RB1
  (BR7). The PO detail gives `active_line_qty` (BR5). The cancel checks the version before the status (BR11). The amend cut
  respects the exact cancel (BR10). A data-preserving migration repairs the old rows (BR12). The web cancel dialog fills
  its buckets in the line unit, sends the empty split for a close, and adopts DS-M07.
- Why: a cancel of 1 ROLL on a line of 100 PCS per ROLL stores 1, not 100 PCS, so the WO reservation is wrong
  ([README](../modules/purchase/po-cancel-allocation-unit/README.md#problem-and-impact)).
- Design inputs (module docs delta, `feature-design`): [README](../modules/purchase/po-cancel-allocation-unit/README.md)
  (BR1–BR12, AC1–AC25, AB1–AB7, Codebase findings), [ui.md](../modules/purchase/po-cancel-allocation-unit/ui.md),
  [data.md](../modules/purchase/po-cancel-allocation-unit/data.md), [flow.md](../modules/purchase/po-cancel-allocation-unit/flow.md),
  [api.md](../modules/purchase/po-cancel-allocation-unit/api.md).
- Source: the D9 part of `feature/recommendation-approval-v3` at `7c685d9a01` (BR29, tasks T6, T7, T8, T15, T43, T44,
  T45, T46, T64, T79, T80, T81, T92) and PLAN review r25 at `c45411937c` (the TRANSFERRED findings, N10). The user split D9
  to this branch on 2026-12-24. Every Recommendation reference is removed: this plan runs on `staging` today.
- Merge order (user 2026-12-24): this branch merges into `staging` before `feature/recommendation-approval-v3`. That
  branch then rebases on it and drops its D9 tasks.
- Non-goals: an `idempotency_key` on the cancel (A30), a new endpoint or permission, any Recommendation rule
  (sign-off ids, units, new-flow allocations, `work_order_priority`), a change of a stored manual part (Q-R23b), the QC
  `lockPurchaseOrder` helper (flow.md → Lock order).
- Contract: the lock holds the Prisma schema, migration 1, and the optional response field `allocations[].active_line_qty`.
  Migration 2 (data repair) is its own task (N2).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (merge, records) → QA. Team mode (`docs/team.md` `Mode: team`). In this run one
holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop recorded; SA hand-off note with the self-review (ARC copies it as the `self-review SA` row) | ARC (Mikael) |
| ARC | Mikael | T4–T8, T18, T21–T23 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green; merge SHA; rehearsal counts; records commit | BE (Mikael), FE (Mikael); after T23: QA (Mikael) |
| BE | Mikael | T9–T14, T19 | `be` tasks in the ledger table `be`, affected tests and API typecheck green, security evidence PASS, track branch READY | ARC (Mikael) |
| FE | Mikael | T15–T17, T20 | `fe` tasks in the ledger table `fe`, affected tests and web typecheck green, security evidence PASS, track branch READY | ARC (Mikael) |
| QA | Mikael | T24–T27 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2. It is not a task.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-cancel-allocation-unit/README.md` (BR, AC, abuse cases), `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (README → Ready, done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every AC has a negative or boundary case, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README → Ready: the module docs commit, the self-review, next ARC (Mikael). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: `feature-plan/references/plan-checks.md`, every endpoint change has a consumer, every BR has a task and a test | T3 |
| T5 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (`POWorkOrderAllocation` `:2371-2388` gains `cancelled_line_qty`; new model `POAllocationCancelRepair`), `apps/api/prisma/migrations/<ts1>_po_allocation_cancel_line_qty/migration.sql` (migration 1), `packages/shared/src/purchase/po/po.schema.ts` (the `allocations[]` object `:412-421` only), `packages/shared/src/purchase/po/po.schema.test.ts` | `backend-database`, `backend-module` | D11, D13, H07, R28, R30, BR2, BR5, BR12 | One contract-lock commit (L111). Two phases (`orchestrator` O4): the worker edits `schema.prisma`; the orchestrator runs `migrate dev --create-only`; the worker adds the hand-written SQL of N2 (backfill, CHECK, the repair table without FK) and the SQL is reviewed (no unintended `DROP`; the current CHECK read from `pg_constraint` first, L211, L548). `<ts1>` sorts after `20261223100000_qc_internal_delivery_note_repair` (`ls apps/api/prisma/migrations`). From `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy`; `bun run --cwd apps/api test:migration`. Then `bun test packages/shared/src/purchase/po/po.schema.test.ts` (fails first: a detail with `active_line_qty` keeps the value after the parse, also 0; a detail without it still parses; a negative value is refused); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (flow §6.2 step 4, L247). The field is optional, so an old producer still parses. This task writes nothing under `apps/api/src` (L338) | T4 |
| T6 | contract | ARC | migration | `apps/api/prisma/migrations/<ts2>_po_allocation_cancel_repair/migration.sql` (migration 2) | `backend-database` | BR12, D11, H07, R29 | Data-preserving, one transaction, `FOR UPDATE`, raises when a repaired value exceeds `allocated_qty`, `RAISE NOTICE` with the count (N2, data.md → Migration notes step 2). `<ts2>` sorts after `<ts1>` and after `20261214140000_po_qc_item_key`. Apply to a fresh test database and to a track database with seeded allocations: `env DATABASE_URL=<track test db> bunx prisma migrate deploy`; `bun run --cwd apps/api test:migration`. The tests of migration 2 are T11 (ARC cannot write `apps/api/src/test/`) | T5 |
| T7 | contract | ARC | test setup | `apps/api/src/test/setup.ts` (`resetDatabase()`: delete `po_allocation_cancel_repairs` next to the allocations, `:88`), `apps/api/src/rpc.ts` (checked, changed only if the route types need it) | `backend-testing`, `backend-database` | D11, T02 | `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test src/test/purchase/po/po.service.test.ts` green (no fixture breaks on the new table). Owner of `setup.ts` is ARC (`docs/team.md:368`, flow §6.3) | T6 |
| T8 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA (= Fork SHA), next BE (Mikael) and FE (Mikael). ARC stops until T14 and T17 | T5, T6, T7 |
| T9 | be | BE | service seam | `apps/api/src/modules/application/purchase/po/po.service.ts` (`resolveDetail` `:110-258`: the allocation include `:128-139` and the `allocations` mapping `:248-258` only; the module constant `ALLOCATION_STABLE_ORDER`), `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts` (`mapPurchaseOrderDetail` `:212-303`: the allocation pass-through and its type `:27`), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (the exported pure function `deriveActiveLineQty`), `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` (the allocation select `:320-322` and the input of `:350-355` only), `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts` (the allocation input type of `planAmendLineQuantity` only), `apps/api/src/test/purchase/po/po.active-line-qty.test.ts` (new) | `backend-endpoint`, `backend-testing` | BR5, BR8, A31, A02 | (1) `active_line_qty` = `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)` with the exact helpers of `@erp/shared/lib/unit-ratio` (`quantityInItemUnit`, `compareRatio`, `parseRatio`), factor 1 without a ratio, in `deriveActiveLineQty` (a subject of T12). (2) `ALLOCATION_STABLE_ORDER` = `created_at` asc, then `id` asc; the include of `resolveDetail` uses it (no `orderBy` today); T10 uses it in the cancel. (3) The amend input gains `cancelled_line_qty`; no behavior change (T10 uses it). `bun run --cwd apps/api test src/test/purchase/po/po.active-line-qty.test.ts` (fails first: the three cases of AC7 (1)–(3) as read values, AC7 (4), a ratio 1/1 line, a fully cancelled allocation (0), and the stable order: three allocations of one line, two with one `created_at`, listed by `created_at`, then `id`, whatever the insert order (AC16); the read never sees an item line without a ratio (`po.service.ts:186-188`, CHECK `20261214140000_po_qc_item_key/migration.sql:85`), so the factor 1 is a unit test of `deriveActiveLineQty` alone (AC5)); `bun run --cwd apps/api test src/test/purchase/po/amend/` (no behavior change); `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts` (`cancelPurchaseOrder` `:1574-1787`), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (`assertCancellationDistribution` `:240-253`, `lockPurchaseOrder` `:777-790`, the new exported pure functions `applyPartialAllocationCancel` and `planCloseAllocationSplit`), `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts` (`planAmendLineQuantity` `:148-186`), the readers of the allocation `cancelled_qty` that the audit finds wrong (README → Codebase findings; read first, changed only on a finding), `apps/api/src/test/purchase/po/po.cancel-allocation-unit.test.ts` (new), `apps/api/src/test/purchase/po/po.cancel-locks.test.ts` (new), `apps/api/src/test/purchase/po/amend/amend.utils-cancel-unit.test.ts` (new), `apps/api/src/test/purchase/po/amend/amend.cancel-unit.test.ts` (new), the tests of N4 | `backend-endpoint`, `backend-database`, `backend-testing` | BR1–BR4, BR6–BR11, R28, G4, H06, D12, D14, T07 | Cancel: add the line-unit `cancel_qty` to `cancelled_line_qty`, convert exactly, refuse above `allocated_qty` (BR3), store `half_up2` or `allocated_qty` when equal (BR4), in `applyPartialAllocationCancel` (a subject of T12). Close: `planCloseAllocationSplit` implements flow.md → Close storage rule (RA1 + RB1, BR7) with the allocations read in `ALLOCATION_STABLE_ORDER` (`:1600-1602`, BR8); an empty split is valid only for a close (BR9). Manual bound with floor 0 (BR6, Q-R23b). Check order: permission, version, status (BR11, `:1585-1593`). Lock order (P2-R9-F1, flow.md → Lock order): record the order of `lockPurchaseOrder`; when it is not supplier first, take the supplier row in its own statement first, then the PO row, with the same return value. Amend (BR10, RB2): the manual part `manual − (cancelled − Σ cancelled_line_qty)`; the capacity `max(0, allocated − max(cancelled, ceil_p(exact)))`; a `ValidationError` on `items[i].ordered_qty` instead of the generic `Error` of `amend.utils.ts:184`. Reader audit of `cancelled_qty`, `active_qty`, and `cancelled_line_qty` by CodeGraph at the task start (L572, L174): the ledger row lists each reader and shows that none derives `cancelled_qty` of a closed allocation from `cancelled_line_qty`. `bun run --cwd apps/api test src/test/purchase/po/ src/test/purchase/tracking/ src/test/forecast/rm/ src/test/qc/incoming/incoming.coverage.test.ts` (fails first: AC1–AC4, AC10–AC20, AC22 with the stored pair read from the database; 401 and 403 (AB4); the races R1, R2 of N3; AC21 in the helper test; each mutation row M10-x of N18); `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | migration test | `apps/api/src/test/migration/po-allocation-cancel-repair.migration.test.ts` (new) | `backend-database`, `backend-testing` | BR12, D11, D13, H07 | The test applies the migrations before migration 1, inserts the fixture rows (legal under the old CHECK `cancelled_qty <= allocated_qty`, `20260811160000_purchase_po_open_plan1/migration.sql:270-272`), applies migration 1, sets the `cancelled_line_qty` of the fractional case to 3.01 by a direct update, then applies migration 2. It asserts AC24 (the ratio conversion, the line without a ratio, the ratio 1/1 line, one audit row per changed allocation, the count, `cancelled_line_qty` kept) and AC25 (the raise with the allocation id and the rollback: no stored value and no audit row changes; the fractional case 3.01 ROLL at 1/3 raises). The delete clause of AC24: a direct `DELETE` of the repaired allocation row works and the audit row stays (no FK). The order: `<ts1>` < `<ts2>` by folder name, and both after `20261214140000_po_qc_item_key` and `20261223100000_qc_internal_delivery_note_repair`. The test reads the migration 2 SQL from `PO_CANCEL_REPAIR_MIGRATION_SQL` when set, else from the folder, for the mutations M11-x (N18 way (a)). `bun run --cwd apps/api test:migration` (fails first under each mutation); `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | golden fixture | `apps/api/src/test/golden/po-cancel-allocation-unit.json` (new), `apps/api/src/test/golden/po-cancel-allocation-unit.golden.test.ts` (new), `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (the exact name list `:261-276` only) | `backend-testing` | BR3–BR7, BR10, T13 | Golden set by rule T13 and ADR 0019. `calculation`: the allocation cancel in the item unit; `rules_doc`: the module README; `inventory`: the literal tests of T9 and T10. Subjects: `applyPartialAllocationCancel`, `planCloseAllocationSplit`, `deriveActiveLineQty`, the manual bound, and `planAmendLineQuantity`. Expected values come from the README by hand, never from the code: G1 (AC1), G2 (AC3), G3 (AC7 1), G4 (AC7 2), G5 (AC4, AC7 3), G6 (AC5), G7 (AC6), G8 (AC7 4), G9 (AC10), G10 (AC20), G11 (AC12), G12 (AC11), G13 (AC14), G14 (AC15); AC13 (P1-R25-F1) is G15. Each case carries `approved_by`, `approved_on`, and `change_reason` from the start bundle (Execution Context → Golden fixture approval); the PR carries the label `golden-fixture-approved`. The name list gains the two file names in sorted order and stays an exact `toEqual`. Mutations M12-x (N18). `bun run --cwd apps/api test src/test/golden/po-cancel-allocation-unit.golden.test.ts src/test/arch/golden-fixtures.arch.test.ts`; `bun run --cwd apps/api typecheck` | T10 |
| T13 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; the evidence file `docs/reviews/2026-12-24-po-cancel-allocation-unit-be-security.md` PASS (BSEC checks on Fork SHA..HEAD); after the T12 commit, `bun run check:golden --head <T12 commit>` from the repo root green, and the ledger table `be` records that SHA, the base, and the exit; ledger row `self-review BE`. No full gate here | T11, T12 |
| T14 | be | BE | hand-off | – | none (hand-off) | – | Track branch `bugfix/po-cancel-allocation-unit-be` READY, not merged. The CODE review of the track (Codex, effort high, parallel slices) runs to `APPROVED`; each round is one row of the ledger table `be` and one record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-be-r<n>.md`. Next ARC (T18). BE stops | T13 |
| T15 | fe | FE | form | `apps/web/src/features/purchase/po/po.service.ts` (`cancelPurchaseOrder` `:231-236`: `throwOnUnknownOutcome: true`), `apps/web/src/lib/api.ts` (read), `apps/web/src/features/purchase/po/use.po.ts` (the cancel hook `:597-610`), `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx` (may split into a sibling file under 400 lines), `apps/web/src/components/ui/mutation-outcome-notice.tsx` (read: reuse), reader audit of `cancelled_qty` and `active_qty`: `components/po-item-view-table.tsx`, `po-detail.tsx`, `po-lines-table.tsx`, `actions/amend-form.ts`; tests `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/use.po-cancel.test.tsx` (new), `apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx` (new), and the tests of N4 | `frontend-forms`, `frontend-ui`, `frontend-testing` | BR5, BR9, BR11, DS-M07, FS12, R37, G2, G4 | The dialog of ui.md → Cancel dialog. (1) Buckets from `allocations[].active_line_qty`, never from `active_qty`; an allocation without the field (an old API) gets no bucket and no crash. (2) The form keeps zero buckets; the submit leaves each zero allocation entry out of the body before `RequestPurchaseOrderSchema.parse` (min 0.01 per entry stays, `po.schema.ts:27-28`); a close (`cancel_qty` equal to `open_qty`, typed or through "Batalkan sisa") sends `allocation_cancellations: []` and `manual_cancel_qty: 0`. (3) DS-M07 on a lost answer, "Kirim Ulang" with the same body and `expected_version`. (4) A 409 reloads the PO; the dialog keeps each sent line, and a line with open 0 shows read-only the line `cancelled_qty`, each allocation `cancelled_qty` (item unit) and `active_line_qty` (line unit). `bun run --cwd apps/web test:logic src/test/purchase/po` (fails first: a lost answer and an unreadable 2xx give the uncertain state; "Kirim Ulang" sends the original body); `bun run --cwd apps/web test:ui src/test/purchase/po` (fails first: AC8 both paths (the close body is the empty split, the form shows 1 + 1; the partial 1 ROLL body holds the allocation 1), AC9 rooms 1, 2, 0.01, AC12 empty split through both input paths, AC23 DS-M07 texts and the reload display with a closed line); visual: the cancel dialog, before and after; `bun run --cwd apps/web typecheck` | T8 |
| T16 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; the evidence file `docs/reviews/2026-12-24-po-cancel-allocation-unit-fe-security.md` PASS; ledger row `self-review FE` in the table `fe`. No full gate here | T15 |
| T17 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `bugfix/po-cancel-allocation-unit-fe` READY, not merged. CODE review of the track (Codex, effort high, parallel slices) to `APPROVED`; records `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r<n>.md`. Next ARC (T18). FE stops | T16 |
| T18 | merge | ARC | merge | the two track branches → `bugfix/po-cancel-allocation-unit` | none (merge) | – | Merge `be`, then `fe`, with `--no-ff`; the ledger tables stay apart (L479). After each merge: `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck`. Record the integration SHA | T14, T17 |
| T19 | integration | BE | integration test | `apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts` (new), `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json` (new, read by T20), `apps/api/src/test/purchase/po/po-item-qc.fixture.ts` (read: `seedItemOrderedPo` `:43`, `seedItemReceipt` `:79`), `packages/shared/src/purchase/po/po.schema.ts` (read) | `backend-testing` | BR1–BR11 | The fixture file holds the cases of N17, one PO each. Each step holds the PO detail before, the cancel body, and the PO detail after; the response before a second step is the response after the first. The fixture rows use the slugs, WO ids, and versions of the file; only the times stay out of the compare. For each step: read the real `GET /api/app/purchase/po/:slug` and compare its raw JSON with the "before" response, send the body through the real `PATCH .../cancel`, read the real GET again and compare with "after". Each raw allocation entry has no `cancelled_line_qty` key; each raw response and each file response then parses with the `@erp/shared` PO detail schema. The test reads `cancelled_line_qty` and `cancelled_qty` from the database (N17 values). AC22: the case 1 body sent again with its old `expected_version` answers 409 `STALE_PURCHASE_ORDER_VERSION`; the stored values stay and the GET still equals "after". Mutations M19-x, way (a) (N18). A red test goes to the owner track as a fix dispatch (O7). `bun run --cwd apps/api test src/test/purchase/po/po.cancel-dialog.integration.test.ts`; `bun run --cwd apps/api typecheck` | T18 |
| T20 | integration | FE | integration test | `apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx` (new), `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json` (read as a file, no import across the apps), `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx` (read) | `frontend-testing` | BR5, BR9, BR11 | For each step of N17: render the dialog of T15 with the "before" response and drive both input paths. (1) Manual path on every step: type the allocation bucket into "Batal alokasi WO <id>" and the manual bucket into `Manual` (`cancel-dialog.tsx:246-282`); `syncCancelQty` sums them (`:122-128`). (2) In a separate render, the "Batalkan sisa" checkbox (`:233-239`) on each close step. Each path asserts the rendered room (= `active_line_qty`), the split in the form, and that the `apiFetch` call of `cancelPurchaseOrder` holds exactly the file body. A close step sends the empty split through both paths (cases 1, 2b, 3b, 4b, 5, 6, 7); a partial step sends its non-zero buckets (cases 1b, 2a, 3a, 4a). Case 3 (1/300): `distributeAllocationFirst` caps at `open_qty` (`Math.min` at `:65`), so the test asserts the rendered room 2. AC23: the resend of case 1 answers 409; the dialog reloads and shows the "after" values of case 1: the line closed, read-only, the line `cancelled_qty`, each allocation `cancelled_qty` and `active_line_qty`. After a success the dialog closes; the per-allocation values are proven by T19, not on the screen (P1-R25-F3). Mutations M20-x, way (a) (N18). `bun run --cwd apps/web test:ui src/test/purchase/po/po.cancel-dialog.integration.test.tsx`; `bun run --cwd apps/web typecheck` | T19 |
| T21 | docs | ARC | rehearsal | `/tmp/po-cancel-allocation-unit/rehearsal/` (scratch, never in the repo), the plan ledger | `backend-database` | BR6, BR12, D11 | On a clone of a production dump (read-only for production; the server stays untouched), with the item release 1 migrations applied: migrations 1 and 2. Record in the ledger: the row count of migration 2; the sum of the allocation `cancelled_qty` before and after; the count of allocations with `cancelled_qty` above `allocated_qty` (must be 0); the lines with a negative manual part (`manual_qty − (cancelled_qty − Σ cancelled_line_qty) < 0`, Q-R23b): count, and list each PO slug and line in the rehearsal report. No stored value changes for those lines. A raise stops the task and goes to the user. `bun run --cwd apps/api test:migration` green on the merged branch | T20 |
| T22 | docs | ARC | records | `docs/modules/purchase/po-cancel-allocation-unit/` (status `implemented`), `docs/prd/README.md` (the row of this fix), `apps/api/docs/application/purchase/po/README.md` (one cross-link line at `:46`) | `module-documentation` | – | Links resolve; every BR and AC status `implemented`; committed before the CODE branch review | T21 |
| T23 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (Mikael). ARC stops | T22 |
| T24 | qa | QA | black box | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC (AC1–AC25), with negative, boundary, and permission cases; the cancel dialog in the browser after the user says yes; every row PASS | T23 |
| T25 | qa | QA | white box | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR (BR1–BR12) with `path:line` and its test; abuse cases AB1–AB7; the security evidence files PASS; CODE branch review `APPROVED` | T23 |
| T26 | qa | QA | self-review | – | none (QA checklist: `docs/qa/README.md`) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` | T24, T25 |
| T27 | qa | QA | hand-off | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T26 |

Notes (only decisions a skill template cannot show):

- N1 (tier): the coordinator launched Standard. `feature-plan` (L143) plans an escalated bugfix that touches `apps/api` and
  `apps/web` as Full. The module docs are a complete folder and the plan has a contract lock before both tracks, so the plan
  meets both tiers. The orchestrator decides the tier of the review stages at the start bundle.
- N2 (migrations): two migrations ([data.md](../modules/purchase/po-cancel-allocation-unit/data.md#migration-notes)).
  - Migration 1 (T5, contract lock): `ADD COLUMN cancelled_line_qty numeric(18,2) NOT NULL DEFAULT 0`; `UPDATE ... SET
    cancelled_line_qty = cancelled_qty`; CHECK `po_work_order_allocations_cancelled_line_check` (`>= 0`); `CREATE TABLE
    po_allocation_cancel_repairs` (no FK, unique `allocation_id`, CHECK old and new `>= 0`, indexes on `po_item_id` and
    `work_order_id`).
  - Migration 2 (T6): the rows with a ratio other than 1 and `cancelled_line_qty > 0`, `FOR UPDATE`; exact value
    `cancelled_line_qty × n / d`; `RAISE EXCEPTION` with the ids when any value is above `allocated_qty`; else the new
    `cancelled_qty` by BR4, one audit row each, `RAISE NOTICE` with the count.
  - Tests: T11. Their mutations run on a copied SQL file read through `PO_CANCEL_REPAIR_MIGRATION_SQL` (N18 way (a)).
  - Rehearsal: T21. The dump source is PENDING: the user provides it.
  - Deploy order for the runbook: stop the API and the worker, `migrate deploy`, start the new API. Deploy the API and the
    web together (api.md → Contract changes).
  - Merge rule (L138): after a merge of `staging`, rename an unmerged migration that sorts before the newest `staging`
    migration. The Recommendation migrations sort after these two after its rebase.
- N3 (held-lock tests, L381, L475): each race test holds a lock with a second connection and asserts the order, never a
  sleep. Both sit in T10 (`po.cancel-locks.test.ts`).
  - R1 (P2-R9-F1, D12, D14): a second connection holds the supplier row of the PO `FOR SHARE`; a cancel through
    `cancelPurchaseOrder` starts and waits; a third connection locks the PO row `FOR UPDATE NOWAIT` and succeeds, so the
    waiting cancel holds no PO row; after the release the cancel commits. The one-statement helper fails the `NOWAIT` step.
    When the audit finds supplier first already, the test is a regression test with the mutation M10-11.
  - R2 (AB7, BR11): a second connection holds the PO row `FOR UPDATE` and raises `version` by 1, like an amend; a cancel
    with the old `expected_version` starts and waits; the second connection commits; the cancel answers 409
    `STALE_PURCHASE_ORDER_VERSION` and writes nothing. The mutation M10-12 reads the version before the lock.
- N4 (tests that assert a changed read value, L174, L420): T10 lists and updates each API test that asserts the allocation
  `cancelled_qty` or `active_qty` on a line with a ratio other than 1, or calls the cancel with a split that a close now
  derives: `po.service.test.ts`, `po.cancel-incoming.test.ts`, `po.coverage.test.ts`, `po.wo-locks.test.ts`,
  `amend.item-line.test.ts`, `rm-open-po.monthly.test.ts`, `tracking.batch.test.ts`, `incoming.coverage.test.ts`, and the
  fixtures `po-item-qc.fixture.ts`, `candidates/prodev-source.fixture.ts` (grep first, L137). T15 lists the web tests:
  `po-actions.test.tsx`, `po-editor.wo-single-approval.test.tsx`, `po-editor.wo-single-approval.integration.test.tsx`,
  `form/po-editor-date.test.tsx`, `po.service.test.ts`. The ledger row of each task names each changed test and why.
- N10 (PLAN review r25 TRANSFERRED findings): P1-R25-F1, P3-R25-F1, P4-R25-F1 → RB1 (flow.md → Close storage rule, AC13–AC15,
  G13–G15, cases 6 and 7 of N17); P1-R25-F2, P3-R25-F3, P4-R25-F2 → the close body is the empty split and the bucket fill
  is a form display (AC8, cases 1 and 1b of N17, the unit mutation on case 1b); P1-R25-F3, P4-R25-F4 → after a success the
  dialog closes, the per-allocation values are proven by T19, and the after-409 display is defined (ui.md, AC23, T15, T20);
  P1-R25-F4 → one `be` track owns `ALLOCATION_STABLE_ORDER` and `resolveDetail` (T9, T10); P3-R25-F2 → the capacity floor 0
  (RB2, AC21); P3-R25-F4 → G11 with plain `half_up2` shares is the mutation M12-6.
- N17 (integration cases of T19 and T20, one PO each, item lines):
  1. Case 1 (AC8, close): a line of 2 ROLL at 100 PCS per ROLL, an allocation of 100 PCS (`active_line_qty` 1), a manual
     part of 1 ROLL. Cancel 2 ROLL with the empty split. Stored: `cancelled_line_qty` 1, `cancelled_qty` 100 PCS.
  2. Case 1b (AC8, partial): the same line on a new PO. Cancel 1 ROLL with `allocation_cancellations` [1 ROLL]. Stored: 1
     and 100 PCS.
  3. Case 2 (AC7 1): 3 ROLL at 1/3 kg per ROLL, an allocation of 1 kg. Step a: partial 2 ROLL → 2 and 0.67. Step b: close
     1 ROLL (room 1 from `active_line_qty`; a conversion of `active_qty` 0.33 gives 0.99) → 3 and 1.00.
  4. Case 3 (AC7 2): 3 units at 1/300 kg per unit, an allocation of 0.01 kg. Step a: partial 1 → 1 and 0.00. Step b: close
     2 (room 2) → 3 and 0.01.
  5. Case 4 (AC7 3): the line of case 2. Step a: partial 2.99 → 2.99 and 1.00. Step b: close 0.01 (room 0.01, `active_qty`
     already 0) → 3 and 1.00.
  6. Case 5 (AC12, G11): 0.02 unit at 3/2 kg per unit, three allocations of 0.01 kg. Close 0.02 with the empty split →
     each `cancelled_qty` 0.01 kg, `cancelled_line_qty` 0.01, 0.01, 0.00 in the stable order, line `cancelled_qty` 0.02, no
     reservation left.
  7. Case 6 (AC13, P1-R25-F1): 0.02 unit at 10 kg per unit, allocations 0.03, 0.08, 0.09 kg, 0.01 unit received
     (`seedItemReceipt`). Close 0.01 → a1 0.03 kg and 0.01; a2 0.00 and 0.00; a3 unchanged; reservation left 0.17 kg.
  8. Case 7 (AC15, P4-R25-F1): 0.02 unit at 5 kg per unit, allocations 0.01, 0.01, 0.04, 0.04 kg, 0.01 unit received. Close
     0.01 → a1 0.01 kg and 0.01; a2 0.01 kg and 0.00; a3 0.00 and 0.00; a4 unchanged; reservation left 0.08 kg.
- N18 (mutation checks, L009, `docs/conventions/testing-policy.md:24-28`): a test written after the code proves that it can
  fail. Each mutation is one change, RED, the revert, and GREEN, recorded in the ledger table of the task's track.
  - Way (a), the scratch copy: a detached worktree of the SHA under test or a copied SQL file under
    `/tmp/po-cancel-allocation-unit/mutation/<task>/`. Required for a migration SQL (T11), for the code of the other track,
    and for every integration task (T19, T20). An integration task never mutates on the branch.
  - Way (b), the plain edit and revert: only for the task's own new code or a helper of its own track (T9, T10, T12, T15),
    including the helper order test R1 when the audit finds supplier first already, and the floor case M10-4.

| ID | Task | Rule or race | Way | Target: file, function | One change | RED assertion |
|---|---|---|---|---|---|---|
| M9-1 | T9 | BR5 | b | `purchase-order.shared.ts`, `deriveActiveLineQty` | round half up instead of `floor2` | AC7 4 reads 1.52, not 1.51 |
| M9-2 | T9 | BR8 | b | `po.service.ts`, `resolveDetail` | drop `ALLOCATION_STABLE_ORDER` | AC16 lists the larger `id` first |
| M10-1 | T10 | BR3 | b | `applyPartialAllocationCancel` | compare the rounded value | AC4: the cancel of 0.02 passes |
| M10-2 | T10 | BR4 | b | `applyPartialAllocationCancel` | round each step and add | AC3: the third cancel stores 2.01 or answers 422 |
| M10-3 | T10 | BR1 | b | `cancelPurchaseOrder` | store the unconverted total in `cancelled_qty` | AC1 stores 1, not 100 |
| M10-4 | T10 | BR6 floor | b | the manual bound | remove the floor 0 | AC11: the partial allocation cancel of 100 PCS answers 422 |
| M10-5 | T10 | BR6 | b | the manual bound | remove the guard | AC10: the partial cancel with manual 50 passes |
| M10-6 | T10 | BR7, RB1 | b | `planCloseAllocationSplit` | give the partly filled share by `half_up2` | AC13: a2 stores 0.01 line unit, its exact value 0.10 kg is above 0.08 kg (assert `x ≤ allocated_qty`) |
| M10-7 | T10 | BR7, RB1 | b | `planCloseAllocationSplit` | plain largest remainder over all fills (the r25 walk) | AC14 a2 and AC15 a3 exceed the exact bound |
| M10-8 | T10 | BR7 | b | `cancelPurchaseOrder` | apply the `active_line_qty` bound on a close | AC12 answers 422 |
| M10-9 | T10 | BR8 | b | `cancelPurchaseOrder` | drop the `orderBy` | AC16 charges the larger `id` |
| M10-10 | T10 | BR9 | b | `assertCancellationDistribution` | accept the empty split on a partial cancel | AC17: the partial 0.01 with the empty split passes |
| M10-11 | T10 | R1, P2-R9-F1 | b | `lockPurchaseOrder` | lock the PO row first in its own statement | R1: the `NOWAIT` step fails |
| M10-12 | T10 | R2, BR11 | b | `cancelPurchaseOrder` | read the version before `lockPurchaseOrder` | R2: the cancel commits instead of 409 |
| M10-13 | T10 | BR11 | b | `cancelPurchaseOrder` | status check before the version check | AC22 answers 422, not 409 |
| M10-14 | T10 | BR10 | b | `planAmendLineQuantity` | the old manual formula | AC18: the manual part is negative or the stored values differ |
| M10-15 | T10 | BR10 | b | `planAmendLineQuantity` | capacity on the stored `cancelled_qty` only | AC19: the newer allocation drops to 0.01 kg |
| M10-16 | T10 | RB2 | b | `planAmendLineQuantity` | drop the `max(0, …)` | AC21 refuses the cut |
| M11-1 | T11 | BR12 | a | migration 2 copy | skip the ratio conversion | AC24: 1, not 100.00 |
| M11-2 | T11 | BR12 | a | migration 2 copy | compare after the rounding | AC25: the fractional case passes |
| M11-3 | T11 | BR12 | a | migration 2 copy | no raise, `LEAST(…, allocated_qty)` | AC25: no raise |
| M11-4 | T11 | BR12 | a | migration 2 copy | skip the audit insert | AC24: no audit row |
| M11-5 | T11 | D11 | a | migration 1 copy (read through the same env pattern) | add an FK on `allocation_id` | AC24 delete clause fails |
| M12-1 | T12 | BR4 | b | `applyPartialAllocationCancel` | truncate instead of half up | G2 0.66 |
| M12-2 | T12 | BR4 | b | `applyPartialAllocationCancel` | add rounded steps | G2 2.01 |
| M12-3 | T12 | BR3 | b | `applyPartialAllocationCancel` | refuse on the rounded value | G5: 0.02 passes |
| M12-4 | T12 | BR6 | b | the manual bound | no bound | G9 passes |
| M12-5 | T12 | BR10 | b | `planAmendLineQuantity` | capacity on the exact cancel | G10 passes |
| M12-6 | T12 | BR7 | b | `planCloseAllocationSplit` | plain `half_up2` shares (P3-R25-F4) | G11 sum 0.03, not 0.02 |
| M12-7 | T12 | BR7 | b | `planCloseAllocationSplit` | the rounded bound on a close | G11 refused |
| M12-8 | T12 | RB1 | b | `planCloseAllocationSplit` | the partly filled share by `half_up2` | G13, G14, G15 exceed the exact bound |
| M12-9 | T12 | BR6 floor | b | the manual bound | no floor | G12: the cancel of 150 and the partial 100 refused |
| M12-10 | T12 | BR5 | b | `deriveActiveLineQty` | half up | G8 1.52 |
| M15-1 | T15 | BR5 | b | `cancel-dialog.tsx`, `distributeAllocationFirst` | room from `active_qty` | AC9 renders 0.99, 3, 0 |
| M15-2 | T15 | BR9 | b | `cancel-dialog.tsx`, submit | keep zero entries | the partial body holds a 0 entry |
| M15-3 | T15 | BR9 | b | `cancel-dialog.tsx`, submit | close on the manual bucket | AC12 body `manual_cancel_qty` 0.02 |
| M15-4 | T15 | DS-M07 | b | `po.service.ts`, `cancelPurchaseOrder` | drop `throwOnUnknownOutcome` | the lost answer shows an error, not the uncertain state |
| M19-1 | T19 | BR1 | a | `cancelPurchaseOrder` | read the allocation bucket in the item unit | case 1b stores 1, not 100 PCS |
| M19-2 | T19 | BR11 | a | `cancelPurchaseOrder` | status check before the version check | AC22 answers 422 |
| M19-3 | T19 | BR7 | a | `cancelPurchaseOrder` | the `active_line_qty` bound on a close | case 5 answers 422 |
| M19-4 | T19 | RB1 | a | `planCloseAllocationSplit` | the partly filled share by the plain largest remainder | case 6: a2 exceeds the exact bound (422 or the stored values differ) |
| M20-1 | T20 | BR5 | a | `cancel-dialog.tsx` | room from `active_qty` | case 2b renders 0.99, case 3b renders 3 |
| M20-2 | T20 | BR1 | a | `cancel-dialog.tsx` | bucket in the item unit | case 1b body holds 100 |
| M20-3 | T20 | BR9 | a | `cancel-dialog.tsx` | close on the manual bucket | case 5 body `manual_cancel_qty` 0.02 |
| M20-4 | T20 | BR11 | a | `use.po.ts`, cancel hook | skip the reload after 409 | no reload request, or the shown values differ |

## Coverage matrix

| AC | Tasks |
|---|---|
| AC1 | T10, T12 (G1), T19 (case 1b) |
| AC2 | T10 |
| AC3 | T10, T12 (G2) |
| AC4 | T10, T12 (G5) |
| AC5 | T9, T12 (G6) |
| AC6 | T12 (G7) |
| AC7 | T9, T12 (G3, G4, G5, G8), T19 (cases 2–4) |
| AC8 | T15, T19 (cases 1, 1b), T20 |
| AC9 | T15, T20 |
| AC10 | T10, T12 (G9) |
| AC11 | T10, T12 (G12) |
| AC12 | T10, T12 (G11), T15, T19 (case 5), T20 |
| AC13 | T10, T12 (G15), T19 (case 6), T20 |
| AC14 | T10, T12 (G13) |
| AC15 | T10, T12 (G14), T19 (case 7), T20 |
| AC16 | T9, T10 |
| AC17 | T10 |
| AC18 | T10 |
| AC19 | T10 |
| AC20 | T10, T12 (G10) |
| AC21 | T10 |
| AC22 | T10, T19 |
| AC23 | T15, T20 |
| AC24 | T11, T21 |
| AC25 | T11 |
| AB1–AB7 | T10 (AB1–AB7), T19 (AB5), T25 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder | `bugfix/po-cancel-allocation-unit` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/purchase/po/po.schema.ts` and its test, `apps/api/src/test/setup.ts` (T7), `apps/api/src/rpc.ts` (checked) | `apps/web/`, `apps/api/src/modules/` |
| be | BE holder | `bugfix/po-cancel-allocation-unit-be` | `apps/api/src/modules/application/purchase/po/`, `apps/api/src/modules/application/purchase/internal/`, the reader files that the T10 audit finds wrong (a ledger row names each), `apps/api/src/test/purchase/`, `apps/api/src/test/forecast/rm/` and `apps/api/src/test/qc/incoming/incoming.coverage.test.ts` (N4 tests only), `apps/api/src/test/migration/po-allocation-cancel-repair.migration.test.ts`, `apps/api/src/test/golden/po-cancel-allocation-unit.*`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (the name list only). One owner for `ALLOCATION_STABLE_ORDER` and `resolveDetail` (P1-R25-F4) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE holder | `bugfix/po-cancel-allocation-unit-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/` | `apps/api/`, `packages/` |
| integration | BE holder (T19), FE holder (T20) | `bugfix/po-cancel-allocation-unit`, after T18 | the four test and fixture files of T19 and T20 | production code |
| docs | ARC holder | `bugfix/po-cancel-allocation-unit` | `docs/modules/purchase/po-cancel-allocation-unit/`, `docs/prd/README.md`, `apps/api/docs/application/purchase/po/README.md` (one line), the plan ledger | `apps/*/src/`, `packages/` |
| qa | QA holder | `bugfix/po-cancel-allocation-unit`, after T23 | `docs/qa/2026-12-24-po-cancel-allocation-unit.md`, its review records, the plan ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `PENDING` (start bundle: 1 = Full execution, 2 = Step-by-step)
- Transport: `orca`
- Orchestrator: the coordinator session of this branch
- Doc author: `claude:opus` (this launch)
- Doc reviewer: `codex:gpt-6.2-sol` via cli, `CODEX_HOME=~/.codex` (L655), effort high, parallel slices
- Main executor (contract): `claude:opus` (user 2026-12-24; Sonnet blocked until 2026-12-26 10:00 UTC)
- Parallel executors: `be = claude:opus; fe = claude:opus`
- Per-position fields: `SA executor = claude:opus; Contract executor = claude:opus; be run shape = PENDING; fe run shape = PENDING; Code reviewer (branch) = codex:gpt-6.2-sol; QA final reviewer = PENDING`
- Code reviewer: `codex:gpt-6.2-sol` via cli, `CODEX_HOME=~/.codex`, effort high, parallel slices
- Review cap: `PENDING`
- Finish: `PENDING`
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-24-po-cancel-allocation-unit.md`
- Golden fixture approval: `PENDING` (start bundle: `approved_by`, `approved_on`, `change_reason` for G1–G15; PR label `golden-fixture-approved`)
- Merge order: this branch into `staging` before `feature/recommendation-approval-v3` (user 2026-12-24)
- Contract SHA: `PENDING` (T5)
- Fork SHA (track worktrees start here): `PENDING` (= Contract SHA after T7)
- Base commit: `72f15a9da9`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (orchestrator; flow §6.4)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7. The tracks `be` and `fe` keep their own tables after the fork (L479).

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | 72f15a9da9 → 23508e8298 | read README BR1–BR12 against AC1–AC25 and ui.md Elements | 0 | Every BR has an AC; every AC has a negative or boundary case (AC2, AC4, AC12, AC17, AC20, AC22, AC25); every ui.md element names its source field and endpoint |
