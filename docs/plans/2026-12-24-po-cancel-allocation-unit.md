# Plan: PO cancel allocation unit

Date: 2026-12-24 · Branch: `bugfix/po-cancel-allocation-unit` (flow §2.0, from `staging` `72f15a9da9`) · Tier: Full (L143: an escalated bugfix that touches `apps/api` and `apps/web`; see N1)
Modules: [purchase/po-cancel-allocation-unit](../modules/purchase/po-cancel-allocation-unit/README.md)

## Change brief

- What changes: the PO cancel stores the allocation `cancelled_qty` in the item unit (BR1–BR4). Each allocation keeps a
  running line-unit total `cancelled_line_qty`. A close (the whole `open_qty`) is allowed only without an active Incoming
  and an uncounted receipt (BR13) and derives its split on the server with RA1 + RB1 (BR7). A closed allocation takes no
  later cancel or cut (BR14). The PO detail gives `active_line_qty` and `cancel_room_qty` (BR5, BR13). The cancel checks the
  version before the status (BR11) and refuses an old PO before any write (BR15). The amend cut respects the exact cancel
  (BR10). One data-preserving migration adds the column and repairs the old rows (BR12). The web cancel dialog fills its
  buckets in the line unit, adds them in cents, sends the empty split for a close, adopts DS-M07, and keeps its result on
  the page when the PO ends `CANCELLED`.
- Why: a cancel of 1 ROLL on a line of 100 PCS per ROLL stores 1, not 100 PCS, so the WO reservation is wrong
  ([README](../modules/purchase/po-cancel-allocation-unit/README.md#problem-and-impact)).
- Design inputs (full module folder, `feature-design`): [README](../modules/purchase/po-cancel-allocation-unit/README.md)
  (BR1–BR15, AC1–AC35, AB1–AB7, Codebase findings), [ui.md](../modules/purchase/po-cancel-allocation-unit/ui.md),
  [data.md](../modules/purchase/po-cancel-allocation-unit/data.md), [flow.md](../modules/purchase/po-cancel-allocation-unit/flow.md),
  [api.md](../modules/purchase/po-cancel-allocation-unit/api.md).
- Source: the D9 part of `feature/recommendation-approval-v3` at `7c685d9a01` (BR29, tasks T6, T7, T8, T15, T43, T44,
  T45, T46, T64, T79, T80, T81, T92) and PLAN review r25 at `c45411937c` (N10). Review r1 of this branch (N11) added
  Q-D9-1 (user), BR14 and the staging lock order (ARC), and BR15. Every Recommendation reference is removed: this plan runs
  on `staging` today.
- Merge order (user 2026-12-24): this branch merges into `staging` before `feature/recommendation-approval-v3`. That
  branch then rebases on it and drops its D9 tasks.
- Non-goals: an `idempotency_key` on the cancel (A30), a new endpoint or permission, any Recommendation rule
  (sign-off ids, units, new-flow allocations, `work_order_priority`), a change of a stored manual part (Q-R23b), a change
  of the PO lock order (Recommendation T32 owns it).
- Contract: the lock holds the Prisma schema, the one migration (column, backfill, CHECK, audit table, repair, N2), the two
  optional response fields, and the export of `PurchaseOrderCancellationSchema`.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (merge, rehearsal, records, baseline) → CODE branch review → QA. Team mode
(`docs/team.md` `Mode: team`). In this run one holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop recorded; SA hand-off note with the self-review (ARC copies it as the `self-review SA` row) | ARC (Mikael) |
| ARC | Mikael | T4–T7, T20, T23–T27 | Start bundle approved, `self-review ARC` row, contract SHA with `packages/shared gate` green; merge SHA; rehearsal counts; records commit; O7 baseline; CODE branch `APPROVED` | BE (Mikael), FE (Mikael); after T27: QA (Mikael) |
| BE | Mikael | T8–T16, T21 | `be` tasks in the ledger table `be`, affected tests and API typecheck green, security evidence PASS, track CODE review `APPROVED`, track branch READY | ARC (Mikael) |
| FE | Mikael | T17–T19, T22 | `fe` tasks in the ledger table `fe`, affected tests and web typecheck green, security evidence PASS, track CODE review `APPROVED`, track branch READY | ARC (Mikael) |
| QA | Mikael | T28–T31 | QA report PASS, no open high or medium finding, sign-off. Starts after the CODE branch review is `APPROVED` (T26) | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs in T25 (O7 baseline, before the CODE branch review) and again in
`branch-finish` §2 only when a later commit changes code. It is not a QA task.

## Launch groups (O6)

One large backend task per launch. Each group ends with its Verification green and its ledger row.

| Group | Tasks | Track | Checkpoint after |
|---|---|---|---|
| G-contract | T5, T6 | contract | T7 hand-off: contract SHA = Fork SHA |
| G-be-1 | T8 | be | detail seam green |
| G-be-2 | T9 | be | partial cancel green |
| G-be-3 | T10 | be | close green |
| G-be-4 | T11 | be | amend green |
| G-be-5 | T12 | be | readers, N4 tests, races green |
| G-be-6 | T13 | be | migration tests green |
| G-be-7 | T14 | be | golden green; then T15, T16 (track checkpoint) |
| G-fe-1 | T17 | fe (parallel with G-be-1…7 after T7) | dialog and page green; then T18, T19 |
| G-int | T21, then T22 | integration | after T20 merge |
| G-arc | T23, T24, T25 | ARC | baseline green before T26 |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-cancel-allocation-unit/README.md` (BR, AC, abuse cases), `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (README → Ready, done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every AC has a negative or boundary case, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README → Ready: the module docs commit, the self-review, next ARC (Mikael). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: `feature-plan/references/plan-checks.md`, every endpoint change has a consumer, every BR and AC has a task (Coverage matrix), every review finding has a note (N10, N11) | T3 |
| T5 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (`POWorkOrderAllocation` `:2371-2388` gains `cancelled_line_qty`; new model `POAllocationCancelRepair`), `apps/api/prisma/migrations/20261224120000_po_allocation_cancel_unit/migration.sql` (the one migration of N2), `packages/shared/src/purchase/po/po.schema.ts` (`PurchaseOrderCancellationSchema` `:147-174`: `export` only; `PurchaseOrderItemResponseSchema` `:390-424`: `cancel_room_qty` and `allocations[].active_line_qty`, both optional), `packages/shared/src/purchase/po/po.schema.test.ts` | `backend-database`, `backend-module` | D11, D13, H07, R28, R29, R30, BR2, BR5, BR12, BR13 | One contract-lock commit (L111). Two phases (`orchestrator` O4): the worker edits `schema.prisma`; the orchestrator runs `migrate dev --create-only`; the worker adds the hand-written SQL of N2 and the SQL is reviewed (no unintended `DROP`; the current CHECK read from `pg_constraint` first, L211, L548). The folder name sorts after `20261223100000_qc_internal_delivery_note_repair` and before `20261230000000` (`ls apps/api/prisma/migrations`). From `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy` on a database with seeded allocations; `bun run --cwd apps/api test:migration`. Then `bun test packages/shared/src/purchase/po/po.schema.test.ts` (fails first: a line with `cancel_room_qty` and an allocation with `active_line_qty` keep both values after the parse, also 0; a detail without them still parses; a negative value is refused; the exported cancellation schema parses the AC8 bodies); `bun run --cwd packages/shared gate`; `bun scripts/check-parity.ts --strict`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (flow §6.2 step 4, L247). The tests of the migration are T13 (ARC cannot write `apps/api/src/test/`). This task writes nothing under `apps/api/src` (L338) | T4 |
| T6 | contract | ARC | test setup | `apps/api/src/test/setup.ts` (`resetDatabase()`: delete `po_allocation_cancel_repairs` next to the allocations, `:88`), `apps/api/src/rpc.ts` (checked, changed only if the route types need it) | `backend-testing`, `backend-database` | D11, T02 | `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test src/test/purchase/po/po.service.test.ts` green (no fixture breaks on the new table). Owner of `setup.ts` is ARC (`docs/team.md:368`, flow §6.3) | T5 |
| T7 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA (= Fork SHA), next BE (Mikael) and FE (Mikael). ARC stops until T16 and T19 | T5, T6 |
| T8 | be | BE | service seam | `apps/api/src/modules/application/purchase/po/po.service.ts` (`resolveDetail` `:110-258`: the allocation include `:128-139`, the line mapping `:210-258` for `cancel_room_qty` from `arrivalRoomQty`, the module constant `ALLOCATION_STABLE_ORDER`), `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts` (`mapPurchaseOrderDetail` `:212-303`: pass-through and its types), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (the exported pure function `deriveActiveLineQty`; `LockedPurchaseOrderItemRow` `:752-765` and `PURCHASE_ORDER_ITEM_COLUMNS` `:841-843` gain `item_unit_ratio_n` and `item_unit_ratio_d`), `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` (the allocation select `:320-322` and the input of `:350-355` only), `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts` (the allocation input type only), `apps/api/src/test/purchase/po/po.active-line-qty.test.ts` (new) | `backend-endpoint`, `backend-testing` | BR5, BR8, BR13, BR14, A31, A02, D04 | (1) `deriveActiveLineQty`: 0 for a closed allocation (BR14), else `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)` with the exact helpers (`quantityInItemUnit`, `compareRatio`, `parseRatio`), factor 1 without a ratio. (2) `ALLOCATION_STABLE_ORDER` = `created_at` asc, then `id` asc, in the include of `resolveDetail`. (3) `cancel_room_qty` = `arrivalRoomQty(coverage)`, or `ordered_qty − cancelled_qty` without a coverage row. (4) The locked line projection carries the frozen ratio (P1-R1-F4). (5) The amend input gains `cancelled_line_qty`; no behavior change. `bun run --cwd apps/api test src/test/purchase/po/po.active-line-qty.test.ts` (fails first: AC7 (1), (2), (4) as read values; AC7 (3) reads `active_line_qty` 0 (closed); a ratio 1/1 line; AC16 order: two allocations with one `created_at` listed by `id` whatever the insert order; AC26 detail `cancel_room_qty` 40 with an Incoming of 60; AC5 factor 1 as a unit test of `deriveActiveLineQty` (no readable PO has such a line, BR15); read shape: the detail of a PO with 1 line and with 3 lines runs the same number of queries (a Prisma query counter), D04); `bun run --cwd apps/api test src/test/purchase/po/amend/` (no behavior change); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts` (`cancelPurchaseOrder` `:1574-1791`), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (the exported pure function `applyPartialAllocationCancel`; the manual bound), `apps/api/src/test/purchase/po/po.cancel-allocation-unit.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | BR1–BR4, BR6, BR11, BR14, BR15, R28, G4, H06, D04, D09 | Partial cancel: add the line-unit `cancel_qty` to `cancelled_line_qty`, convert exactly with the frozen ratio of the locked row (never the unit master), refuse a closed allocation (BR14), refuse above `allocated_qty` (BR3), store `half_up2` or `allocated_qty` when equal (BR4), in `applyPartialAllocationCancel` (a subject of T14). Manual bound with floor 0 (BR6). Old PO check after `lockPurchaseOrder`, before the category permission (BR15). Check order: version before status (BR11, `:1585-1593`). Writes: one batch `UPDATE ... FROM (VALUES ...)` of the allocations with both columns, parameters through `Prisma.sql` and `Prisma.join`, the UTC time (`:1709-1720`); no `await` in a loop. `bun run --cwd apps/api test src/test/purchase/po/po.cancel-allocation-unit.test.ts` (fails first: AC1 with the WO reservation 100 PCS through `fetchReservedByWorkOrder`; AC2; AC3 with the step-2 value 1.33 and the closed refusal; AC4; AC7 (1), (2), (3) partial steps; AC10 partial; AC11 partial and manual parts; AC22; AC30 (404, line `cancelled_qty` and version unchanged); AC35 (the master changes to 50, the cancel stores 100 PCS); AB4: 401, 403, and 403 with an invalid body (route order); write shape: a cancel of 1 and of 3 allocations runs one allocation UPDATE (query counter)); each mutation row M9-x of N18; `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts` (`cancelPurchaseOrder`: the close branch, the BR13 check, the allocation read `:1600-1602` with `ALLOCATION_STABLE_ORDER`), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (`assertCancellationDistribution` `:240-253`; the exported pure function `planCloseAllocationSplit`), `apps/api/src/test/purchase/po/po.cancel-close.test.ts` (new) | `backend-endpoint`, `backend-testing` | BR7, BR8, BR9, BR13, BR14, RA1, RB1, Q-D9-1 | Close: `cancel_qty` equal to `open_qty`. With `cancel_room_qty` below `open_qty`, 422 with the close message on `cancellations[i].cancel_qty` before any write (BR13). Otherwise `planCloseAllocationSplit` implements flow.md → Close storage rule over the allocations that are not closed, in the stable order; a non-empty split must add up and is then ignored (BR9). `bun run --cwd apps/api test src/test/purchase/po/po.cancel-close.test.ts` (fails first: AC8 server half; AC10 close; AC11 close of 150 PCS; AC12; AC13; AC14; AC15; AC16 (charge and detail order); AC17 (i), (ii), (iii); AC26 server half (close refused with the message, partial 40 stored, close after the Incoming is cancelled; the uncounted receipt variant); AC27 and AC28 (two closes with the amend raise in between, both columns and the WO reservation 0 after each step); AC29; after each case the WO reservation through `fetchReservedByWorkOrder` equals the README value); each mutation row M10-x of N18; `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | service | `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts` (`planAmendLineQuantity` `:148-186`, the exported helper `allocationCutCapacity`, the `ValidationError` instead of the generic `Error` of `:184`), `apps/api/src/test/purchase/po/amend/amend.utils-cancel-unit.test.ts` (new), `apps/api/src/test/purchase/po/amend/amend.cancel-unit.test.ts` (new) | `backend-endpoint`, `backend-testing` | BR10, BR14, RB2, PY3 | The manual part `manual − (cancelled − Σ cancelled_line_qty)`, floor 0; `allocationCutCapacity` = `max(0, allocated − max(cancelled, ceil_p(exact)))`, 0 for a closed allocation; the precision check of the rest stays (`restInItemUnit`, `:123-140`). `bun run --cwd apps/api test src/test/purchase/po/amend/` (fails first: AC18, AC19, AC20 through `amendPurchaseOrder` with every stored row read back; AC21 on `allocationCutCapacity` (capacity 0 for each closed allocation) and on `planAmendLineQuantity`; AC31 (1) RM and (2) FG with no write on the refusal); each mutation row M11-x of N18; `bun run --cwd apps/api typecheck` | T10 |
| T12 | be | BE | audit and races | the reader files of data.md → Readers (read first; a change only on a finding, one ledger row per reader), `apps/api/src/test/purchase/po/po.cancel-locks.test.ts` (new), the tests of N4 | `backend-database`, `backend-testing` | BR11, BR14, D12, D14, T07, L174, L572 | Reader audit of `cancelled_qty`, `active_qty`, and `cancelled_line_qty` by CodeGraph at the task start: each reader of data.md → Readers is confirmed with its path and kind (compute or copy), and none derives `cancelled_qty` of a closed allocation from `cancelled_line_qty`. The WO floor proof on staging is the reservation reader `fetchReservedByWorkOrder` (`saveWorkOrder` still refuses a WO with allocations, `rm-forecast.service.ts:289-291`). The tests of N4 are updated with one ledger row each. The races R1–R3 of N3. `bun run --cwd apps/api test src/test/purchase/po/ src/test/purchase/tracking/ src/test/forecast/rm/ src/test/qc/incoming/incoming.coverage.test.ts`; each mutation row M12-x of N18; `bun run --cwd apps/api typecheck` | T11 |
| T13 | be | BE | migration test | `apps/api/src/test/migration/po-allocation-cancel-unit.migration.test.ts` (new), `apps/api/src/test/purchase/po/po.cancel-repair-audit.test.ts` (new) | `backend-database`, `backend-testing` | BR12, D11, D13, H07 | The migration test applies the migrations before `20261224120000`, inserts the fixture rows (legal under the old CHECK, `20260811160000_purchase_po_open_plan1/migration.sql:270-272`), then runs the migration SQL inside one client transaction, as `migrate deploy` does (pattern `fg-rm-pair-invariant.migration.test.ts:5-34`). It reads the SQL from `PO_CANCEL_UNIT_MIGRATION_SQL` when set, else from the folder (N18 way (a)). It asserts: the backfill (`cancelled_line_qty` = the old value on every row); the new CHECK refuses a negative `cancelled_line_qty`; AC24 (the conversion, the line without a ratio, the ratio 1/1 line, the 11/10 row unchanged with no audit row, the notice counts 2 eligible and 1 changed); AC25 (both raises with the allocation id; after the raise neither the column nor the table exists and no value changed); the rollback after a write: a copy with an injected failure after the repair UPDATE leaves no change; the order of the folder name after `20261214140000_po_qc_item_key` and `20261223100000_qc_internal_delivery_note_repair` and before `20261230000000`. The audit service test (on the migrated test database): a DRAFT PO allocation with an audit row; the draft delete through `deleted-draft.service.ts` removes the allocation and keeps the audit row (AC24 last clause, P1-R1-F10). `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api test src/test/purchase/po/po.cancel-repair-audit.test.ts`; each mutation row M13-x of N18; `bun run --cwd apps/api typecheck` | T12 |
| T14 | be | BE | golden fixture | `apps/api/src/test/golden/po-cancel-allocation-unit.json` (new), `apps/api/src/test/golden/po-cancel-allocation-unit.golden.test.ts` (new), `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (the exact name list `:261-276` only) | `backend-testing` | BR3–BR7, BR10, BR14, T13 | Golden set by rule T13 and ADR 0019. `calculation`: the allocation cancel in the item unit; `rules_doc`: the module README; `inventory`: the literal tests of T8–T11. Subjects: `applyPartialAllocationCancel`, `planCloseAllocationSplit`, `deriveActiveLineQty`, the manual bound, `allocationCutCapacity`, and `planAmendLineQuantity`. Expected values come from the README by hand, never from the code: G1 (AC1), G2 (AC3, the step values 0.67, 1.33, 2.00 given as explicit inputs), G3 (AC7 1), G4 (AC7 2), G5 (AC7 3, closed by rounding), G6 (AC5), G7 (AC6), G8 (AC7 4), G9 (AC10), G10 (AC20), G11 (AC12), G12 (AC11), G13 (AC14), G14 (AC15), G15 (AC13), G16 (AC4), G17 (AC27), G18 (AC28), G19 (AC31). Each case carries `approved_by`, `approved_on`, and `change_reason` from the start bundle (Execution Context → Golden fixture approval); the PR carries the label `golden-fixture-approved`. The name list gains the two file names in sorted order and stays an exact `toEqual`. `bun run --cwd apps/api test src/test/golden/po-cancel-allocation-unit.golden.test.ts src/test/arch/golden-fixtures.arch.test.ts`; each mutation row M14-x of N18; `bun run --cwd apps/api typecheck` | T11 |
| T15 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; the evidence file `docs/reviews/2026-12-24-po-cancel-allocation-unit-be-security.md` PASS (BSEC checks on Fork SHA..HEAD); after the T14 commit, `bun run check:golden --head <T14 commit>` from the repo root green, and the ledger table `be` records that SHA, the base, and the exit; ledger row `self-review BE`. No full gate here | T12, T13, T14 |
| T16 | be | BE | hand-off | – | none (hand-off) | – | Track branch `bugfix/po-cancel-allocation-unit-be` READY, not merged. The CODE review of the track (Codex, effort high, parallel slices) runs to `APPROVED`; each round is one row of the ledger table `review-code-be` and one record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-be-r<n>.md`. Next ARC (T20). BE stops | T15 |
| T17 | fe | FE | form and page | `apps/web/src/features/purchase/po/po.service.ts` (`cancelPurchaseOrder` `:231-236`: `throwOnUnknownOutcome: true`), `apps/web/src/features/purchase/po/use.po-command.ts` (a `cancel` kind: no key sent, A30; post-replay code `STALE_PURCHASE_ORDER_VERSION`; refresh of `purchasePoKeys.detail(slug)`), `apps/web/src/features/purchase/po/use.po.ts` (the old cancel mutation `:597-610` goes; its callers move), `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx` (and a sibling file to stay under 400 lines), `apps/web/src/features/purchase/po/components/po-detail.tsx` (the cancel dialog claims the page slot, `:335`, `:361-364`), `apps/web/src/features/purchase/po/components/po-detail-page.tsx` (read: the refresh notice `:83`, `:96`; the slot permission of a `cancel` attempt is `order`, `:97`), `apps/web/src/components/ui/mutation-outcome-notice.tsx` (read: reuse), reader audit of `cancelled_qty` and `active_qty`: `components/po-item-view-table.tsx`, `po-lines-table.tsx`, `actions/amend-form.ts`; tests `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/use.po-command.test.tsx`, `apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx` (new), `apps/web/src/test/purchase/po/components/po-detail.test.tsx`, and the tests of N4 | `frontend-forms`, `frontend-ui`, `frontend-testing` | BR5, BR9, BR11, BR13, BR14, DS-M07, FS12, FF01, FF02, FQ07, R37, G2, G4 | The dialog and the page of ui.md. (1) The form schema extends the shared `PurchaseOrderCancellationSchema` to allow 0 per bucket; the request type comes from `@erp/shared` only. (2) One room function from `allocations[].active_line_qty` feeds the label and `distributeAllocationFirst`; an allocation without the field gets no bucket. (3) Sums and compares in whole cents. (4) "Batalkan sisa" fills `open_qty` and is off with its reason when `cancel_room_qty` is below `open_qty`; a typed total above `cancel_room_qty` gets the field message. (5) The submit leaves each zero allocation entry out; a close sends the empty split. (6) DS-M07 through the page command slot; one 409 reload owner (the command refresh); the `PoConflictNotice` button and "Periksa Data" run it; the dialog keeps each sent line and shows a line with open 0 read-only. (7) The page keeps the active detail while the dialog holds the slot, and shows the cancelled summary after it closes; a confirmed cancel with a failed refresh shows "PO tersimpan. Data terbaru gagal dimuat.". `bun run --cwd apps/web test:logic src/test/purchase/po` (fails first: a lost answer and an unreadable 2xx give the uncertain state; "Kirim Ulang" sends the original body; a 409 triggers one GET of the detail; the refresh failure reports `fresh: false`); `bun run --cwd apps/web test:ui src/test/purchase/po` (fails first: AC8 both paths with the form split and the body kept apart; AC9 rooms 1, 2, 0; AC12 empty split through both paths; AC23 with "Kirim Ulang" 409 and with "Periksa Data"; AC26 checkbox off with the reason; AC32 `0.10 + 0.20` through both paths; AC33 old API and the zero bucket; AC34 through `PurchaseOrderDetail` with the query cache switching to `CANCELLED`, and the refresh failure notice on the page); each mutation row M17-x of N18; visual: the cancel dialog, before and after; `bun run --cwd apps/web typecheck` | T7 |
| T18 | fe | FE | self-review | – | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; the evidence file `docs/reviews/2026-12-24-po-cancel-allocation-unit-fe-security.md` PASS; ledger row `self-review FE` in the table `fe`. No full gate here | T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Track branch `bugfix/po-cancel-allocation-unit-fe` READY, not merged. The CODE review of the track (Codex, effort high, parallel slices) runs to `APPROVED`; each round is one row of the ledger table `review-code-fe` and one record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r<n>.md`. Next ARC (T20). FE stops | T18 |
| T20 | merge | ARC | merge | the two track branches → `bugfix/po-cancel-allocation-unit` | none (merge) | – | Merge `be`, then `fe`, with `--no-ff`; the ledger tables stay apart (L479). After each merge: `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck`. Record the integration SHA | T16, T19 |
| T21 | integration | BE | integration test | `apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts` (new), `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json` (new, read by T22), `apps/api/src/test/purchase/po/po-cancel-dialog.seed.ts` (new: a seed with fixed identities); read only: `apps/api/src/test/purchase/po/po-item-qc.fixture.ts` (`seedItemReceipt` `:79`, `seedItemCountCorrection` `:119`), `packages/shared/src/purchase/po/po.schema.ts` | `backend-testing` | BR1–BR15 | The fixture file holds the cases of N17, one PO each. Each step holds the PO detail before, the form expectation (the room of each bucket and the split shown), the cancel body, the PATCH status, the PO detail after, and the WO reservation after. The seed sets the PO slug and number, the line slugs, the ratio, the manual part, the WO ids, and the versions. The compare uses the raw JSON of the real GET and PATCH, with only these fields normalized: the receipt slug and number that the mapper sends (`purchase-order.mapper.shared.ts:306-309`) and every timestamp field. Each raw allocation entry of the GET and the PATCH has no `cancelled_line_qty` key; each raw response then parses with the `@erp/shared` PO detail schema. The test reads `cancelled_line_qty` and `cancelled_qty` from the database and the WO reservation through `fetchReservedByWorkOrder` and the Kandidat WO `remaining_qty`. AC22 on case C2. Mutations M21-x, way (a) (N18). A red test goes to the owner track as a fix dispatch (O7). `bun run --cwd apps/api test src/test/purchase/po/po.cancel-dialog.integration.test.ts`; `bun run --cwd apps/api typecheck` | T20 |
| T22 | integration | FE | integration test | `apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx` (new); read only: `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json` (read as a file, no import across the apps), `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx`, `po-detail.tsx` | `frontend-testing` | BR5, BR9, BR11, BR13, BR14 | For each step of N17: render `PurchaseOrderDetail` with the "before" response and open the dialog. Drive both input paths: (1) the typed path on every step, with the bucket values of the form expectation; (2) in a separate render, the "Batalkan sisa" checkbox on each close step. Each path asserts the rendered rooms, the split in the form (from the form expectation), and that the `apiFetch` call of `cancelPurchaseOrder` holds exactly the file body. C11 asserts the checkbox off with its reason and the partial body. C12 asserts `0.10 + 0.20` = 0.30 in the body. AC23 and AC34: the resend of C2 answers 409; the dialog reloads, shows the "after" values read-only, and the page keeps the active detail until the dialog closes, then shows the cancelled summary. Mutations M22-x, way (a) (N18). `bun run --cwd apps/web test:ui src/test/purchase/po/po.cancel-dialog.integration.test.tsx`; `bun run --cwd apps/web typecheck` | T21 |
| T23 | docs | ARC | rehearsal | `/tmp/po-cancel-allocation-unit/rehearsal/` (scratch, never in the repo), the plan ledger | `backend-database` | BR6, BR12, D11 | On a clone of a production dump (read-only for production; the server stays untouched), with the item release 1 migrations applied: the migration of N2. Record in the ledger, each with its definition: the eligible rows (ratio other than 1, `cancelled_line_qty > 0`), the changed rows, the audit rows (must equal the changed rows), the sum of the allocation `cancelled_qty` before and after, the allocations with `cancelled_qty` above `allocated_qty` (must be 0), and the lines with a negative manual part (`manual_qty − (cancelled_qty − Σ cancelled_line_qty) < 0`, Q-R23b): count, and list each PO slug and line. That list is a read-only report: its allocations are repaired like the others, and no manual part changes. A raise stops the task and goes to the user. `bun run --cwd apps/api test:migration` green on the merged branch | T22 |
| T24 | docs | ARC | records | `docs/modules/purchase/po-cancel-allocation-unit/` (status `implemented`), `docs/prd/README.md` (the row of this fix: `qa`, Next `QA`), `apps/api/docs/application/purchase/po/README.md` (one cross-link line at `:46`) | `module-documentation` | – | Links resolve; every BR and AC status `implemented`; committed before the CODE branch review | T23 |
| T25 | verify | ARC | O7 baseline | – | `backend-verify`, `frontend-verify` | O7 | On the records commit: `bun run check:bun`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test`; `bun run --cwd apps/api test:migration`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun scripts/check-parity.ts --strict`; `git fetch origin main staging`; `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD`. Each exit in the ledger table `verify`. `branch-finish` reuses this evidence when no later commit changes code | T24 |
| T26 | review | ARC | CODE branch review | `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-branch-r<n>.md` | none (orchestrator review loop) | – | The orchestrator runs the Codex CODE branch review (effort high, parallel slices) on the baseline commit until `APPROVED`; each round is one row of the ledger table `review-code-branch` | T25 |
| T27 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: the approved SHA, next QA (Mikael). ARC stops | T26 |
| T28 | qa | QA | black box | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC (AC1–AC35), with negative, boundary, and permission cases. Each case names its kind: API (route), component (UI test), or browser. AC5 and AC21 have no public path, so the report cites the helper test with that reason. A browser run waits for the user's yes; without it the report cites the component evidence. Every row PASS | T27 |
| T29 | qa | QA | white box | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR (BR1–BR15) with `path:line` and its test; abuse cases AB1–AB7; the security evidence files PASS; the CODE branch review of T26 `APPROVED` | T27 |
| T30 | qa | QA | self-review | – | none (QA checklist: `docs/qa/README.md`) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (ledger table `qa`) | T28, T29 |
| T31 | qa | QA | hand-off | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T30 |

Notes (only decisions a skill template cannot show):

- N1 (tier and gates): Tier Full (L143, `feature-plan/SKILL.md:57`). DESIGN review r1 and PLAN review r1 ran as two records
  on `7a5685d4e3` (`docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r1.md`, `-plan-r1.md`); the next rounds keep
  the Full order: DESIGN approved before the PLAN round closes (flow §2). PRD row: `ready / ARC` now; `designed / ARC`
  after DESIGN `APPROVED`; `designed / USER` when the start bundle is asked; `qa / QA` in T24.
- N2 (migration): one migration `20261224120000_po_allocation_cancel_unit`, one transaction
  ([data.md](../modules/purchase/po-cancel-allocation-unit/data.md#migration-notes)).
  - Column and backfill: `ADD COLUMN cancelled_line_qty numeric(18,2) NOT NULL DEFAULT 0`; `UPDATE ... SET
    cancelled_line_qty = cancelled_qty`; CHECK `po_work_order_allocations_cancelled_line_check` (`>= 0`).
  - Audit table: `CREATE TABLE po_allocation_cancel_repairs` (no FK, unique `allocation_id`, CHECK old and new `>= 0`,
    indexes on `po_item_id` and `work_order_id`).
  - Repair: the eligible rows (ratio other than 1, `cancelled_line_qty > 0`) `FOR UPDATE`; exact value
    `cancelled_line_qty × n / d`; `RAISE EXCEPTION` with the ids when any value is above `allocated_qty`; else the new
    `cancelled_qty` by BR4 where it differs, one audit row per changed row, `RAISE NOTICE` with the eligible and changed counts.
  - Order: after `20261223100000_qc_internal_delivery_note_repair` (so after `20261214140000_po_qc_item_key`), before
    `20261230000000` (Recommendation). L138: after a merge of `staging`, rename when needed and keep both bounds.
  - Tests: T13. Rehearsal: T23; the dump source is PENDING (the user provides it).
  - Runbook: stop the API and the worker; `migrate deploy`; on failure nothing changed: keep them stopped, fix, run again
    (the old API restarts only when the release is called off); on success deploy the new API, worker, and web together,
    then open the traffic.
- N3 (held-lock tests, L381, L475): each race test holds the PO row with a blocker connection, starts the real requests
  (`PATCH .../cancel` and `PATCH .../amend` through `app.request`), and proves each wait through `pg_blocking_pids`
  before it releases the blocker (pattern `po.wo-locks.test.ts:72-90`), never a sleep. Each loser writes nothing (every
  stored row and the version read back). All three sit in T12 (`po.cancel-locks.test.ts`).
  - R1 (AB7, cancel first, the PO stays amendable): the blocker holds the PO row; the cancel starts and is blocked; the amend
    with the same `expected_version` starts and is blocked; the blocker releases; the cancel commits; the amend answers 409.
  - R2 (AB7, cancel first, the cancel ends the PO `CANCELLED`): the same steps; the amend answers 422 (its status check runs
    first, `amend.service.ts:138-148`).
  - R3 (AB7, amend first): the blocker holds the PO row; the amend starts and is blocked; the cancel with the same
    `expected_version` starts and is blocked; the blocker releases; the amend commits; the cancel answers 409.
- N4 (tests that assert a changed read value, L174, L420): T12 lists and updates each API test that asserts the allocation
  `cancelled_qty` or `active_qty` on a line with a ratio other than 1, or calls the cancel with a split that a close now
  derives or that BR13 now refuses: `po.service.test.ts`, `po.cancel-incoming.test.ts` (Open 100 with an Incoming of 60:
  the cancel of 40 is now a partial cancel, `:15-27`), `po.coverage.test.ts`, `po.wo-locks.test.ts`,
  `amend.item-line.test.ts`, `rm-open-po.monthly.test.ts`, `tracking.batch.test.ts`, `incoming.coverage.test.ts`, and the
  fixtures `po-item-qc.fixture.ts`, `candidates/prodev-source.fixture.ts` (grep first, L137). T17 lists the web tests:
  `po-actions.test.tsx`, `po-editor.wo-single-approval.test.tsx`, `po-editor.wo-single-approval.integration.test.tsx`,
  `form/po-editor-date.test.tsx`, `po.service.test.ts`, `use.po-command.test.tsx`, `po-detail.test.tsx`. The ledger row of
  each task names each changed test and why.
- N10 (PLAN review r25 TRANSFERRED findings): P1-R25-F1, P3-R25-F1, P4-R25-F1 → RB1 (flow.md → Close storage rule, AC13–AC15,
  G13–G15, cases C8–C10 of N17); P1-R25-F2, P3-R25-F3, P4-R25-F2 → the close body is the empty split and the bucket fill
  is a form display (AC8, cases C2 and C3, the unit mutation on C3); P1-R25-F3, P4-R25-F4 → after a success the dialog
  closes, the per-allocation values are proven by T21, and the after-409 display is defined (ui.md, AC23, AC34, T17, T22);
  P1-R25-F4 → one `be` track owns `ALLOCATION_STABLE_ORDER` and `resolveDetail` (T8, T10); P3-R25-F2 → the capacity floor 0
  (RB2, AC21); P3-R25-F4 → G11 with plain `half_up2` shares is the mutation M14-6.
- N11 (DESIGN and PLAN review r1 findings, all ACCEPTED, directions DA1–DA11):
  - D1-R1-F2, P1-R1-F1, P2-R1-F1 (DA1, Q-D9-1): BR13, AC26, `cancel_room_qty` (T5, T8), the close refusal (T10), the checkbox
    reason (T17), C11 (T21, T22).
  - D1-R1-F1, P1-R1-F2 (DA2): BR14, flow.md → walk skips a closed allocation, data.md → Readers, AC27–AC29, G5, G17, G18,
    M10-5, M14-11.
  - D1-R1-F4, P1-R1-F3 (DA3): the lock order change, its race, and the QC text are removed; flow.md → Lock order keeps the
    staging order; README SOP D12, D14.
  - D1-R1-F3, D1-R1-F8, P2-R1-F2, P2-R1-F3, P2-R1-F4, P2-R1-F5, P2-R1-F6 (DA4): sums in cents (AC32), the shared form schema,
    the page slot (AC34), the one reload owner and "Periksa Data" (AC23), the old API and the zero bucket (AC33), the manual
    remainder source (api.md), M17-x and M22-x on the code path of each RED value, the form expectation kept apart from the
    body (N17).
  - D1-R1-F5 (DA5): BR15, AC30, M9-8.
  - D1-R1-F6, D1-R1-F12, P1-R1-F9, P1-R1-F10, P1-R1-F16, P2-R1-F12, P2-R1-F13 (DA6): one migration (N2), AC25 values the old
    CHECK accepts, audit only changed rows, the counts with definitions (T23), negative manual lines repaired, the backfill
    and CHECK cases, the rollback after a write and its mutation M13-8, the SQL override for the one file, the draft delete
    proof through the application (T13, M13-9), the runbook failure path.
  - D1-R1-F7, P1-R1-F8 (DA7): BR10 precision, AC31, G19, M11-3 on `allocationCutCapacity`, M11-4.
  - D1-R1-F9, D1-R1-F13, P1-R1-F6, P1-R1-F7, P1-R1-F12, P2-R1-F9, P2-R1-F10, P2-R1-F11 (DA8): AC2, AC3, AC4, AC16, AC17, AB3,
    AB6 recomputed; flow.md wording `T ÷ 0.01` and the share-only claim; M9-2 at step 2; M14-9 on the partial 100 PCS only;
    M8-3 and M10-6 reverse the `id` tie-breaker; M11-5 exact without `ceil`; M10-4 on the derived split.
  - D1-R1-F10, P1-R1-F4, P1-R1-F11, P1-R1-F13, P2-R1-F8 (DA9): data.md → Readers and Writers; the ratio in the locked line
    projection (T8); one batch UPDATE and the read and write shape tests (T8, T9); the reservation readers after each case
    (T10, T21); the WO floor proof through the reservation reader (T12); every `resolveDetail` response (api.md).
  - D1-R1-F11, P1-R1-F5 (DA10): AB7 by each writer's own check order; R1–R3 with the real amend and `pg_blocking_pids` (N3).
  - D1-R1-F14, D1-R1-F15, P1-R1-F14, P1-R1-F15, P2-R1-F7, P2-R1-F14, P2-R1-F15, P2-R1-F16, P2-R1-F17 (DA11): the route order
    403 before 400 (flow.md, AB4); the Recommendation rule text left the README impact; Tier Full and the PRD steps (N1);
    launch groups with T10 split into T9–T12; the O7 baseline T25 before the CODE branch review T26 and QA after it; the
    fixed seed and the named normalized fields (T21); N18 scratch copies with the task tests; one ledger table per track and
    per review loop; QA evidence kinds (T28); the Ownership file list.
  - PS: the sweep result is in the ledger row of this revision.
- N12 (carry-over left at the source): the WO save test and its mutation M79-2 stay in Recommendation (`saveWorkOrder`
  still refuses a WO with allocations on staging); the floor proof here is the reservation reader (T12, T21). The draft
  delete proof of the source (M77-8) is kept through the staging draft delete (T13, M13-9).
- N17 (integration cases of T21 and T22, one PO each, item lines; reservation = the WO reservation after the case):
  1. C1 (AC1, partial): 3 ROLL at 100 PCS per ROLL, an allocation of 200 PCS, a manual part of 1 ROLL. Cancel 1 ROLL with
     `allocation_cancellations` [1]. Stored 1 and 100 PCS. Reservation 100 PCS.
  2. C2 (AC8, close): 2 ROLL at 100 PCS per ROLL, an allocation of 100 PCS, a manual part of 1 ROLL. Form: allocation 1,
     Manual 1. Body: the empty split of 2 ROLL. Stored 1 and 100 PCS. Reservation 0. AC22 resend → 409.
  3. C3 (AC8, partial): the line of C2 on a new PO. Cancel 1 ROLL with `allocation_cancellations` [1]. Stored 1 and 100 PCS.
  4. C4 (AC7 1): 3 ROLL at 1/3 kg per ROLL, an allocation of 1 kg. Step a: partial 2 → 2 and 0.67. Step b: close 1 (room 1;
     a conversion of `active_qty` 0.33 gives 0.99) → 3 and 1.00. Reservation 0.
  5. C5 (AC7 2): 3 units at 1/300 kg per unit, an allocation of 0.01 kg. Step a: partial 1 → 1 and 0.00. Step b: close 2
     (room 2) → 3 and 0.01.
  6. C6 (AC7 3, AC29): the line of C4. Step a: partial 2.99 → 2.99 and 1.00, closed. Step b: close 0.01 (room 0, form
     Manual 0.01, body the empty split) → the allocation stays 2.99 and 1.00, line `cancelled_qty` 3. Reservation 0.
  7. C7 (AC12, G11): 0.02 unit at 3/2 kg per unit, three allocations of 0.01 kg. Form: three buckets 0, Manual 0.02. Body:
     the empty split. Stored 0.01 kg each, `cancelled_line_qty` 0.01, 0.01, 0.00. Reservation 0.
  8. C8 (AC13): 0.02 unit at 10 kg per unit, allocations 0.03, 0.08, 0.09 kg, 0.01 unit received and counted. Close 0.01 →
     (0.01; 0.03), (0; 0), unchanged. Reservation 0.17 kg.
  9. C9 (AC14): 0.02 unit at 6 kg per unit, allocations 0.02, 0.05, 0.05 kg, 0.01 unit received and counted. Close 0.01 →
     (0.01; 0.02), (0; 0), unchanged. Reservation 0.10 kg.
  10. C10 (AC15): 0.02 unit at 5 kg per unit, allocations 0.01, 0.01, 0.04, 0.04 kg, 0.01 unit received and counted. Close
      0.01 → (0.01; 0.01), (0; 0.01), (0; 0), unchanged. Reservation 0.08 kg.
  11. C11 (AC26): 100 PCS at 1/1, an allocation of 100 PCS, an active Incoming of 60 PCS. Detail `open_qty` 100,
      `cancel_room_qty` 40. Step a: close 100 → 422 with the close message, no change. Step b: partial 40 on the allocation →
      stored 40 and 40. Reservation 60 PCS.
  12. C12 (AC32): 0.40 unit at 1/1, an allocation with room 0.10, a manual part of 0.30. Form: allocation 0.10, Manual 0.20.
      Body: `cancel_qty` 0.30, allocation [0.10], manual 0.20. Stored 0.10 and 0.10.
- N18 (mutation checks, L009, `docs/conventions/testing-policy.md:24-28`): a test written after the code proves that it can
  fail. Each mutation: GREEN first, one change, RED, the restore, GREEN again; the ledger table of the task's track records
  the four results.
  - Way (a), the scratch copy: a detached worktree under `/tmp/po-cancel-allocation-unit/mutation/<task>/` of a commit that
    already holds the task's new tests and fixtures (the task commit), or a copied SQL file read through
    `PO_CANCEL_UNIT_MIGRATION_SQL`. Required for the migration SQL (T13), for code of the other track, and for every
    integration task (T21, T22). An integration task never mutates on the branch.
  - Way (b), the plain edit and restore: only for the task's own new code or a helper of its own track (T8–T12, T14, T17),
    including the existing helpers `restInItemUnit` and `deleteDraft` that the `be` track owns.

| ID | Task | Rule or race | Way | Target: file, function | One change | RED assertion |
|---|---|---|---|---|---|---|
| M8-1 | T8 | BR5 | b | `purchase-order.shared.ts`, `deriveActiveLineQty` | round half up instead of `floor2` | AC7 (4) reads 1.52, not 1.51 |
| M8-2 | T8 | BR14 | b | `deriveActiveLineQty` | ignore the closed rule | AC7 (3) reads 0.01, not 0 |
| M8-3 | T8 | BR8 | b | `po.service.ts`, `ALLOCATION_STABLE_ORDER` | `id` descending as the tie-breaker | AC16: the detail lists the larger `id` first |
| M8-4 | T8 | BR13 | b | `resolveDetail`, `cancel_room_qty` | send `open_qty` | AC26: the detail gives 100, not 40 |
| M8-5 | T8 | D04 | b | `resolveDetail` | read the allocations per line in a loop | the query count of 3 lines differs from 1 line |
| M9-1 | T9 | BR3 | b | `applyPartialAllocationCancel` | compare the rounded value | AC4: the cancel of 0.03 passes and stores 1.00 |
| M9-2 | T9 | BR4 | b | `applyPartialAllocationCancel` | add the rounded step to the stored value | AC3: step 2 stores 1.34, not 1.33 |
| M9-3 | T9 | BR1 | b | `cancelPurchaseOrder` | store the unconverted total in `cancelled_qty` | AC1 stores 1, not 100 |
| M9-4 | T9 | BR14 | b | `applyPartialAllocationCancel` | skip the closed refusal | AC3: the cancel of 0.5 after step 3 passes |
| M9-5 | T9 | BR6 | b | the manual bound | remove the guard | AC10: the partial cancel with manual 50 passes |
| M9-6 | T9 | BR6 floor | b | the manual bound | remove the floor 0 | AC11: the partial allocation cancel of 100 PCS answers 422 |
| M9-7 | T9 | BR11 | b | `cancelPurchaseOrder` | status check before the version check | AC22 answers 422, not 409 |
| M9-8 | T9 | BR15 | b | `cancelPurchaseOrder` | remove the old PO check | AC30: the line `cancelled_qty` becomes 1 before the 404 |
| M9-9 | T9 | BR1 | b | `cancelPurchaseOrder` | read the ratio from the unit master | AC35 stores 50, not 100 |
| M9-10 | T9 | D09 | b | `cancelPurchaseOrder`, allocation write | one UPDATE per allocation | the write shape test counts 3 UPDATEs for 3 allocations |
| M10-1 | T10 | BR13 | b | `cancelPurchaseOrder` | remove the close refusal | AC26: the answer has the room message, not the close message |
| M10-2 | T10 | RB1 | b | `planCloseAllocationSplit` | the partly filled share by `half_up2` | AC13: a2 stores 0.01 line unit and its exact value 0.10 kg is above 0.08 kg |
| M10-3 | T10 | RB1 | b | `planCloseAllocationSplit` | plain largest remainder over all fills (the r25 walk) | AC14 a2 and AC15 a3 exceed the exact bound |
| M10-4 | T10 | BR7 | b | `planCloseAllocationSplit` | apply the `active_line_qty` bound to each derived share | AC12 answers 422: zero capacity cannot hold 0.02 |
| M10-5 | T10 | BR14 | b | `planCloseAllocationSplit` | walk closed allocations with `e` from `cancelled_line_qty` | AC27: the second close leaves a4 at (0; 0); AC28: a3 is charged again |
| M10-6 | T10 | BR8 | b | `cancelPurchaseOrder`, allocation read | `id` descending as the tie-breaker | AC16: the larger `id` takes the 100 PCS |
| M10-7 | T10 | BR9 | b | `assertCancellationDistribution` | accept the empty split on a partial cancel | AC17 (iii) passes |
| M10-8 | T10 | BR9 | b | `cancelPurchaseOrder` | use the body split on a close | AC17 (ii): the later WO takes the 100 PCS |
| M11-1 | T11 | BR10 | b | `planAmendLineQuantity` | the old manual formula | AC18: the stored manual part and `allocated_qty` differ |
| M11-2 | T11 | BR10 | b | `allocationCutCapacity` | use the stored `cancelled_qty` only | AC19: the newer allocation drops to 0.01 kg |
| M11-3 | T11 | RB2 | b | `allocationCutCapacity` | drop the `max(0, …)` | AC21 helper: a closed allocation has capacity −0.01, not 0 |
| M11-4 | T11 | BR10 | b | `restInItemUnit` | skip the precision check | AC31 (1) passes or writes |
| M11-5 | T11 | BR10 | b | `allocationCutCapacity` | the exact cancel without `ceil` | AC20 passes: capacity 3 × 0.005 = 0.015 kg holds the cut 0.01 kg |
| M12-1 | T12 | R3 | b | `cancelPurchaseOrder` | read the version before `lockPurchaseOrder` | R3: the cancel commits instead of 409 |
| M12-2 | T12 | R1 | b | `amend.service.ts` | read the version before the PO lock | R1: the amend commits instead of 409 |
| M12-3 | T12 | BR1 | b | `fetchReservedByWorkOrder` | subtract `cancelled_line_qty` instead of `cancelled_qty` | AC1: the reservation is 199, not 100 |
| M13-1 | T13 | BR12 | a | migration copy | skip the ratio conversion | AC24: 1, not 100.00 |
| M13-2 | T13 | BR12 | a | migration copy | compare after the rounding | AC25: the 1001/1000 case passes |
| M13-3 | T13 | BR12 | a | migration copy | no raise, `LEAST(…, allocated_qty)` | AC25: no raise |
| M13-4 | T13 | BR12 | a | migration copy | audit every eligible row | AC24: 2 audit rows, not 1 |
| M13-5 | T13 | BR12 | a | migration copy | skip the backfill | the line without a ratio has `cancelled_line_qty` 0, not 5 |
| M13-6 | T13 | D13 | a | migration copy | drop the new CHECK | the negative `cancelled_line_qty` is accepted |
| M13-7 | T13 | D11 | a | migration copy | add an FK on `allocation_id` with cascade | the audit row is gone after the draft delete |
| M13-8 | T13 | BR12 | a | migration copy | `COMMIT; BEGIN;` after the backfill, with the injected failure at the end | the column stays after the failure |
| M13-9 | T13 | D11 | b | `deleted-draft.service.ts`, `deleteDraft` | also delete the audit rows of the allocations | the audit row is gone |
| M14-1 | T14 | BR4 | b | `applyPartialAllocationCancel` | truncate instead of half up | G2 step 1 is 0.66 |
| M14-2 | T14 | BR4 | b | `applyPartialAllocationCancel` | add the rounded step | G2 step 2 is 1.34 |
| M14-3 | T14 | BR3 | b | `applyPartialAllocationCancel` | refuse on the rounded value | G16: 0.03 passes |
| M14-4 | T14 | BR6 | b | the manual bound | no bound | G9 passes |
| M14-5 | T14 | BR10 | b | `allocationCutCapacity` | the exact cancel without `ceil` | G10 passes |
| M14-6 | T14 | BR7 | b | `planCloseAllocationSplit` | plain `half_up2` shares (P3-R25-F4) | G11 sum 0.03, not 0.02 |
| M14-7 | T14 | BR7 | b | `planCloseAllocationSplit` | the rounded bound on the derived split | G11 refused |
| M14-8 | T14 | RB1 | b | `planCloseAllocationSplit` | the partly filled share by `half_up2` | G13, G14, G15 exceed the exact bound |
| M14-9 | T14 | BR6 floor | b | the manual bound | no floor | G12: only the partial 100 PCS is refused; the close of 150 PCS stays accepted (control) |
| M14-10 | T14 | BR5 | b | `deriveActiveLineQty` | half up | G8 1.52 |
| M14-11 | T14 | BR14 | b | `planCloseAllocationSplit` | walk closed allocations | G17 and G18 differ |
| M14-12 | T14 | BR10 | b | `restInItemUnit` | skip the precision check | G19 passes |
| M17-1 | T17 | BR5 | b | the room function of the dialog | `half_up2(active_qty × d / n)` | AC9: the label and the checkbox split show 0.99 and 3 |
| M17-2 | T17 | BR9 | b | the submit | keep zero entries | AC33: the shared schema blocks the submit, so the expected `apiFetch` call is missing |
| M17-3 | T17 | BR9 | b | the submit | the close on the manual bucket | AC12: body `manual_cancel_qty` 0.02 |
| M17-4 | T17 | BR9 | b | the bucket sum | `number` addition | AC32: the total is 0.30000000000000004 and the submit fails |
| M17-5 | T17 | BR13 | b | "Batalkan sisa" | ignore `cancel_room_qty` | AC26: the checkbox is on |
| M17-6 | T17 | DS-M07 | b | `po.service.ts`, `cancelPurchaseOrder` | drop `throwOnUnknownOutcome` | AC23: an error shows, not the uncertain state |
| M17-7 | T17 | AC34 | b | `po-detail.tsx` | the cancel dialog does not claim the slot | AC34: the page swaps to the summary while the dialog is open |
| M17-8 | T17 | BR11 | b | `use.po-command.ts`, cancel refresh | skip the refresh after 409 | AC23: no GET of the detail; the old values stay |
| M17-9 | T17 | BR11 | b | `cancel-dialog.tsx`, `PoConflictNotice` button | do not run the refresh | AC23: the notice stays and the values are old |
| M21-1 | T21 | BR1 | a | `cancelPurchaseOrder` | read the allocation bucket in the item unit | C3 stores 1, not 100 PCS |
| M21-2 | T21 | BR11 | a | `cancelPurchaseOrder` | status check before the version check | AC22 on C2 answers 422 |
| M21-3 | T21 | BR7 | a | `planCloseAllocationSplit` | the `active_line_qty` bound on the derived split | C7 answers 422 |
| M21-4 | T21 | RB1 | a | `planCloseAllocationSplit` | the partly filled share by the plain largest remainder | C8: a2 exceeds the exact bound (422 or the stored values differ) |
| M21-5 | T21 | BR13 | a | `cancelPurchaseOrder` | remove the close refusal | C11 step a: the message differs |
| M21-6 | T21 | BR1 | a | `fetchReservedByWorkOrder` | subtract `cancelled_line_qty` | C1: the reservation is 199 PCS |
| M22-1 | T22 | BR5 | a | the room function of the dialog | `half_up2(active_qty × d / n)` | C4 step b renders 0.99; C5 step b renders 3 |
| M22-2 | T22 | BR1 | a | `cancel-dialog.tsx` | the bucket in the item unit | C3 body holds 100 |
| M22-3 | T22 | BR9 | a | `cancel-dialog.tsx` | the close on the manual bucket | C7 body `manual_cancel_qty` 0.02 |
| M22-4 | T22 | BR11 | a | `use.po-command.ts` | skip the refresh after 409 | C2 resend: no reload request |
| M22-5 | T22 | AC34 | a | `po-detail.tsx` | no slot claim | C2 resend: the dialog unmounts when the reload is `CANCELLED` |

## Coverage matrix

| ID | Tasks |
|---|---|
| BR1 | T9, T21 |
| BR2 | T5, T9 |
| BR3 | T9, T14 |
| BR4 | T9, T14 |
| BR5 | T5, T8, T17 |
| BR6 | T9, T14 |
| BR7 | T10, T14 |
| BR8 | T8, T10 |
| BR9 | T10, T17 |
| BR10 | T11, T14 |
| BR11 | T9, T12, T17 |
| BR12 | T5, T13, T23 |
| BR13 | T5, T8, T10, T17 |
| BR14 | T8, T9, T10, T11 |
| BR15 | T9 |
| AC1 | T9, T14 (G1), T21 (C1) |
| AC2 | T9 |
| AC3 | T9, T14 (G2) |
| AC4 | T9, T14 (G16) |
| AC5 | T8, T14 (G6) |
| AC6 | T14 (G7) |
| AC7 | T8, T9, T14 (G3, G4, G5, G8), T21 (C4–C6) |
| AC8 | T10, T17, T21 (C2, C3), T22 |
| AC9 | T17, T22 |
| AC10 | T9, T10, T14 (G9) |
| AC11 | T9, T10, T14 (G12) |
| AC12 | T10, T14 (G11), T17, T21 (C7), T22 |
| AC13 | T10, T14 (G15), T21 (C8), T22 |
| AC14 | T10, T14 (G13), T21 (C9) |
| AC15 | T10, T14 (G14), T21 (C10), T22 |
| AC16 | T8, T10 |
| AC17 | T10 |
| AC18 | T11 |
| AC19 | T11 |
| AC20 | T11, T14 (G10) |
| AC21 | T11 |
| AC22 | T9, T21 (C2) |
| AC23 | T17, T22 |
| AC24 | T13, T23 |
| AC25 | T13 |
| AC26 | T8, T10, T17, T21 (C11), T22 |
| AC27 | T10, T14 (G17) |
| AC28 | T10, T14 (G18) |
| AC29 | T10, T21 (C6) |
| AC30 | T9 |
| AC31 | T11, T14 (G19) |
| AC32 | T17, T21 (C12), T22 |
| AC33 | T17 |
| AC34 | T17, T22 |
| AC35 | T9 |
| AB1–AB7 | T9 (AB1, AB2, AB4), T10 (AB3, AB6), T12 (AB7), T21 (AB5), T29 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder | `bugfix/po-cancel-allocation-unit` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261224120000_po_allocation_cancel_unit/`, `packages/shared/src/purchase/po/po.schema.ts` and its test, `apps/api/src/test/setup.ts` (T6), `apps/api/src/rpc.ts` (checked) | `apps/web/`, `apps/api/src/modules/` |
| be | BE holder | `bugfix/po-cancel-allocation-unit-be` | `apps/api/src/modules/application/purchase/po/`, `apps/api/src/modules/application/purchase/internal/`, the reader files that the T12 audit finds wrong (a ledger row names each), `apps/api/src/test/purchase/`, `apps/api/src/test/forecast/rm/` and `apps/api/src/test/qc/incoming/incoming.coverage.test.ts` (N4 tests only), `apps/api/src/test/migration/po-allocation-cancel-unit.migration.test.ts`, `apps/api/src/test/golden/po-cancel-allocation-unit.*`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (the name list only). One owner for `ALLOCATION_STABLE_ORDER` and `resolveDetail` (P1-R25-F4) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE holder | `bugfix/po-cancel-allocation-unit-fe` | `apps/web/src/features/purchase/po/`, `apps/web/src/test/purchase/po/` | `apps/api/`, `packages/` |
| integration | BE holder (T21), FE holder (T22) | `bugfix/po-cancel-allocation-unit`, after T20 | three files: `apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts`, `po.cancel-dialog.fixture.json`, `po-cancel-dialog.seed.ts` (T21); one file: `apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx` (T22). Read only: `po-item-qc.fixture.ts` | production code |
| docs | ARC holder | `bugfix/po-cancel-allocation-unit` | `docs/modules/purchase/po-cancel-allocation-unit/`, `docs/prd/README.md`, `apps/api/docs/application/purchase/po/README.md` (one line), the plan ledger | `apps/*/src/`, `packages/` |
| qa | QA holder | `bugfix/po-cancel-allocation-unit`, after T27 | `docs/qa/2026-12-24-po-cancel-allocation-unit.md`, its review records, the ledger table `qa` | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: `PENDING` (start bundle: 1 = Full execution, 2 = Step-by-step)
- Transport: `orca`
- Orchestrator: the coordinator session of this branch
- Doc author: `claude:opus`
- Doc reviewer: `codex:gpt-6.2-sol` via cli, `CODEX_HOME=~/.codex` (L655), effort high, parallel slices
- Main executor (contract): `claude:opus` (user 2026-12-24; Sonnet blocked until 2026-12-26 10:00 UTC)
- Parallel executors: `be = claude:opus; fe = claude:opus`
- Per-position fields: `SA executor = claude:opus; Contract executor = claude:opus; be run shape = launch groups G-be-1 to G-be-7; fe run shape = G-fe-1; Code reviewer (branch) = codex:gpt-6.2-sol; QA final reviewer = PENDING`
- Code reviewer: `codex:gpt-6.2-sol` via cli, `CODEX_HOME=~/.codex`, effort high, parallel slices
- Review cap: `PENDING`
- Finish: `PENDING`
- GitHub tracking: `no`
- Team mode: `team`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-24-po-cancel-allocation-unit.md`
- Golden fixture approval: `PENDING` (start bundle: `approved_by`, `approved_on`, `change_reason` for G1–G19; PR label `golden-fixture-approved`)
- Merge order: this branch into `staging` before `feature/recommendation-approval-v3` (user 2026-12-24)
- Contract SHA: `PENDING` (T5)
- Fork SHA (track worktrees start here): `PENDING` (= Contract SHA after T6)
- Base commit: `72f15a9da9`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port): `PENDING` (orchestrator; flow §6.4)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7. One table per track and per review loop (L479). The orchestrator owns
this table and the review tables; each track appends only to its own table.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | 72f15a9da9 → 23508e8298 | read README BR1–BR12 against AC1–AC25 and ui.md Elements | 0 | Every BR has an AC; every AC has a negative or boundary case (AC2, AC4, AC12, AC17, AC20, AC22, AC25); every ui.md element names its source field and endpoint |
| launch | docs (T1–T4, plan) | claude:opus | 72f15a9da9 → 7a5685d4e3 | docs phase D9, Orca task_b72bb49059d2 | 0 | module docs folder, plan, PRD row; r25 N10 |
| launch | review r1 fixes | claude:opus | a4319355c6 → 9e4784c872 (module docs) + the plan commit of this row | Orca task_a64130626e98; directions DA1–DA11, PS | 0 | N11 maps every r1 finding; PS sweep: BR1–BR15 and AC1–AC35 each map to a task (Coverage matrix); every r1 finding id appears in N11 |

### Ledger review-design

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN | r1 | codex:gpt-6.2-sol | 7a5685d4e3 → a4319355c6 | DESIGN review, slice D1, effort high | REVISE; high 2, medium 10, low 3 (15 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r1.md` |

### Ledger review-plan

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-PLAN | r1 | codex:gpt-6.2-sol | 7a5685d4e3 → a4319355c6 | PLAN review, slices P1, P2, effort high | REVISE; high 5, medium 26, low 2 (33 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-plan-r1.md` |

### Ledger be

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### Ledger fe

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### Ledger integration

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### Ledger review-code-be

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### Ledger review-code-fe

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### Ledger verify

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### Ledger review-code-branch

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### Ledger qa

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
