# Plan: PO cancel allocation unit

Date: 2026-12-24 · Branch: `bugfix/po-cancel-allocation-unit` (flow §2.0, from `staging` `72f15a9da9`) · Tier: Full (L143: an escalated bugfix that touches `apps/api` and `apps/web`; see N1)
Modules: [purchase/po-cancel-allocation-unit](../modules/purchase/po-cancel-allocation-unit/README.md)

## Change brief

- What changes: the PO cancel stores the allocation `cancelled_qty` in the item unit (BR1–BR4). Each allocation keeps a
  running line-unit total `cancelled_line_qty`. A close (the whole `open_qty`) is allowed only without an active Incoming
  and an uncounted receipt (BR13) and derives its split on the server with RA1 + RB1 (BR7). A closed allocation takes no
  later cancel or cut (BR14). The PO detail gives `active_line_qty` and `cancel_room_qty` in the PO-level map
  `cancel_capacity` (BR5, BR13; H06, L034). The cancel refuses a stale-tab body without the marker `cancel_unit` (BR16),
  checks the version before the status (BR11), and refuses an old PO before any write (BR15). The amend cut respects the exact cancel
  (BR10). One data-preserving migration with its own transaction adds the column and repairs the old rows (BR12). The web
  cancel dialog fills its buckets in the line unit, adds them in cents, sends the empty split for a close, treats a missing
  cancel room as unknown, adopts DS-M07, and keeps its result on the page when the PO ends `CANCELLED`.
- Why: a cancel of 1 ROLL on a line of 100 PCS per ROLL stores 1, not 100 PCS, so the WO reservation is wrong
  ([README](../modules/purchase/po-cancel-allocation-unit/README.md#problem-and-impact)).
- Design inputs (full module folder, `feature-design`): [README](../modules/purchase/po-cancel-allocation-unit/README.md)
  (BR1–BR16, AC1–AC36, AB1–AB10, Codebase findings), [ui.md](../modules/purchase/po-cancel-allocation-unit/ui.md),
  [data.md](../modules/purchase/po-cancel-allocation-unit/data.md), [flow.md](../modules/purchase/po-cancel-allocation-unit/flow.md),
  [api.md](../modules/purchase/po-cancel-allocation-unit/api.md).
- Source: the D9 part of `feature/recommendation-approval-v3` at `7c685d9a01` (BR29, tasks T6, T7, T8, T15, T43, T44,
  T45, T46, T64, T79, T80, T81, T82, T92) and PLAN review r25 at `c45411937c` (N10). Review r1 of this branch (N11) added
  Q-D9-1 (user), BR14 and the staging lock order (ARC), and BR15. Review r2 (N13) added no business rule. Review r3 (N14)
  added BR16 (ARC, the coordinator answer to the stale-tab gap, L544). Every
  Recommendation reference is removed: this plan runs on `staging` today.
- Merge order (user 2026-12-24): this branch merges into `staging` before `feature/recommendation-approval-v3`. That
  branch then rebases on it and drops its D9 tasks.
- Non-goals: an `idempotency_key` on the cancel (A30), a new endpoint or permission, any Recommendation rule
  (sign-off ids, units, new-flow allocations, `work_order_priority`), a change of a stored manual part (Q-R23b), a change
  of the PO lock order (Recommendation T32 owns it).
- Contract: the lock holds the Prisma schema, the one migration (column, backfill, CHECK, audit table, repair, N2), the
  optional PO-level response map `cancel_capacity` (no key in a `.strict()` object), the optional request marker
  `cancellations[].cancel_unit`, the export of `PurchaseOrderCancellationSchema` with `PurchaseOrderCancellationDTO`, and
  the test setup change of T6 (one commit: contract SHA = Fork SHA).

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (merge, rehearsal, records) → QA (O7 baseline, CODE branch review coordination,
QA report). Team mode (`docs/team.md` `Mode: team`). In this run one holder holds every position.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop recorded; SA hand-off note with the self-review (ARC copies it as the `self-review SA` row) | ARC (Mikael) |
| ARC | Mikael | T4–T7, T20, T23–T25 | Start bundle approved, `self-review ARC` row, PRD `planned / ARC`; one contract SHA (= Fork SHA) with `packages/shared gate` green and PRD `contract-locked / BE, FE`; merge SHA and PRD `built / ARC`; rehearsal counts and the recovery run; records commit with the Postman check and PRD `qa / QA` | BE (Mikael), FE (Mikael); after T25: QA (Mikael) |
| BE | Mikael | T8–T16, T21 | `be` tasks and their mutation checkpoints in the ledger table `be`, affected tests and API typecheck green, security evidence PASS, track checkpoint `succeeded` (O6), track CODE review `APPROVED`, track branch READY | ARC (Mikael) |
| FE | Mikael | T17–T19, T22 | `fe` tasks and their mutation checkpoints in the ledger table `fe`, affected tests and web typecheck green, security evidence PASS, track checkpoint `succeeded` (O6), track CODE review `APPROVED`, track branch READY | ARC (Mikael) |
| QA | Mikael | T26–T31 | O7 baseline green (T26) with the newest `Re-review:` line of each evidence file matching the integration head (older lines are history, DE4, DF1); CODE branch review `APPROVED`; QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs in T26 (O7 baseline, in the QA session, after the ARC records
hand-off and before the CODE branch review) and again in `branch-finish` §2 only when a later commit changes code
(`docs/team.md:385`, `orchestrator/SKILL.md:181-190`).

## Launch groups (O6)

One large backend task per launch. Each group ends with its Verification green, its task commit, its mutation checkpoint
(N18), and its ledger rows.

| Group | Tasks | Track | Checkpoint after |
|---|---|---|---|
| G-contract | T5 with T6 (one commit) | contract | T7 hand-off: one SHA for the contract lock, the hand-off, and the fork (O4, `docs/team.md` → Hand-offs) |
| G-be-1 | T8 | be | detail seam green, M8 rows |
| G-be-2 | T9 | be | partial cancel green, M9 rows |
| G-be-3 | T10 | be | close green, M10 rows |
| G-be-4 | T11 | be | amend green, M11 rows |
| G-be-5 | T12 | be | readers, leak filter, N4 tests, races green, M12 rows |
| G-be-6 | T13 | be | migration tests green, M13 rows |
| G-be-7 | T14 | be | golden green, M14 rows; then T15 (security checkpoint, disposition, continuation to `succeeded`), then T16 |
| G-fe-1 | T17 | fe (parallel with G-be-1…7 after T7) | dialog and page green, M17 rows; then T18 (security checkpoint, disposition, continuation to `succeeded`), then T19 |
| G-int | T21, then T22 | integration | after T20 merge; M21 and M22 rows after each commit |
| G-arc | T23, T24, T25 | ARC | records hand-off to QA |
| G-qa | T26, T27, then T28–T31 | QA | baseline green, CODE branch `APPROVED`, then the QA report |

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/po-cancel-allocation-unit/README.md` (BR, AC, abuse cases), `ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded (README → Ready, done before this plan) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`: every BR has an AC, every AC has a negative or boundary case, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note in README → Ready: the module docs commit, the self-review, next ARC (Mikael). SA stops | T2 |
| T4 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: `feature-plan/references/plan-checks.md`, every endpoint change has a consumer, every BR, AC, and AB has a task (Coverage matrix), every review finding has a note (N10, N11, N13, N14). After the user approves the start bundle: the start bundle approval commit (ARC) records the Execution mode and the golden approval in this plan and sets the PRD row to `planned / ARC` (`docs/prd/README.md:24-28`), before T5 | T3 |
| T5 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (`POWorkOrderAllocation` `:2371-2388` gains `cancelled_line_qty`; new model `POAllocationCancelRepair`), `apps/api/prisma/migrations/<D9 migration folder>/migration.sql` (planned `20261224120000_po_allocation_cancel_unit`; the one migration of N2, with its own `BEGIN;` and `COMMIT;`), `packages/shared/src/purchase/po/po.schema.ts` (`PurchaseOrderCancellationSchema` `:147-176`: `export` it with `export type PurchaseOrderCancellationDTO = z.infer<typeof PurchaseOrderCancellationSchema>` (r005, `packages/shared/scripts/conventions/r005-schema-dto.ts:75-101`), and add `cancel_unit: z.literal("LINE").optional()`; the new exported `CancelCapacitySchema` = `z.object({ room_qty: nonneg, allocations: z.record(z.string(), nonneg) }).strict()` with `export type CancelCapacityDTO = z.infer<typeof CancelCapacitySchema>` (R005; these two are the only new `*Schema` exports of T5, and each has its DTO, DD1); `ResponsePurchaseOrderSchema` `:592-641` gains `cancel_capacity: z.record(z.string(), CancelCapacitySchema).nullable().optional()` next to `item_quantities`; `PurchaseOrderItemResponseSchema` `:390-424` and its allocation object stay unchanged, H06, L034), `packages/shared/src/purchase/po/po.schema.test.ts`, `apps/api/src/test/setup.ts` (the T6 change, in this commit) | `backend-database`, `backend-module` | D11, D13, H06, H07, R28, R29, R30, BR2, BR5, BR12, BR13, BR16, L034, L544 | One contract-lock commit (L111). Two phases (`orchestrator` O4): the worker edits `schema.prisma`; the orchestrator runs `migrate dev --create-only`; the worker adds the hand-written SQL of N2 and the SQL is reviewed (the first statement `BEGIN;`, the last `COMMIT;`, no unintended `DROP`; the current CHECK read from `pg_constraint` first, L211, L548). The folder `<D9 migration folder>` (N2) sorts after `20261223100000_qc_internal_delivery_note_repair` and before `20261230000000` (`ls apps/api/prisma/migrations`). From `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; `migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy` on a database with seeded allocations; phase B check (O4): the `checksum` of the row `<D9 migration folder>` (the name read from the folder, N2) in `_prisma_migrations` of both databases equals the SHA-256 of the committed `migration.sql`; `bun run --cwd apps/api test:migration`. Then `bun test packages/shared/src/purchase/po/po.schema.test.ts` (fails first: a detail with `cancel_capacity` `{ "<slug>": { room_qty: 0, allocations: { "41": 0 } } }` keeps every value after the parse, also 0; a detail without the map, or with `null`, still parses; a negative `room_qty` or allocation value is refused; an extra key inside a capacity entry is refused; an item object with `cancel_room_qty` or `active_line_qty` is still refused (strict, unchanged); an allocation entry of `allocations[]` with `active_line_qty` still parses and the parsed entry has no `active_line_qty` key (a plain `z.object()` strips it, `po.schema.ts:412-422`, unchanged; never made strict, DE1, H06, L034); the exported cancellation schema parses the AC8 bodies with and without `cancel_unit: "LINE"` and refuses `cancel_unit: "ITEM"`; `PurchaseOrderCancellationDTO` and `CancelCapacityDTO` are exported. Old-parser compatibility (H06): the base parser is the new detail schema without the new key, because no other response key changes (checked with `git diff 72f15a9da9 -- packages/shared/src/purchase/po/po.schema.ts` before the commit). So `ResponsePurchaseOrderSchema.omit({ cancel_capacity: true })` parses a new detail with `cancel_capacity` and items, and its output has no `cancel_capacity`); `bun run --cwd packages/shared gate`; `bun scripts/check-parity.ts --strict`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (flow §6.2 step 4, L247). The tests of the migration are T13 (ARC cannot write them). Under `apps/api/src` this task writes only the ARC file `apps/api/src/test/setup.ts` of T6 (L338, `docs/team.md:368`). The T6 Verification runs before this commit. The PRD row moves to `contract-locked / BE, FE` in this commit. Its commit is the contract SHA, the hand-off SHA, and the Fork SHA (O4, P1-R3-F6) | T4 |
| T6 | contract | ARC | test setup (part of the T5 commit) | `apps/api/src/test/setup.ts` (`resetDatabase()`: delete `po_allocation_cancel_repairs` next to the allocations, `:88`), `apps/api/src/rpc.ts` (checked, changed only if the route types need it) | `backend-testing`, `backend-database` | D11, T02 | Done before the T5 commit and committed with it; no own commit. `bun run --cwd apps/api typecheck`; `bun run --cwd apps/api test src/test/purchase/po/po.service.test.ts` green (no fixture breaks on the new table). Owner of `setup.ts` is ARC (`docs/team.md:368`, flow §6.3) | T4 |
| T7 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: the one SHA of T5 (contract SHA = Fork SHA), next BE (Mikael) and FE (Mikael). Both track worktrees start from it. ARC stops until T16 and T19 | T5 |
| T8 | be | BE | service seam | `apps/api/src/modules/application/purchase/po/po.service.ts` (`resolveDetail` `:110-258`: the allocation include `:128-139`, the PO-level map `cancel_capacity` built from the lines (`room_qty` from `arrivalRoomQty`, `allocations[work_order_id]` from `deriveActiveLineQty`), the module constant `ALLOCATION_STABLE_ORDER`), `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts` (`mapPurchaseOrderDetail` `:212-303`: the map at the PO level next to `item_quantities`, never on an item or allocation object, and its types), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (the exported pure function `deriveActiveLineQty`; `LockedPurchaseOrderItemRow` `:752-765` and `PURCHASE_ORDER_ITEM_COLUMNS` `:841-843` gain `item_unit_ratio_n` and `item_unit_ratio_d`), `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` (the allocation select `:320-322` and the input of `:350-355` only), `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts` (the allocation input type only), `apps/api/src/test/purchase/po/po.active-line-qty.test.ts` (new) | `backend-endpoint`, `backend-testing` | BR5, BR8, BR13, BR14, A31, A02, D04, H06, L034 | (1) `deriveActiveLineQty`: 0 for a closed allocation (BR14), else `max(0, floor2(allocated_qty × d / n) − cancelled_line_qty)` with the exact helpers (`quantityInItemUnit`, `compareRatio`, `parseRatio`), factor 1 without a ratio. (2) `ALLOCATION_STABLE_ORDER` = `created_at` asc, then `id` asc, in the include of `resolveDetail`. (3) `cancel_capacity[<item slug>].room_qty` = `arrivalRoomQty(coverage)`, or `ordered_qty − cancelled_qty` without a coverage row; `cancel_capacity[<item slug>].allocations[<work_order_id>]` = `deriveActiveLineQty`. Every response of `resolveDetail` carries the map (api.md → Contract changes). (4) The locked line projection carries the frozen ratio (P1-R1-F4). (5) The amend input gains `cancelled_line_qty`; no behavior change. `bun run --cwd apps/api test src/test/purchase/po/po.active-line-qty.test.ts` (fails first, each value read from `cancel_capacity` of the raw GET: AC7 (1), (2), (4) as read values; AC7 (3) reads `active_line_qty` 0 (closed); a ratio 1/1 line; AC16 order: two allocations with one `created_at` listed by `id` whatever the insert order; AC26 (1) `room_qty` 40 with an Incoming of 60; AC26 (2) `room_qty` 70 and `open_qty` 100 in the COUNT Incoming lot state of N17 C13 (`seedCountPo`, `seedCoverageWarehouse`, `arriveShipmentOf`, `receivePhysical` of `apps/api/src/test/qc/incoming/incoming.coverage.fixture.ts`, read only; the pattern of `incoming.coverage.test.ts:36-56`); the raw JSON of each item and allocation object has no `cancel_room_qty` or `active_line_qty` key, and the raw response parses with `ResponsePurchaseOrderSchema` (the strict item object, H06; the allocation entries strip a new key, so the raw JSON check is the guard for them, DE1); AC5 factor 1 as a unit test of `deriveActiveLineQty` (no readable PO has such a line, BR15); read shape: the detail of a PO with 1 line and with 3 lines runs the same number of queries (a Prisma query counter), D04); `bun run --cwd apps/api test src/test/purchase/po/amend/` (no behavior change); `bun run --cwd apps/api typecheck`. After the task commit: the M8 rows (N18) | T7 |
| T9 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts` (`cancelPurchaseOrder` `:1574-1791`), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (the exported pure function `applyPartialAllocationCancel`; the manual bound), `apps/api/src/test/purchase/po/po.cancel-allocation-unit.test.ts` (new) | `backend-endpoint`, `backend-database`, `backend-testing` | BR1–BR4, BR6, BR11, BR14, BR15, BR16, R28, G4, H06, D04, D09, S01, S05, L544 | Partial cancel: add the line-unit `cancel_qty` to `cancelled_line_qty`, convert exactly with the frozen ratio of the locked row (never the unit master), refuse a closed allocation (BR14), refuse above `allocated_qty` (BR3), store `half_up2` or `allocated_qty` when equal (BR4), in `applyPartialAllocationCancel` (a subject of T14). Manual bound with floor 0 (BR6). The check order of flow.md → Check order of the cancel (DC5, DD4): reason; `lockPurchaseOrder` (no PO 404); the category permission (403); the old PO check (BR15, 404); the BR16 marker (a cancellation with allocation entries and no `cancel_unit` → 422 with the reload message as one detail on the path `["root"]`; a cancellation without allocation entries passes); version before status (BR11, `:1585-1593`); all before any write. Writes: one batch `UPDATE ... FROM (VALUES ...)` of the allocations with both columns, parameters through `Prisma.sql` and `Prisma.join`, the UTC time (`:1709-1720`); no `await` in a loop. `bun run --cwd apps/api test src/test/purchase/po/po.cancel-allocation-unit.test.ts` (fails first: AC1 with the WO reservation 100 PCS through `fetchReservedByWorkOrder`; AC2; AC3 with the step-2 value 1.33 and the closed refusal; AC4; AC7 (1), (2), (3), (4) partial steps; AC10 partial; AC11 partial and manual parts; AC22; AC29 (2) (the closed refusal that only BR14 decides); AC30 (404 for the IMPORT holder, line `cancelled_qty` and version unchanged); AC35 (the master changes to 50, the cancel stores 100 PCS); AC36 through the route: (1) the old body on the AC1 line with an allocation entry of 1 and no marker → 422 with the reload message and exactly `details: [{ path: ["root"], message }]`, every stored row and the version read back; the old checkbox close on a copy of the AC8 line (`cancel_qty` 2, one entry `min(100, 2) = 2`, `manual_cancel_qty` 0, no marker; the real body of `cancel-dialog.tsx:59-70`, `:150-160`, DE2) → the same 422 and `details`, every stored row and the version read back; (2) on a line of 2 ROLL without an allocation and with a manual part of 2 ROLL, the old manual-only partial cancel of 1 ROLL and then the old manual-only close of the last 1 ROLL (`manual_cancel_qty` 1, no entries, no marker) → 200 each, line `cancelled_qty` 1, then 2 (controls, green at the baseline too); (3) the new body with `cancel_unit: "LINE"` → 100 PCS; the BR16 check order: a body of a token of another category without the marker and with an allocation entry → 403, not 422 (the marker check runs after the category check; a control, green at the baseline, made RED by M9-15); the BR15 order (DE5): a holder of the IMPORT order permission sends an allocated body without the marker on an old IMPORT PO with an RM line → 404, not 422 (the old PO check runs before the marker; made RED by M9-17); the version order (DE5): an allocated body without the marker and with a stale `expected_version` on an item PO → 422 with the reload message and exactly `details: [{ path: ["root"], message }]`, not 409 (the marker runs before the version, flow.md → Check order of the cancel steps 7–9; made RED by M9-18); in both cases every stored row and the version read back unchanged; write shape: a cancel of 1 and of 3 allocations runs one allocation UPDATE (query counter)). Regressions, green on staging `72f15a9da9` and at the Fork SHA before the code change, and kept green (not fails-first, P2-R3-F7, DD4): AB4 with every valid body carrying `cancel_unit: "LINE"` (no token 401; a token without any order permission 403 for a valid and for an invalid body; a token with the order permission of another category 400 for an invalid body and 403 for a valid body, on an item IMPORT PO and on an old IMPORT PO with an RM line; each with every stored row and the version read back) and AB8 (a repeated `item_slug` and a repeated `work_order_id` answer 400 with the path of the shared schema and no change). Staging already gives these answers: it checks the category right after the lock and before any write (`po.service.ts:1583-1595`), and its plain cancellation object strips `cancel_unit`. Fails first: AC30 (the 404 without a write for the IMPORT holder; staging writes first, `:1695-1706`, `:1789-1791`); `bun run --cwd apps/api typecheck`. After the task commit: the M9 rows (N18) | T8 |
| T10 | be | BE | service | `apps/api/src/modules/application/purchase/po/po.service.ts` (`cancelPurchaseOrder`: the close branch, the BR13 check after the locks, the allocation read `:1600-1602` with `ALLOCATION_STABLE_ORDER`), `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (`assertCancellationDistribution` `:240-253`; the exported pure function `planCloseAllocationSplit`), `apps/api/src/test/purchase/po/po.cancel-close.test.ts` (new) | `backend-endpoint`, `backend-testing` | BR7, BR8, BR9, BR13, BR14, BR16, RA1, RB1, Q-D9-1 | Close: `cancel_qty` equal to `open_qty`. With `cancel_room_qty` below `open_qty`, 422 with the close message on `cancellations[i].cancel_qty` before any write (BR13); the room is read after the item and WO locks. Otherwise `planCloseAllocationSplit` implements flow.md → Close storage rule over the allocations that are not closed, in the stable order; a non-empty split must add up and is then ignored (BR9). `bun run --cwd apps/api test src/test/purchase/po/po.cancel-close.test.ts` (fails first: AC8 server half; AC10 close; AC11 close of 150 PCS; AC12; AC13; AC14; AC15; AC16 (charge and detail order); AC17 (i), (ii), (iii), each from the state before any cancel; AC26 (1) and (2) server half (close refused with the new close message of api.md, partial 40 stored, then the close of 60 after the Incoming is cancelled, or the close of 30 after QC counts the 30 PCS; AC26 (2) uses the COUNT Incoming lot state of N17 C13 through `seedCountPo`, `seedCoverageWarehouse`, `arriveShipmentOf`, `receivePhysical`, and `countLot(incomingSlug, MATCHES_SJ)` of `incoming.coverage.fixture.ts`, read only (`incoming.coverage.test.ts:36-88`), and asserts Open 100 and room 70 before the count, then Open 30 and room 30 before the final close); AC27 and AC28 with the second open line: both columns and the reservation of each allocation after the first close (0, 0, 0, 0.10 kg and 0, 0, 0, 0.03 kg), after the amend (unchanged), and after the second close (all 0); AC29 (1); after each other case the WO reservation through `fetchReservedByWorkOrder` equals the README value). AB10 API control through the route (`app.request`, DD3): on a copy of the AC8 line, a close of 2 ROLL with the empty split and no `cancel_unit` → 200, line `cancelled_qty` 2 ROLL, allocation `cancelled_qty` `1 × 100 = 100 PCS` with `cancelled_line_qty` 1, reservation 0 PCS (a control: green once the close lands in this task; M10-9 makes it RED); `bun run --cwd apps/api typecheck`. After the task commit: the M10 rows (N18) | T9 |
| T11 | be | BE | service | `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts` (`planAmendLineQuantity` `:148-186`, the exported helper `allocationCutCapacity`, the `ValidationError` instead of the generic `Error` of `:184`), `apps/api/src/test/purchase/po/amend/amend.utils-cancel-unit.test.ts` (new), `apps/api/src/test/purchase/po/amend/amend.cancel-unit.test.ts` (new) | `backend-endpoint`, `backend-testing` | BR10, BR14, RB2, PY3 | The manual part `manual − (cancelled − Σ cancelled_line_qty)`, floor 0; `allocationCutCapacity` = `max(0, allocated − max(cancelled, ceil_p(exact)))`, 0 for a closed allocation; the precision check of the rest stays (`restInItemUnit`, `:123-140`). `bun run --cwd apps/api test src/test/purchase/po/amend/` (fails first: AC18, AC19, AC20 (1) and (2) through `amendPurchaseOrder` with every stored row read back; AC20 (2) also on `allocationCutCapacity` (0 for each allocation) and on `planAmendLineQuantity` (422); AC21 on `allocationCutCapacity` (capacity 0 for each closed allocation) and on `planAmendLineQuantity`; AC31 (1) RM and (2) FG with no write on the refusal); `bun run --cwd apps/api typecheck`. After the task commit: the M11 rows (N18) | T10 |
| T12 | be | BE | audit, leak filter, races | the reader files of data.md → Readers (read first; a change only on a finding, one ledger row per reader), `apps/api/src/modules/application/purchase/po/deleted-draft/deleted-draft.service.ts` (`publicAuditSnapshot` `:18-23`: also remove the key `cancelled_line_qty`), `apps/api/src/test/purchase/po/po.cancel-locks.test.ts` (new), `apps/api/src/test/purchase/po/po.deleted-draft-cancel-unit.test.ts` (new), `apps/api/src/test/forecast/rm/rm-forecast.work-order.service.test.ts`, the tests of N4 | `backend-database`, `backend-testing` | BR1, BR11, BR13, BR14, D12, D14, H06, T07, L174, L475, L572 | Reader audit of `cancelled_qty`, `active_qty`, and `cancelled_line_qty` by CodeGraph at the task start: each reader of data.md → Readers is confirmed with its path and kind (compute or copy), and none derives `cancelled_qty` of a closed allocation from `cancelled_line_qty`. The WO floor proof on staging is the reservation reader `fetchReservedByWorkOrder` (`saveWorkOrder` still refuses a WO with allocations, `rm-forecast.service.ts:289-291`). The WO list reader `mapWorkOrderCoverage` (`rm-forecast.service.ts:553`, `:583-615`): after the cancel of 1 ROLL on an allocation of 200 PCS at ratio 100, `ordered_covered_qty` of the WO is 100 PCS; a closed allocation adds 0. Leak filter: the raw JSON of `GET /api/app/purchase/po/deleted-drafts/:id` for a deleted draft has no key `cancelled_line_qty` at any depth, while the stored snapshot holds it; an audit row stored without the key reads the same. The tests of N4 are updated with one ledger row each. The races R1–R4 of N3, with the W2 link to the PO lock and the R4 insert inside the blocker transaction. `bun run --cwd apps/api test src/test/purchase/po/ src/test/purchase/tracking/ src/test/forecast/rm/ src/test/qc/incoming/incoming.coverage.test.ts`; `bun run --cwd apps/api typecheck`. After the task commit: the M12 rows (N18) | T11 |
| T13 | be | BE | migration test | `apps/api/src/test/migration/po-allocation-cancel-unit.migration.test.ts` (new), `apps/api/src/test/purchase/po/po.cancel-repair-audit.test.ts` (new) | `backend-database`, `backend-testing` | BR12, D03, D11, D13, H07 | The migration test runs on a disposable database. It applies every migration folder that sorts before `<D9 migration folder>` (the predecessor cutoff, read from the folder name in the checkout under test, N2), inserts the fixture rows (legal under the old CHECK, `20260811160000_purchase_po_open_plan1/migration.sql:270-272`), then runs the real SQL file as one simple query with no transaction from the harness: the file holds its own `BEGIN;` and `COMMIT;`. It reads the SQL from `PO_CANCEL_UNIT_MIGRATION_SQL` when set, else from the folder (N18 way (a)). It asserts: (1) structure: the first statement is `BEGIN;` and the last is `COMMIT;`. (2) The backfill (`cancelled_line_qty` = the old value on every row). (3) The new CHECK refuses a negative `cancelled_line_qty`. (4) AC24 (the conversion, the line without a ratio, the ratio 1/1 line, the 11/10 row unchanged with no audit row, the notice counts 2 eligible and 1 changed). (5) AC25 (both raises with the allocation id; after each raise a second connection sees no column, no table, and no changed value). (6) Rollback after a write: a copy with an injected failure after the repair UPDATE and the audit insert, before `COMMIT;`; a second connection then sees no column, no table, and the old values. (7) The deploy path: a temporary migrations folder up to this migration with the injected copy; `bunx prisma migrate deploy` on a second disposable database exits non-zero; a new connection sees no change and exactly one failed row in `_prisma_migrations` for the folder name (`finished_at` and `rolled_back_at` null); `bunx prisma migrate resolve --rolled-back <D9 migration folder>` (N2: the folder name of the commit under test, read from the folder, never typed, DC7); the deploy of the real file then succeeds. (8) No FK: on the migrated disposable database, the statement of the draft delete (`DELETE FROM po_work_order_allocations` of one PO item) removes the allocation and keeps its audit row. (9) The order of `<D9 migration folder>`: after every other folder of the checkout except `20261230000000` and later (so after `20261214140000_po_qc_item_key`, `20261223100000_qc_internal_delivery_note_repair`, and any newer `staging` migration), and before `20261230000000`. The audit service test (on the migrated test database): a DRAFT PO allocation with an audit row; the draft delete through `deleted-draft.service.ts` removes the allocation and keeps the audit row (AC24 last clause, P1-R1-F10). `bun run --cwd apps/api test:migration`; `bun run --cwd apps/api test src/test/purchase/po/po.cancel-repair-audit.test.ts`; `bun run --cwd apps/api typecheck`. After the task commit: the M13 rows (N18) | T12 |
| T14 | be | BE | golden fixture | `apps/api/src/test/golden/po-cancel-allocation-unit.json` (new), `apps/api/src/test/golden/po-cancel-allocation-unit.golden.test.ts` (new), `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (the exact name list `:261-276` only) | `backend-testing` | BR3–BR7, BR10, BR14, T13 | Golden set by rule T13 and ADR 0019. `calculation`: the allocation cancel in the item unit; `rules_doc`: the module README; `inventory`: the literal tests of T8–T11. Subjects: `applyPartialAllocationCancel`, `planCloseAllocationSplit`, `deriveActiveLineQty`, the manual bound, `allocationCutCapacity`, and `planAmendLineQuantity`. Expected values come from the README by hand, never from the code. The case ids are the README ids (one map, used here, in the Coverage matrix, and in the start bundle approval): G1 AC1; G2 AC3 (the step values 0.67, 1.33, 2.00 given as explicit inputs); G3 AC7 (1); G4 AC7 (2); G5 AC7 (3), closed by rounding; G6 AC5; G7 AC6; G8 AC7 (4); G9 AC10; G10 AC20 (1); G11 AC12; G12 AC11; G13 AC14; G14 AC15; G15 AC13; G16 AC4; G17 AC27; G18 AC28; G19 AC31; G20 AC20 (2). Each case carries `approved_by`, `approved_on`, and `change_reason` from the start bundle (Execution Context → Golden fixture approval); the PR carries the label `golden-fixture-approved`. The name list gains the two file names in sorted order and stays an exact `toEqual`. `bun run --cwd apps/api test src/test/golden/po-cancel-allocation-unit.golden.test.ts src/test/arch/golden-fixtures.arch.test.ts`; `bun run --cwd apps/api typecheck`. After the task commit: the M14 rows (N18) | T11 |
| T15 | be | BE | self-review | `docs/reviews/2026-12-24-po-cancel-allocation-unit-be-security.md` (BE writes it), the ledger table `be` | `backend-security-review` | – | Affected tests and `bun run --cwd apps/api typecheck` green; the evidence file `docs/reviews/2026-12-24-po-cancel-allocation-unit-be-security.md` PASS (BSEC checks on Fork SHA..HEAD) with one `Re-review:` line per scanned head (the newest line is the active one that T26 compares; older lines are history, DE4); after the T14 commit, `bun run check:golden --head <T14 commit>` from the repo root green, and the ledger table `be` records that SHA, the base, and the exit; every M8–M14 row has its four results; ledger row `self-review BE`. Then the O6 track checkpoint (`orchestrator/SKILL.md:157-165`): the worker reports the checkpoint, the orchestrator records a disposition for each finding, and continuation launches run until the track task is `succeeded`; one ledger row `checkpoint be` with the disposition and the final state. No full gate here | T12, T13, T14 |
| T16 | be | BE | hand-off | the orchestrator writes `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-be-r<n>.md` and the ledger table `review-code-be`; BE writes only the hand-off message | none (hand-off) | – | Starts only after the T15 track state `succeeded`. Track branch `bugfix/po-cancel-allocation-unit-be` READY, not merged. The CODE review of the track (Codex, effort high, parallel slices) runs to `APPROVED`; each round is one row of the ledger table `review-code-be` and one record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-be-r<n>.md`. Next ARC (T20). BE stops | T15 |
| T17 | fe | FE | form and page | `apps/web/src/features/purchase/po/po.service.ts` (`cancelPurchaseOrder` `:231-236`: `throwOnUnknownOutcome: true`), `apps/web/src/features/purchase/po/use.po-command.ts` (a `cancel` kind: no key sent, A30; post-replay code `STALE_PURCHASE_ORDER_VERSION`; refresh of `purchasePoKeys.detail(slug)`), `apps/web/src/features/purchase/po/use.po.ts` (the old cancel mutation `:597-610` goes; its callers move), `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx` (and a sibling file to stay under 400 lines), `apps/web/src/features/purchase/po/components/actions/cancel-dialog.schema.ts` (new: the request-level form schema and the converter), `apps/web/src/features/purchase/po/components/po-detail.tsx` (the cancel dialog claims the page slot, `:207`, `:335`, `:361-364`), `apps/web/src/features/purchase/po/components/po-detail-page.tsx` (`:97`: the `cancel` kind maps to the permission `order`), `apps/web/src/features/purchase/po/components/po-detail-actions.tsx` (`:55`: the attempt kind accepts `cancel`), `apps/web/src/components/ui/mutation-outcome-notice.tsx` (read: reuse), reader audit of `cancelled_qty` and `active_qty`: `components/po-item-view-table.tsx`, `po-lines-table.tsx`, `actions/amend-form.ts`; tests `apps/web/src/test/purchase/po/po.service.test.ts`, `apps/web/src/test/purchase/po/po.service-outcome.test.ts` (new: the real `apiFetch` with a mocked `fetch`), `apps/web/src/test/purchase/po/cancel-stale-tab-error.test.ts` (new: the BR16 422 to the form root), `apps/web/src/test/purchase/po/use.po-command.test.tsx`, `apps/web/src/test/purchase/po/cancel-dialog.schema.test.ts` (new), `apps/web/src/test/purchase/po/components/cancel-dialog.test.tsx` (new), `apps/web/src/test/purchase/po/components/po-detail.test.tsx`, `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx`, and the tests of N4 | `frontend-forms`, `frontend-ui`, `frontend-testing` | BR5, BR9, BR11, BR13, BR14, BR16, DS-M07, FS12, FF01, FF02, FQ07, FQ08, R37, G2, G4, H06, L544 | The dialog and the page of ui.md. (1) The request-level form schema comes from the shared schemas: `reason` and `expected_version` keep their rules; each row extends `PurchaseOrderCancellationSchema` so that the line `cancel_qty` and each bucket may be 0; the converter drops each zero row and each zero allocation entry, sets `cancel_unit: "LINE"` on every row (BR16), then the request parses with the shared request schema. (2) The rooms come from the PO-level map: the line room is `cancel_capacity[<item slug>].room_qty`, the bucket room is `cancel_capacity[<item slug>].allocations[<work_order_id>]` (DC1); one room function feeds the label and `distributeAllocationFirst`; an allocation without its key gets no bucket. (3) Sums and compares in whole cents. (4) "Batalkan sisa" fills `open_qty`. It is off with the room-known text of ui.md when `cancel_room_qty` is below `open_qty`; the partial offer sentence shows only when `cancel_room_qty` is above 0 (DC6). It is hidden with the room-unknown text when the map or its line key is absent. A typed total above `cancel_room_qty` gets the room-known field message; with the room unknown, a total above `open_qty` gets the room-unknown field message "Qty pembatalan melebihi Open (<open_qty> <line unit>)"; both block the submit. (5) A close sends the empty split. (6) DS-M07 through the page command slot with the kind `cancel`; one 409 reload owner (the command refresh); the `PoConflictNotice` button and "Periksa Data" run it; the dialog keeps each sent line and shows a line with open 0 read-only. (7) The page keeps the active detail while the dialog holds the slot, and shows the cancelled summary after it closes; a confirmed cancel with a failed refresh shows "PO tersimpan. Data terbaru gagal dimuat.". `bun run --cwd apps/web test:logic src/test/purchase/po` (fails first: the form schema accepts one row at 0.5 and one row at 0, and the converter keeps only the first, with `cancel_unit: "LINE"`; the service test (mocked `apiFetch`) asserts the exact call: the relative path `/purchase/po/<slug>/cancel` (the service passes it through `BASE`, `po.service.ts:61`, and `lib/api.ts` adds `/api/app`), `method: "PATCH"`, the body, and `throwOnUnknownOutcome: true`, as `po.service.test.ts:401-410` does (DD7); `po.service-outcome.test.ts` runs the real `apiFetch` with a mocked `fetch` that answers 200 with broken JSON, asserts the fetched URL ends in `/api/app/purchase/po/<slug>/cancel`, and `cancelPurchaseOrder` rejects with `ApiOutcomeUnknownError`; the stale-tab message (DD2): `handleApiFormError` (`lib/utils/error.ts:67-95`) fed with an `ApiClientError` of status 422 and the exact BR16 body (`details: [{ path: ["root"], message: "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan." }]`) calls `setError("root", { type: "server", message })` and returns true, in `apps/web/src/test/purchase/po/cancel-stale-tab-error.test.ts` (new; the same mapping reaches the old dialog, which renders `root`, `cancel-dialog.tsx:211-222`); a lost answer gives the uncertain state; "Kirim Ulang" sends the original body; a 409 triggers one GET of the detail; the refresh failure reports `fresh: false`; FQ08 (`use-command-outcome.ts:238-256`): a first refusal (422) leaves the attempt editable; a resend that is lost again stays uncertain with the same body; a resend that gets an HTTP rejection (429, and a generic 422 without a field path) stays uncertain, keeps the attempt, and the next resend sends the same body; a scope change (another auth scope, the command identity of `use.po-command.ts:31,43`) while a resend is queued offline gives zero PATCH calls after the connection returns); `bun run --cwd apps/web test:ui src/test/purchase/po` (fails first: AC8 both paths with the form split and the body kept apart; AC9 rooms 1, 2, 0; AC12 empty split through both paths; AC23 with "Kirim Ulang" 409 and with "Periksa Data"; AC26 (1) checkbox off with the room-known text and its partial offer "sampai 40 PCS", AC26 (2) the same with "sampai 70 PCS", and no request for a total above the room; a line with room 0 shows the room-known text without the partial offer (DC6); AC32 `0.10 + 0.20` through both paths; AC33 (1) with the room-unknown field message "Qty pembatalan melebihi Open (10 <line unit>)", (2) with the room-0 text, and (3); AC36 web half: every sent cancellation holds `cancel_unit: "LINE"`, and the BR16 422 (detail path `["root"]`) shows the reload message in the form root of the dialog; AC34 through `PurchaseOrderDetailPage` with the query cache switching to `CANCELLED`, the success toast, and the refresh failure notice; "Buka Form" of the page reopens the cancel dialog only with the order permission of the PO category); `bun run --cwd apps/web typecheck`; visual: the cancel dialog, before and after. After the task commit: the M17 rows (N18) | T7 |
| T18 | fe | FE | self-review | `docs/reviews/2026-12-24-po-cancel-allocation-unit-fe-security.md` (FE writes it), the ledger table `fe` | `frontend-security-review` | – | Affected tests and `bun run --cwd apps/web typecheck` green; the evidence file `docs/reviews/2026-12-24-po-cancel-allocation-unit-fe-security.md` PASS with one `Re-review:` line per scanned head (the newest line is the active one that T26 compares; older lines are history, DE4); every M17 row has its four results; ledger row `self-review FE` in the table `fe`. Then the O6 track checkpoint: the worker reports the checkpoint, the orchestrator records a disposition for each finding, and continuation launches run until the track task is `succeeded`; one ledger row `checkpoint fe` with the disposition and the final state. No full gate here | T17 |
| T19 | fe | FE | hand-off | – | none (hand-off) | – | Starts only after the T18 track state `succeeded`. Track branch `bugfix/po-cancel-allocation-unit-fe` READY, not merged. The CODE review of the track (Codex, effort high, parallel slices) runs to `APPROVED`; each round is one row of the ledger table `review-code-fe` and one record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r<n>.md`. Next ARC (T20). FE stops | T18 |
| T20 | merge | ARC | merge | the two track branches → `bugfix/po-cancel-allocation-unit`, `docs/prd/README.md` (this row only) | none (merge) | – | Merge `be`, then `fe`, with `git merge --no-ff` and no `-m` (L409); the ledger tables stay apart (L479). After each merge: `bun run --cwd apps/api typecheck`; `bun run --cwd apps/web typecheck`. Then one ARC commit records the last track hand-off and sets the PRD row to `built / ARC` (`docs/prd/README.md:24-28`). Record the integration SHA | T16, T19 |
| T21 | integration | BE | integration test | `apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts` (new), `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json` (new, read by T22), `apps/api/src/test/purchase/po/po-cancel-dialog.seed.ts` (new: a seed with fixed identities, also for C13), `apps/api/docs/application/purchase/po/README.md` (one cross-link line to the module folder at `:46`; BE owns `apps/api/**`, `docs/team.md` first match, DD10); read only: `apps/api/src/test/purchase/po/po-item-qc.fixture.ts` (`seedItemReceipt` `:79` for the counted receipts of C8–C10, `seedItemAwaitingIncoming` `:107` for C11), `apps/api/src/test/qc/incoming/incoming.coverage.fixture.ts` (`seedCoverageWarehouse`, `arriveShipmentOf`, `receivePhysical`, `countLot`, `cleanupCoverage` for C13, on the PO of the T21 seed), `apps/api/src/test/qc/incoming/incoming.count-body.fixture.ts` (`MATCHES_SJ`), `packages/shared/src/purchase/po/po.schema.ts` | `backend-testing` | BR1–BR16 | The fixture file holds the cases of N17, one PO each. Each step holds the PO detail before, the form expectation (the room of each bucket and the split shown), the cancel body, the PATCH status, the PO detail after (or the error body), and the WO reservation after. The seed sets, for every case (C13 too, DD6), the PO slug and number, the supplier, item, and destination warehouse ids, slugs, and names, the line slugs, the line unit and its snapshot (`unit_id`, `rm_uom_snapshot`), the item unit, the ratio, the manual part (`manual_qty`, explicit, 0 when the allocation holds the whole line), the WO ids, and the versions; it never calls `seedItemOrderedPo` or `seedCountPo`, whose ids, names, and `KG` snapshot are random or fixed to other values (`po-item-qc.fixture.ts:43-66`, `tracking.fixture.ts:213-221`). The compare uses the raw JSON of the real GET and PATCH, with only these fields normalized: the receipt slug and number and each `receipts[].items[].slug` that the mapper sends (`purchase-order.mapper.shared.ts:306-318`), any QC identity that the seed helpers make random (the Incoming, shipment, lot, and the `seedCoverageWarehouse` warehouse slug and name), and every timestamp field; the relation of a receipt item to its line is checked through `po_item_slug`. Each raw allocation entry of the GET and of a 200 PATCH has no `cancelled_line_qty`, `active_line_qty`, or `cancel_room_qty` key; the rooms of the form expectation come from the raw `cancel_capacity`; each raw 200 response then parses with `ResponsePurchaseOrderSchema` (every stored example of the fixture file too). Every cancel body of the file holds `cancel_unit: "LINE"` on each cancellation. The C7 close step of the fixture file (its body and its "after" response) is the source of the Postman 200 example (T24). A 422 step (C11 step a, C13 step a) is a route proof only: it asserts the status, the error message and path, and the unchanged rows, and skips the detail schema parse. The test reads `cancelled_line_qty` and `cancelled_qty` from the database and the WO reservation through `fetchReservedByWorkOrder`, the Kandidat WO `remaining_qty`, and the WO list `ordered_covered_qty`. AC22 on case C2. A red test goes to the owner track as a fix dispatch (O7). `bun run --cwd apps/api test src/test/purchase/po/po.cancel-dialog.integration.test.ts`; `bun run --cwd apps/api typecheck`. After the task commit: the M21 rows, way (a) (N18) | T20 |
| T22 | integration | FE | integration test | `apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx` (new); read only: `apps/api/src/test/purchase/po/po.cancel-dialog.fixture.json` (read as a file, no import across the apps), `apps/web/src/features/purchase/po/components/actions/cancel-dialog.tsx`, `po-detail.tsx`, `po-detail-page.tsx` | `frontend-testing` | BR5, BR9, BR11, BR13, BR14 | For each step of N17: render `PurchaseOrderDetailPage` with the "before" response in the query cache and open the dialog. Drive both input paths: (1) the typed path on every step, with the bucket values of the form expectation; (2) in a separate render, the "Batalkan sisa" checkbox on each close step. Each path asserts the rendered rooms, the split in the form (from the form expectation), and, on a step whose body the form sends, that the `apiFetch` call of `cancelPurchaseOrder` holds exactly the file body. C11 and C13 step a: the checkbox is off with its reason, the typed total 100 shows the field message, and no PATCH call goes out; step b sends the partial body of the file. C12 asserts `0.10 + 0.20` = 0.30 in the body. After a 200 step, the query cache gets the "after" response and the screen that stays shows the result: on C8 the `PurchaseOrderLinesTable` row of the line has the "Dibatalkan" cell "0,01" and the "Open" cell "0" (`po-lines-table.tsx:99-100`, `formatQuantity` id-ID; no format change in T17, DC6), C7 shows the cancelled summary, and the success toast shows. C11 and C13 step a also assert the room-known text with its partial offer (40 PCS, 70 PCS). AC23 and AC34: the resend of C2 answers 409; the dialog reloads, shows the "after" values read-only, and the page keeps the active detail until the dialog closes, then shows the cancelled summary. `bun run --cwd apps/web test:ui src/test/purchase/po/po.cancel-dialog.integration.test.tsx`; `bun run --cwd apps/web typecheck`. After the task commit: the M22 rows, way (a) (N18) | T21 |
| T23 | docs | ARC | rehearsal | `/tmp/po-cancel-allocation-unit/rehearsal/` (scratch, never in the repo), the plan ledger | `backend-database` | BR6, BR12, D11 | On a clone of a production dump (read-only for production; the server stays untouched), with the item release 1 migrations applied. (1) The recovery run with the final folder name of the merged branch (DC7): a copy of the migrations folder with the injected failure of T13 (6); `migrate deploy` fails; the failed-entry check and the rollback check of data.md → Migration notes 6.3.1 and 6.3.2 (a different state stops the task, 6.3.3); `migrate resolve --rolled-back <D9 migration folder>` (N2); then (2) the real `migrate deploy`. Record in the ledger, each with its definition: the eligible rows (ratio other than 1, `cancelled_line_qty > 0`), the changed rows, the audit rows (must equal the changed rows), the sum of the allocation `cancelled_qty` before and after, the allocations with `cancelled_qty` above `allocated_qty` (must be 0), and the lines with a negative manual part (`manual_qty − (cancelled_qty − Σ cancelled_line_qty) < 0`, Q-R23b): count, and list each PO slug and line. That list is a read-only report: its allocations are repaired like the others, and no manual part changes. A raise stops the task and goes to the user. `bun run --cwd apps/api test:migration` green on the merged branch | T22 |
| T24 | docs | ARC | records | `docs/modules/purchase/po-cancel-allocation-unit/` (status `implemented`), `docs/prd/README.md` (the row of this fix: `qa`, Next `QA`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (the "Cancel PO" entry only; ARC owns `apps/api/docs/postman/**`, `docs/team.md`) | `module-documentation` | – | Links resolve, also the cross-link line that BE added in T21 to `apps/api/docs/application/purchase/po/README.md:46` (BE work, DD10); every BR and AC status `implemented`; the PRD row `qa / QA` in this commit; the "Cancel PO" entry (updated in the design, api.md → Postman) matches the final code: integer `expected_version`, `cancel_unit: "LINE"`, a partial body in the line unit, the close with the empty split, the 200 and 422 examples. The request body and the 200 body of that example come from the same C7 close step of `po.cancel-dialog.fixture.json` (its cancel body with `cancel_qty` 0.02, and its "after" response with the normalized fields filled with sample values), so the amounts and quantities of the pair match (P2-R4-F8, P1-R4-F5). A scratch script under `/tmp/po-cancel-allocation-unit/postman/` parses the `data` of every stored 200 example with `ResponsePurchaseOrderSchema` (exit 0); `bun run --cwd apps/api postman:validate`; committed before the QA hand-off | T23 |
| T25 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message after the records commit: the records SHA, the rehearsal counts, next QA (Mikael) for the O7 baseline, the CODE branch review coordination, and the QA report. ARC stops | T24 |
| T26 | verify | QA | O7 baseline | – | `backend-verify`, `frontend-verify` | O7 | In the QA session, on the records commit: `bun run check:bun`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`; `bun run --cwd packages/shared gate`; `bun run --cwd apps/api test`; `bun run --cwd apps/api test:migration`; `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`; `bun run --cwd apps/web test:ui`; `bun scripts/check-parity.ts --strict`; `git fetch origin main staging`; `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD`. Then match the scan output with the newest `Re-review:` line of each of the `be` and `fe` security evidence files by the code scope, not by the head SHA (DD8, DE4). The older `Re-review:` lines of a file are history: T26 never compares them, and they never start an update. For each file, run `git diff --stat <head of its newest line> HEAD -- apps packages`. An empty diff and the same findings keep the evidence: the line matches, and no update runs. A non-empty diff on code, or a different finding, sends an evidence update to the owner track. The orchestrator merges the owner's evidence commit into `bugfix/po-cancel-allocation-unit` with `git merge --no-ff` (no `-m`, L409), records the scan SHA and the merge commit SHA in the ledger table `verify`, and runs the scan again. A merge that adds only an evidence file changes no code scope, so it never starts another update; the loop ends when the scan matches (O7 step 1; evidence rounds recorded with their owner). Each exit in the ledger table `verify`. `branch-finish` reuses this evidence when no later commit changes code | T25 |
| T27 | review | QA | CODE branch review | `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-branch-r<n>.md` | none (orchestrator review loop) | – | QA coordinates; the orchestrator runs the Codex CODE branch review (effort high, parallel slices) on the baseline commit until `APPROVED`; a finding goes to its owner track as a fix dispatch. Between rounds the fix owner runs only the affected tests and the typecheck of the changed app (L033, O7 step 2), never the full T26. The final verify of a code change after the baseline is `branch-finish` §2 on the final commit. Each round is one row of the ledger table `review-code-branch` | T26 |
| T28 | qa | QA | black box | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → Black box | `frontend-testing`, `backend-testing` | – | One BB case per AC (AC1–AC36), with negative, boundary, and permission cases. Each case names its kind: API (route), component (UI test), browser, or internal. Internal evidence, each with its reason and its test: AC5 (helper test, golden G6), AC6 (golden G7), AC21 (helper test), AC24 (migration test and the draft delete service test of T13), AC25 (migration test). A browser run waits for the user's yes; without it the report cites the component evidence. Each PASS names the stored assertion that proves it. Every row PASS | T27 |
| T29 | qa | QA | white box | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR (BR1–BR16) with `path:line` and its test; abuse cases AB1–AB10; the security evidence files PASS; the CODE branch review of T27 `APPROVED` | T27 |
| T30 | qa | QA | self-review | – | none (QA checklist: `docs/qa/README.md`) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (ledger table `qa`) | T28, T29 |
| T31 | qa | QA | hand-off | `docs/qa/2026-12-24-po-cancel-allocation-unit.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, end stop to the user. QA stops | T30 |

Notes (only decisions a skill template cannot show):

- N1 (tier and gates): Tier Full (L143, `feature-plan/SKILL.md:57`). DESIGN and PLAN review r1 ran on `7a5685d4e3`, r2 on
  `c659acc10e`, r3 on `de2f09ea48`, r4 on `57ed383500`, r5 on `e8a9f73a5d`, r6 on `0a5737e898`, r7 (delta-only) on `53222d2f04` (records
  `docs/reviews/2026-12-24-po-cancel-allocation-unit-{design,plan}-r{1,2,3,4,5,6,7}.md`). DESIGN and PLAN review closed
  APPROVED at r7; the r7 lows are fixed without a new round (N19). The PRD row is `designed / ARC` since `8e06af4b42`;
  the next rounds keep the Full order: DESIGN approved before the PLAN round closes (flow §2). PRD row
  (`docs/prd/README.md:24-28`), each set by ARC in the named commit: `ready / ARC` now; `designed / ARC` after DESIGN
  `APPROVED`; `designed / USER` when the start bundle is asked; `planned / ARC` in the start bundle approval commit (T4);
  `contract-locked / BE, FE` in the contract commit (T5, the hand-off SHA); `built / ARC` in the commit that records the
  last track hand-off (T20); `qa / QA` in the records commit (T24).
- N2 (migration): one migration, one transaction that the file opens and closes itself, because Prisma Migrate does not
  wrap a PostgreSQL migration ([data.md](../modules/purchase/po-cancel-allocation-unit/data.md#migration-notes)).
  - Name (DD5, defined here once): `<D9 migration folder>` is the folder name of this migration in the checkout under test,
    read from `apps/api/prisma/migrations/` (the one folder whose name ends in `_po_allocation_cancel_unit`), never typed.
    Planned: `20261224120000_po_allocation_cancel_unit`. Every use takes this value: the T5 deploy and checksum row, the T13
    predecessor cutoff and deploy path, the T23 rehearsal and recovery, and the runbook. Current value: planned (no rename).
  - `BEGIN;` is the first statement and `COMMIT;` the last.
  - Column and backfill: `ADD COLUMN cancelled_line_qty numeric(18,2) NOT NULL DEFAULT 0`; `UPDATE ... SET
    cancelled_line_qty = cancelled_qty`; CHECK `po_work_order_allocations_cancelled_line_check` (`>= 0`).
  - Audit table: `CREATE TABLE po_allocation_cancel_repairs` (no FK, unique `allocation_id`, CHECK old and new `>= 0`,
    indexes on `po_item_id` and `work_order_id`).
  - Repair: the eligible rows (ratio other than 1, `cancelled_line_qty > 0`) `FOR UPDATE`; exact value
    `cancelled_line_qty × n / d`; `RAISE EXCEPTION` with the ids when any value is above `allocated_qty`; else the new
    `cancelled_qty` by BR4 where it differs, one audit row per changed row, `RAISE NOTICE` with the eligible and changed counts.
  - Order: after `20261223100000_qc_internal_delivery_note_repair` (so after `20261214140000_po_qc_item_key`), before
    `20261230000000` (Recommendation). L138: after a merge of `staging`, rename when needed and keep both bounds. The
    rename is allowed only before the first deploy to the staging server (DC7, DE3). The T5 track dev and test databases
    already hold the old name, and the renamed folder would run `ADD COLUMN cancelled_line_qty` again there. So after a
    rename, in this order: (1) the orchestrator recreates the track dev and test databases empty; (2) it runs `migrate
    deploy` on them with every predecessor and the renamed folder; (3) T5 records the checksum under the new name; (4) run
    again `bun run --cwd apps/api test:migration` (T13, its cutoff now includes the newer `staging` migration) and T23 on a
    new dump clone when it ran before; (5) write the new value in the Name line above and in Execution Context (DD5).
    Never run the renamed folder on a database that holds the old name.
  - Tests: T13. Rehearsal and the recovery run: T23; the dump source is PENDING (the user provides it).
  - Runbook (data.md → Migration notes 6): stop the API and the worker; `migrate deploy`. On failure keep them stopped.
    Verify the failed entry of `<D9 migration folder>` and the rollback; a different state stops the recovery until the
    database is reconciled. Then fix the cause, run `bunx prisma migrate resolve --rolled-back <D9 migration folder>`
    (otherwise P3009), and deploy again; the old API restarts only when the release is called off. On success deploy the
    new API, worker, and web together, then open the traffic.
- N3 (held-lock tests, L381, L475): each race test holds the PO row with a blocker connection and starts the real requests
  (`PATCH .../cancel` and `PATCH .../amend` through `app.request`). The wait proof reads `pg_locks` and
  `pg_blocking_pids`, never a sleep: after the first writer starts, wait until one backend `W1` (other than the blocker)
  waits with `granted = false` and is blocked by the blocker; after the second writer starts, wait until a second backend
  `W2 ≠ W1` waits with `granted = false` on the `tuple` lock of the PO row (`pg_locks.relation` of
  `purchase_orders`) or on the `transactionid` of the blocker, and `pg_blocking_pids(W2)` holds `W1` or the blocker pid. A waiter on any other lock does not count (P1-R3-F4). Only then
  release the blocker. This proves the order of the two waits (the pattern of `po.wo-locks.test.ts:72-90` proves only one
  waiter). Each loser writes nothing (every stored row and the version read back). All four sit in T12
  (`po.cancel-locks.test.ts`).
  - R1 (AB7, cancel first, the PO stays amendable): cancel `W1`, amend `W2` with the same `expected_version`; the cancel
    commits; the amend answers 409.
  - R2 (AB7, cancel first, the cancel ends the PO `CANCELLED`): the same steps; the amend answers 422 (its status check runs
    first, `amend.service.ts:138-148`).
  - R3 (AB7, amend first): amend `W1`, cancel `W2` with the same `expected_version`; the amend commits; the cancel answers 409.
  - R4 (AB9, BR13, DC3): the line of AC26 without an Incoming. The blocker transaction holds the PO row `FOR UPDATE`; the
    close of 100 PCS starts and its wait on the blocker is proven (`W1`). An Incoming insert from a third connection would
    wait too: its FK check on `qc_incomings.po_id` takes `FOR KEY SHARE` on the PO row. So the blocker transaction itself
    inserts the active Incoming header and its line of 60 PCS (status `AWAITING_RECEIPT`, the columns of
    `po-item-qc.fixture.ts:99-114`), leaves the PO version unchanged, and commits; the commit releases the PO row. The
    cancel then takes the lock, reads the room `100 − 60 = 40` after the locks, answers 422 with the close message, and
    writes nothing (every stored row and the version read back). M12-4 (the coverage read before `lockPurchaseOrder`) sees
    room 100, and the close commits: RED.
- N4 (tests that assert a changed read value, L174, L420): T12 lists and updates each API test that asserts the allocation
  `cancelled_qty` or `active_qty` on a line with a ratio other than 1, or calls the cancel with a split that a close now
  derives or that BR13 now refuses: `po.service.test.ts`, `po.cancel-incoming.test.ts` (Open 100 with an Incoming of 60:
  the cancel of 40 is now a partial cancel, `:15-27`), `po.coverage.test.ts`, `po.wo-locks.test.ts`,
  `amend.item-line.test.ts`, `rm-open-po.monthly.test.ts`, `rm-forecast.work-order.service.test.ts` (the WO list
  coverage), `tracking.batch.test.ts`, `incoming.coverage.test.ts`, and the fixtures `po-item-qc.fixture.ts`,
  `candidates/prodev-source.fixture.ts` (grep first, L137). T17 lists the web tests: `po-actions.test.tsx`,
  `po-editor.wo-single-approval.test.tsx`, `po-editor.wo-single-approval.integration.test.tsx`,
  `form/po-editor-date.test.tsx`, `po.service.test.ts`, `use.po-command.test.tsx`, `po-detail.test.tsx`,
  `po-detail-page.test.tsx`. The ledger row of each task names each changed test and why.
- N10 (PLAN review r25 TRANSFERRED findings): P1-R25-F1 → AC13, G15, C8; P3-R25-F1 → AC14, G13, C9; P4-R25-F1 → AC15, G14,
  C10 (RB1, flow.md → Close storage rule); P1-R25-F2, P3-R25-F3, P4-R25-F2 → the close body is the empty split and the
  bucket fill is a form display (AC8, cases C2 and C3, the unit mutation M22-2 on C3); P1-R25-F3, P4-R25-F4 → after a
  success the dialog closes, the per-allocation values are proven by T21, the screen result by T22, and the after-409
  display is defined (ui.md, AC23, AC34, T17, T22); P1-R25-F4 → one `be` track owns `ALLOCATION_STABLE_ORDER` and
  `resolveDetail` (T8, T10); P3-R25-F2 → the capacity floor 0 (RB2, AC21); P3-R25-F4 → G11 with plain `half_up2` shares
  is the mutation M14-6.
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
  - D1-R1-F11, P1-R1-F5 (DA10): AB7 by each writer's own check order; R1–R3 with the real amend and the lock wait proof (N3).
  - D1-R1-F14, D1-R1-F15, P1-R1-F14, P1-R1-F15, P2-R1-F7, P2-R1-F14, P2-R1-F15, P2-R1-F16, P2-R1-F17 (DA11): the route order
    (flow.md, AB4); the Recommendation rule text left the README impact; Tier Full and the PRD steps (N1); launch groups
    with T10 split into T9–T12; the O7 baseline before the CODE branch review and QA after it; the fixed seed and the named
    normalized fields (T21); N18 scratch copies with the task tests; one ledger table per track and per review loop; QA
    evidence kinds (T28); the Ownership file list.
- N12 (carry-over left at the source): the WO save test and its mutation M79-2 stay in Recommendation (`saveWorkOrder`
  still refuses a WO with allocations on staging); the floor proof here is the reservation reader (T12, T21). The draft
  delete proof of the source (M77-8) is kept through the staging draft delete (T13, M13-9). The Postman part of the source
  T82 is the "Cancel PO" entry (api.md → Postman, T24).
- N13 (DESIGN and PLAN review r2 findings, all ACCEPTED, directions DB1–DB9):
  - D1-R2-F1, P1-R2-F1, P1-R2-F2, P2-R2-F12 (DB1): `BEGIN;` and `COMMIT;` in the file (N2, T5); T13 (1), (5), (6), (7) run
    the real file without a harness transaction and prove the deploy path with `migrate resolve --rolled-back`; the
    runbook recovery (data.md, N2); the recovery run in the rehearsal (T23); M13-10.
  - P1-R2-F7, P2-R2-F13 (DB1): M13-7 asserts the FK cascade on the disposable database that received the mutant SQL (T13 (8)).
  - D1-R2-F2, D1-R2-F3, D1-R2-F4, P1-R2-F4, P1-R2-F5, P2-R2-F8, P2-R2-F10 (DB2): storable examples (AC3 6 ROLL, AC4 3.03 ROLL,
    AC7 (4) 1.53 ROLL); AC27 and AC28 with the second open line and the reservation of each allocation after each step
    (T10); AC17 steps from the state before any cancel; AC29 (2) on the AC4 line; M9-4 on AC29 (2).
  - D1-R2-F5, P1-R2-F9, P1-R2-F10, P2-R2-F1 (DB3): AC26 (2) with its numbers (T8, T10, T17, C13); race R4 (N3, AB9); C11 and
    C13 step a are route proofs only in T21 and a no-request proof in T22.
  - D1-R2-F7, P2-R2-F3 (DB4): AC33 (1) and (2); the room-unknown state (ui.md, T17).
  - D1-R2-F8, D1-R2-F9, P1-R2-F3 (DB5): `mapWorkOrderCoverage` in data.md → Readers and in T12, T21; the deleted-draft
    public snapshot filter and the raw GET assertion (T12, M12-5).
  - D1-R2-F6, P1-R2-F12, P2-R2-F15 (DB6): AB4 split into three cases and AB8 (README, flow.md, T9).
  - P2-R2-F2, P2-R2-F4, P2-R2-F5, P2-R2-F6, P2-R2-F7 (DB7): the request-level form schema and converter (ui.md, T17,
    AC33 (3)); the `cancel` kind in `po-detail-page.tsx:97` and `po-detail-actions.tsx:55` (T17, M17-10); the screen result
    and the page refresh notice (T17, T22); M17-6 on the service error type and the FQ08 cases (T17); M17-1 with separate
    label and split expectations.
  - P1-R2-F6, P2-R2-F9 (DB8): AC20 (2) and G20 for M11-5 and M14-5; M11-3 replaces the helper body so that it also skips
    the closed rule.
  - P1-R2-F8 (DB8): the two-waiter proof (N3); M12-1 and M12-2 move only the request version read and keep the locked
    version in the write guard.
  - P2-R2-F14 (DB8): mutation rows run after the task commit (N18), not inside Verification.
  - P1-R2-F11, P2-R2-F11 (DB8): T21 normalizes `receipts[].items[].slug` and random QC identities.
  - P2-R2-F16 (DB8): T28 lists AC5, AC6, AC21, AC24, AC25 as internal evidence.
  - P1-R2-F13 (DB9): the ARC hand-off T25 after the records; the O7 baseline T26 and the CODE branch review T27 in the QA
    session; the `Re-review:` match in T26.
  - P1-R2-F14 (DB9): Fork SHA = the T6 commit (superseded in r3: T6 is part of the T5 commit, N14); the checksum check in T5.
  - P1-R2-F15 (DB9): one G13–G15 map (T14, README, Coverage matrix, N10).
  - D1-R2-F10, P2-R2-F17 (DB9): the "Cancel PO" Postman entry (design commit) and its check with `postman:validate` (T24);
    api.md → Postman.
  - PS: the sweep result is in the ledger row of this revision.
- N14 (DESIGN and PLAN review r3 findings, all ACCEPTED, directions DC1–DC8; records
  `docs/reviews/2026-12-24-po-cancel-allocation-unit-{design,plan}-r3.md`):
  - D1-R3-F1, P1-R3-F2 (DC1, H06, L034): the PO-level map `cancel_capacity` replaces the item and allocation keys (api.md,
    data.md, flow.md, ui.md, T5, T8, T17, T21, M8-7, M17-14); the old-parser test in T5. The stale-tab writer: the
    coordinator chose option 1 on 2026-12-24 (the request marker, L544, H06). `cancellations[].cancel_unit` is an
    optional literal `LINE`, locked in T5. The server answers 422 with the reload message when a cancellation holds
    allocation entries and no marker. A cancellation without allocation entries keeps the old behavior. New BR16, AC36,
    AB10; T9 tests the 422 path and the old-tab manual-only path; T17 sends the marker; M9-11, M17-12.
  - P1-R3-F1 (DC2): `PurchaseOrderCancellationDTO` exported with the schema; T5 runs `packages/shared gate`.
  - D1-R3-F2, P1-R3-F3, P2-R3-F1 (DC3): R4 inserts the Incoming inside the blocker transaction (N3); M12-4 RED.
  - D1-R3-F3, P1-R3-F5, P2-R3-F2 (DC4): AC26 (2) and C13 use a received COUNT Incoming lot with `counted_at` null, no
    Incoming in `AWAITING_RECEIPT`, and the helpers of `incoming.coverage.fixture.ts` (T8, T10, T21, N17).
  - D1-R3-F4 (DC5): the category permission runs before the BR15 check (README BR11, BR15; flow.md; T9); AB4 (3) on an
    old IMPORT PO; M9-14.
  - D1-R3-F5, P2-R3-F3 (DC6): the room-known text names the QC count and offers a partial cancel only above room 0; the
    room-unknown field message uses `open_qty` (ui.md, T17, M17-13); C8 asserts the `PurchaseOrderLinesTable` cells "0,01"
    and "0" (`po-lines-table.tsx:99-100`, `formatQuantity` id-ID; T22, N17). The design had cited
    `po-item-view-table.tsx`, the per-item view of the PO list, which the PO detail does not render.
  - D1-R3-F6 (DC7): one final folder name, a rename before the merge, the failed-entry check before `migrate resolve`
    (data.md 6.3, N2, T13 (7), T23).
  - D1-R3-F7, P1-R3-F10, P2-R3-F10 (DC8): the Postman 200 example is a PO detail that parses with
    `ResponsePurchaseOrderSchema` (design commit, checked); T24 takes it from the C7 "after" response and parses it again.
  - P1-R3-F4 (DC8): W2 waits on the PO row lock and `pg_blocking_pids(W2)` holds W1 or the blocker (N3).
  - P1-R3-F6 (DC8): T6 is part of the T5 commit; contract SHA = hand-off SHA = Fork SHA (supersedes P1-R2-F14 of N13).
  - P1-R3-F7 (DC8): T15 and T18 end with the O6 checkpoint, the disposition, and the continuation to `succeeded`; T26
    merges the evidence update before the rescan and records the merge commit; T27 runs only the affected tests and the
    typecheck between rounds.
  - P1-R3-F8, P2-R3-F9 (DC8): M11-3 RED is the negative helper capacity; the planner success for 0.09 kg is the control.
  - P1-R3-F9 (DC8): M13-9 is way (a) (N18).
  - P2-R3-F4 (DC8): M17-6 asserts the exact `apiFetch` call and runs the real `apiFetch` with a mocked `fetch` (T17).
  - P2-R3-F5 (DC8): T17 FQ08 adds the resend with an HTTP rejection (429, generic 422) and the scope change while a resend
    is queued offline (zero PATCH).
  - P2-R3-F6 (DC8): M17-11 mutates the checkbox visibility.
  - P2-R3-F7 (DC8): AB4 and AB8 are regressions (T9, N18); M9-12 and M9-13 prove the AB8 guards.
  - P2-R3-F8 (DC8): the PRD transitions are tasks (N1, T4, T5, T20, T24) and in the ARC ownership.
  - P2-R3-F11 (DC8): the ledger rows `self-review SA` for the r2 and r3 README and UI changes.
  - PS: the sweep result is in the ledger row of this revision.
- N15 (DESIGN and PLAN review r4 findings, all ACCEPTED, directions DD1–DD10; records
  `docs/reviews/2026-12-24-po-cancel-allocation-unit-{design,plan}-r4.md`):
  - D1-R4-F1, P1-R4-F1, P2-R4-F1 (DD1): `CancelCapacityDTO` exported with `CancelCapacitySchema`; the two new `*Schema`
    exports of T5 each have a DTO; T5 runs the shared gate (api.md, T5).
  - D1-R4-F2 (DD2): the BR16 422 holds one detail on the path `["root"]`; the T17 logic test feeds that exact body to
    `handleApiFormError` and expects the root error; M9-16 (README BR16, api.md, flow.md, ui.md, T9, T17).
  - D1-R4-F3, P1-R4-F3, P2-R4-F6 (DD3): AC36 and AB10 use the real old bodies; the old-tab controls use a line without an
    allocation (T9); the empty-split close without the marker is the AB10 API control in T10, with M10-9.
  - D1-R4-F4 (DD4): the marker check runs after the category permission and the BR15 refusal; AB4 bodies carry the
    marker; AB4 is a regression and AC30 is the new fails-first part (README BR11, BR16, AC30, AB4; flow.md; T9; M9-15).
  - D1-R4-F5, P1-R4-F4 (DD5): `<D9 migration folder>` is defined once in N2 and used by T5, T13, T23, the runbook
    (data.md), and the Ownership; a rename reruns each check that takes it.
  - D1-R4-F6, P1-R4-F5, P2-R4-F8 (DD10, low): the design 200 example has amounts 0; T24 takes the request and the
    response from the same C7 step.
  - D1-R4-F7 (DD10, low): api.md labels `:78` as `PATCH /:slug/financials` and `:1541` as the create draft.
  - P1-R4-F2, P2-R4-F3 (DD6): the T21 seed creates the C13 PO with fixed ids, the `PCS` unit and snapshot, ratio 1/1,
    and `manual_qty` 0; the raw GET shows `PCS` (T21, N17 C13).
  - P1-R4-F6 (DD10, low): T15 and T18 name their security evidence files; T16 names the orchestrator review records.
  - P2-R4-F2 (DD7): T17 asserts the relative `apiFetch` path; the real-`apiFetch` test checks the prefixed URL.
  - P2-R4-F4 (DD8): T26 compares the code scope (`git diff --stat` on `apps` and `packages`), not the head SHA.
  - P2-R4-F5 (DD9): M8-7 expects the GET to fail (500 from the mapper parse).
  - P2-R4-F7 (DD10): the BE and FE Ownership rows write their security evidence files; the legacy API doc line is BE
    work in T21; T24 only checks the link.
  - Process note (orchestrator, r3 fix launch): one `sed -i` range edit in README and one scratch copy inside
    `packages/shared` (removed before the commit) broke the launch constraints; recorded in the ledger, not repeated.
  - PS: the sweep result is in the ledger row of this revision.
- N16 (DESIGN and PLAN review r5 findings, all ACCEPTED, directions DE1–DE5; records
  `docs/reviews/2026-12-24-po-cancel-allocation-unit-{design,plan}-r5.md`):
  - P2-R5-F1 (DE1, high): the entries of the response `allocations[]` are a plain `z.object()` that strips a new key. T5
    keeps the refusal only for the strict item object and asserts that a parsed allocation entry has no `active_line_qty`
    key; T21 keeps the raw HTTP check (api.md, flow.md, ui.md, README H06).
  - D1-R5-F1, P1-R5-F3, P2-R5-F3 (DE2): the old dialog parses its body before the PATCH. A zero entry stops it in the
    browser (AC7 (3)); HTTP 400 comes only from a direct API call. T9 adds the old checkbox close of AC8 (one entry
    `min(100, 2) = 2`) → 422 on `["root"]` with no change (README AC8, AC36, AB10; api.md; flow.md).
  - D1-R5-F2, P1-R5-F2 (DE3): a rename is allowed only before the first staging deploy; after a rename the orchestrator
    recreates the track dev and test databases empty and redeploys, and T5 records the checksum under the new name (N2;
    data.md → Merge rule).
  - P1-R5-F1, P2-R5-F2 (DE4): T26 compares only the newest `Re-review:` line of each evidence file; older lines are history
    (T15, T18, T26).
  - P1-R5-F4 (DE5): T9 adds the BR15 order control (404, not 422; M9-17) and the version order control (422 on
    `["root"]`, not 409; M9-18). The orchestrator corrected the DE5 text (msg_289a81f0b527): the DD4 order stays, the marker
    before the version; no design change.
  - PS: the sweep result is in the ledger row of this revision.
- N19 (DESIGN and PLAN review r6 findings, all ACCEPTED, directions DF1–DF2; records
  `docs/reviews/2026-12-24-po-cancel-allocation-unit-{design,plan}-r6.md`; placed here next to the other review notes):
  - P1-R6-F1, P2-R6-F1 (DF1): the QA done condition (Per position, row QA) now reads "the newest
    `Re-review:` line of each evidence file matching the integration head", the same rule as T26 (DE4).
  - D1-R6-F1, P1-R6-F2, P2-R6-F2 (DF2, low): the old dialog sends a PATCH only when its local parse passes. It refuses a
    zero entry (AC7 (3)) and a float-sum `cancel_qty` with more than 2 decimals (AC32: 0.10 + 0.20 =
    0.30000000000000004) in the browser (README AB10, api.md, flow.md). No task changes: T9 already sends the AC8 body
    straight to the route, and no test claims a PATCH from a refused old body.
  - PS: the sweep result is in the ledger row of this revision.
  - Review r7 (delta-only, `docs/reviews/2026-12-24-po-cancel-allocation-unit-{design,plan}-r7.md`): DESIGN and PLAN
    APPROVED, 0 high and 0 medium. The three lows are fixed on this branch before the start bundle, with no new review
    round (directions DG1–DG2); the CODE review and QA check them:
    - D1-R7-F1, P2-R7-F1 (DG1): the browser refusals of the old dialog are a rule, not a closed list.
      `PurchaseQuantitySchema` applies to the line `cancel_qty` and to each allocation entry, so an entry of 0 or any entry
      or total with more than 2 decimals after the float math fails before the PATCH. Third example: "Batalkan sisa" fills
      0.30 − 0.10 = 0.19999999999999998 (`cancel-dialog.tsx:64-67`) (README AB10, api.md, flow.md).
    - P1-R7-F1 (DG2): the AB10 422 sentence needs a body with allocation entries and no marker; a body without allocation
      entries answers 200 (AC36 (2)). T9 already states this condition, so no task changes.
- N17 (integration cases of T21 and T22, one PO each, item lines; reservation = the WO reservation after the case):
  1. C1 (AC1, partial): 3 ROLL at 100 PCS per ROLL, an allocation of 200 PCS, a manual part of 1 ROLL. Cancel 1 ROLL with
     `allocation_cancellations` [1]. Stored 1 and 100 PCS. Reservation 100 PCS, also as the WO list `ordered_covered_qty`.
  2. C2 (AC8, close): 2 ROLL at 100 PCS per ROLL, an allocation of 100 PCS, a manual part of 1 ROLL. Form: allocation 1,
     Manual 1. Body: the empty split of 2 ROLL. Stored 1 and 100 PCS. Reservation 0. AC22 resend → 409.
  3. C3 (AC8, partial): the line of C2 on a new PO. Cancel 1 ROLL with `allocation_cancellations` [1]. Stored 1 and 100 PCS.
  4. C4 (AC7 1): 3 ROLL at 1/3 kg per ROLL, an allocation of 1 kg. Step a: partial 2 → 2 and 0.67. Step b: close 1 (room 1;
     a conversion of `active_qty` 0.33 gives 0.99) → 3 and 1.00. Reservation 0.
  5. C5 (AC7 2): 3 units at 1/300 kg per unit, an allocation of 0.01 kg. Step a: partial 1 → 1 and 0.00. Step b: close 2
     (room 2) → 3 and 0.01.
  6. C6 (AC7 3, AC29 1): the line of C4. Step a: partial 2.99 → 2.99 and 1.00, closed. Step b: close 0.01 (room 0, form
     Manual 0.01, body the empty split) → the allocation stays 2.99 and 1.00, line `cancelled_qty` 3. Reservation 0.
  7. C7 (AC12, G11): 0.02 unit at 3/2 kg per unit, three allocations of 0.01 kg. Form: three buckets 0, Manual 0.02. Body:
     the empty split. Stored 0.01 kg each, `cancelled_line_qty` 0.01, 0.01, 0.00. Reservation 0. The PO ends `CANCELLED`.
  8. C8 (AC13): 0.02 unit at 10 kg per unit, allocations 0.03, 0.08, 0.09 kg, 0.01 unit received and counted. Close 0.01 →
     (0.01; 0.03), (0; 0), unchanged. Reservation 0.17 kg. The `PurchaseOrderLinesTable` row shows the "Dibatalkan" cell
     "0,01" and the "Open" cell "0" (`formatQuantity`, id-ID).
  9. C9 (AC14): 0.02 unit at 6 kg per unit, allocations 0.02, 0.05, 0.05 kg, 0.01 unit received and counted. Close 0.01 →
     (0.01; 0.02), (0; 0), unchanged. Reservation 0.10 kg.
  10. C10 (AC15): 0.02 unit at 5 kg per unit, allocations 0.01, 0.01, 0.04, 0.04 kg, 0.01 unit received and counted. Close
      0.01 → (0.01; 0.01), (0; 0.01), (0; 0), unchanged. Reservation 0.08 kg.
  11. C11 (AC26 1): 100 PCS at 1/1, an allocation of 100 PCS, an active Incoming of 60 PCS. Detail `open_qty` 100,
      `cancel_capacity[<slug>].room_qty` 40. Step a (T21 only): close 100 → 422 with the close message, no change. In T22 the form blocks the
      total 100 and sends nothing. Step b: partial 40 on the allocation → stored 40 and 40. Reservation 60 PCS.
  12. C12 (AC32): 0.40 unit at 1/1, an allocation with room 0.10, a manual part of 0.30. Form: allocation 0.10, Manual 0.20.
      Body: `cancel_qty` 0.30, allocation [0.10], manual 0.20. Stored 0.10 and 0.10.
  13. C13 (AC26 2, DC4, DD6): 100 PCS at 1/1. The T21 seed creates the PO with fixed supplier, item, and destination
      warehouse ids, slugs, and names; the item unit and the line unit `PCS` (`unit_id` of `PCS`, `rm_uom_snapshot` `PCS`,
      `item_unit_ratio_n` 1, `item_unit_ratio_d` 1); `manual_qty` 0; an allocation of 100 PCS. It passes
      `{ po_id, po_slug, po_item_ids, po_item_slugs }` to the coverage helpers. The raw GET shows the line unit `PCS`, so T22
      renders "70 PCS". No Incoming in `AWAITING_RECEIPT`, and one COUNT Incoming whose lot of 30 PCS is received and not counted
      (`counted_at` null): `arriveShipmentOf(po, 30, warehouse)`, then `receivePhysical(po, incomingSlug, 30)`
      (`incoming.coverage.test.ts:36-56`). A plain receipt (`seedItemReceipt`) would lower Open instead. Detail `open_qty`
      100, `room_qty` 70. Step a (T21 only): close 100 → 422 with the close message, no change; in T22 the form blocks the
      total 100. Step b: partial 40 → (40; 40). Step c: QC counts the 30 PCS (`countLot(incomingSlug, MATCHES_SJ)`); detail
      `open_qty` 30 (`100 − 40 − 30`), `room_qty` 30; close 30 with the empty split → (70; 70). Reservation 30 PCS.
- N18 (mutation checks, L009, `docs/conventions/testing-policy.md:24-28`): a test written after the code proves that it can
  fail. Timing: the mutation rows of a task run after its task commit and before the next task, in the checkpoint of its
  launch group; they are not part of the Verification command list (`feature-execute/SKILL.md:100-106` runs Verification
  before the commit). Each mutation: GREEN first, one change, RED, the restore, GREEN again; the ledger table of the
  task's track records the four results.
  - Way (a), the scratch copy: a detached worktree under `/tmp/po-cancel-allocation-unit/mutation/<task>/` of the task
    commit, which holds the task's new tests and fixtures, or a copied SQL file read through `PO_CANCEL_UNIT_MIGRATION_SQL`.
    Required for the migration SQL (T13), for M13-9 (the `deleteDraft` mutant runs against the migrated test database
    from the scratch copy, P1-R3-F9), for code of the other track, and for every integration task (T21, T22). An
    integration task never mutates on the branch.
  - Way (b), the plain edit and restore on the track worktree after the task commit: only for the task's own new code or a
    helper of its own track (T8–T12, T14, T17), including the existing helpers `restInItemUnit` and `publicAuditSnapshot`
    that the `be` track owns. The worktree is clean again (`git status`) before the next task.
  - Regressions (AB4, AB8, the AC36 (2) controls on a line without an allocation, the 403 of an unmarked body of another
    category) are green at the baseline, so they are not fails-first; M9-15 proves the order control. AB8 gets
    its discrimination proof by M9-12 and M9-13: one duplicate guard off per mutant, way (a) on the scratch copy, because
    `po.schema.ts` is a contract file that the `be` track must not edit.

| ID | Task | Rule or race | Way | Target: file, function | One change | RED assertion |
|---|---|---|---|---|---|---|
| M8-1 | T8 | BR5 | b | `purchase-order.shared.ts`, `deriveActiveLineQty` | round half up instead of `floor2` | AC7 (4) reads 1.52, not 1.51 |
| M8-2 | T8 | BR14 | b | `deriveActiveLineQty` | ignore the closed rule | AC7 (3) reads 0.01, not 0 |
| M8-3 | T8 | BR8 | b | `po.service.ts`, `ALLOCATION_STABLE_ORDER` | `id` descending as the tie-breaker | AC16: the detail lists the larger `id` first |
| M8-4 | T8 | BR13 | b | `resolveDetail`, `cancel_room_qty` | send `open_qty` | AC26 (1): the detail gives 100, not 40 |
| M8-5 | T8 | BR13 | b | `resolveDetail`, `cancel_room_qty` | subtract only the active Incoming | AC26 (2): the detail gives 100, not 70 |
| M8-6 | T8 | D04 | b | `resolveDetail` | read the allocations per line in a loop | the query count of 3 lines differs from 1 line |
| M8-7 | T8 | H06 | b | `mapPurchaseOrderDetail` | also copy `room_qty` onto each item as `cancel_room_qty` | the mapper's own `ResponsePurchaseOrderSchema.parse` (`purchase-order.mapper.shared.ts:413`) refuses the strict item, so the GET of the T8 test answers 500 (`error.handler.ts:53-67`) instead of 200; the GREEN test also asserts that no raw item holds `cancel_room_qty` (DD9) |
| M9-1 | T9 | BR3 | b | `applyPartialAllocationCancel` | compare the rounded value | AC4: the cancel of 0.03 passes and stores 1.00 |
| M9-2 | T9 | BR4 | b | `applyPartialAllocationCancel` | add the rounded step to the stored value | AC3: step 2 stores 1.34, not 1.33 |
| M9-3 | T9 | BR1 | b | `cancelPurchaseOrder` | store the unconverted total in `cancelled_qty` | AC1 stores 1, not 100 |
| M9-4 | T9 | BR14 | b | `applyPartialAllocationCancel` | skip the closed refusal | AC29 (2): the cancel of 0.01 passes and stores (3.00; 1.00) |
| M9-5 | T9 | BR6 | b | the manual bound | remove the guard | AC10: the partial cancel with manual 50 passes |
| M9-6 | T9 | BR6 floor | b | the manual bound | remove the floor 0 | AC11: the partial allocation cancel of 100 PCS answers 422 |
| M9-7 | T9 | BR11 | b | `cancelPurchaseOrder` | status check before the version check | AC22 answers 422, not 409 |
| M9-8 | T9 | BR15 | b | `cancelPurchaseOrder` | remove the old PO check | AC30: the line `cancelled_qty` becomes 1 before the 404 |
| M9-9 | T9 | BR1 | b | `cancelPurchaseOrder` | read the ratio from the unit master | AC35 stores 50, not 100 |
| M9-10 | T9 | D09 | b | `cancelPurchaseOrder`, allocation write | one UPDATE per allocation | the write shape test counts 3 UPDATEs for 3 allocations |
| M9-11 | T9 | BR16 | b | `cancelPurchaseOrder` | skip the marker check | AC36: the old body answers 200 (it stores 100 PCS) instead of 422 |
| M9-12 | T9 | AB8 | a | scratch copy of `po.schema.ts`, the duplicate `item_slug` refine | remove it | AB8: the repeated `item_slug` body no longer answers 400 on its path |
| M9-13 | T9 | AB8 | a | scratch copy of `po.schema.ts`, the duplicate `work_order_id` refine | remove it | AB8: the repeated `work_order_id` body no longer answers 400 on its path |
| M9-14 | T9 | BR15, DC5 | b | `cancelPurchaseOrder` | the old PO check before the category permission | AB4 (3) on the old IMPORT PO: the `LOCAL:order` token gets 404, not 403 |
| M9-15 | T9 | BR16, DD4 | b | `cancelPurchaseOrder` | the marker check before `lockPurchaseOrder` | the unmarked body with an allocation entry from a token of another category gets 422, not 403 |
| M9-16 | T9 | BR16, DD2 | b | `cancelPurchaseOrder`, the marker refusal | the detail path `cancellations[i].cancel_unit` instead of `["root"]` | AC36 (1): the `details` path differs from `["root"]` |
| M9-17 | T9 | BR15, BR16, DE5 | b | `cancelPurchaseOrder` | the marker check before the old PO check (BR15) | the IMPORT holder's unmarked allocated body on the old IMPORT PO gets 422, not 404 |
| M9-18 | T9 | BR16, BR11, DE5 | b | `cancelPurchaseOrder` | the marker check after the version check | the unmarked allocated body with a stale `expected_version` gets 409, not 422 on `["root"]` |
| M10-1 | T10 | BR13 | b | `cancelPurchaseOrder` | remove the close refusal | AC26 (1): the answer has the room message, not the close message |
| M10-2 | T10 | RB1 | b | `planCloseAllocationSplit` | the partly filled share by `half_up2` | AC13: a2 stores 0.01 line unit and its exact value 0.10 kg is above 0.08 kg |
| M10-3 | T10 | RB1 | b | `planCloseAllocationSplit` | plain largest remainder over all fills (the r25 walk) | AC14 a2 and AC15 a3 exceed the exact bound |
| M10-4 | T10 | BR7 | b | `planCloseAllocationSplit` | apply the `active_line_qty` bound to each derived share | AC12 answers 422: zero capacity cannot hold 0.02 |
| M10-5 | T10 | BR14 | b | `planCloseAllocationSplit` | walk closed allocations with `e` from `cancelled_line_qty` | AC27: the second close leaves a4 at (0; 0); AC28: a3 is charged again |
| M10-6 | T10 | BR8 | b | `cancelPurchaseOrder`, allocation read | `id` descending as the tie-breaker | AC16: the larger `id` takes the 100 PCS |
| M10-7 | T10 | BR9 | b | `assertCancellationDistribution` | accept the empty split on a partial cancel | AC17 (ii) passes |
| M10-8 | T10 | BR9 | b | `cancelPurchaseOrder` | use the body split on a close | AC17 (iii): the later WO takes the 100 PCS |
| M10-9 | T10 | BR16, BR9 | b | `cancelPurchaseOrder` | require the marker on every close | AB10 control: the empty-split close without the marker answers 422, not 200 |
| M11-1 | T11 | BR10 | b | `planAmendLineQuantity` | the old manual formula | AC18: the stored manual part and `allocated_qty` differ |
| M11-2 | T11 | BR10 | b | `allocationCutCapacity` | use the stored `cancelled_qty` only | AC19: the newer allocation drops to 0.01 kg |
| M11-3 | T11 | RB2 | b | `allocationCutCapacity` | replace the body with `allocated − max(cancelled, ceil_p(exact))` (no closed rule, no floor) | AC21 helper: a closed allocation of AC12 has capacity −0.01 kg, not 0 (the RED assertion). Control: `planAmendLineQuantity` still plans the cut `0.06 × 1.5 = 0.09 kg` on the fourth allocation, because its loop skips a take ≤ 0 (`amend.utils.ts:175-184`) |
| M11-4 | T11 | BR10 | b | `restInItemUnit` | skip the precision check | AC31 (1) passes or writes |
| M11-5 | T11 | BR10 | b | `allocationCutCapacity` | the exact cancel without `ceil` | AC20 (2): the capacities add up to 0.018 kg, and `planAmendLineQuantity` returns a plan instead of the 422 |
| M12-1 | T12 | R3 | b | `cancelPurchaseOrder` | compare `expected_version` with a version read by a plain select before `lockPurchaseOrder`; the write guard keeps the locked version | R3: the cancel commits instead of 409 |
| M12-2 | T12 | R1 | b | `amend.service.ts` | compare `expected_version` with a version read before the PO lock; the write guard keeps the locked version | R1: the amend commits instead of 409 |
| M12-3 | T12 | BR1 | b | `fetchReservedByWorkOrder` | subtract `cancelled_line_qty` instead of `cancelled_qty` | AC1: the reservation is 199, not 100 |
| M12-4 | T12 | BR13 | b | `cancelPurchaseOrder` | read the coverage before `lockPurchaseOrder` | R4: the close commits instead of 422 |
| M12-5 | T12 | H06 | b | `deleted-draft.service.ts`, `publicAuditSnapshot` | stop removing `cancelled_line_qty` | the raw GET of the audit holds `cancelled_line_qty` |
| M13-1 | T13 | BR12 | a | migration copy | skip the ratio conversion | AC24: 1, not 100.00 |
| M13-2 | T13 | BR12 | a | migration copy | compare after the rounding | AC25: the 1001/1000 case passes |
| M13-3 | T13 | BR12 | a | migration copy | no raise, `LEAST(…, allocated_qty)` | AC25: no raise |
| M13-4 | T13 | BR12 | a | migration copy | audit every eligible row | AC24: 2 audit rows, not 1 |
| M13-5 | T13 | BR12 | a | migration copy | skip the backfill | the line without a ratio has `cancelled_line_qty` 0, not 5 |
| M13-6 | T13 | D13 | a | migration copy | drop the new CHECK | the negative `cancelled_line_qty` is accepted |
| M13-7 | T13 | D11 | a | migration copy | add an FK on `allocation_id` with cascade | T13 (8) on the same disposable database: the audit row is gone after the draft delete statement |
| M13-8 | T13 | BR12 | a | migration copy | `COMMIT; BEGIN;` after the backfill, with the injected failure at the end | T13 (6): the column stays after the failure |
| M13-9 | T13 | D11 | a | scratch copy, `deleted-draft.service.ts`, `deleteDraft` | also delete the audit rows of the allocations | the audit service test on the migrated test database: the audit row is gone |
| M13-10 | T13 | BR12 | a | migration copy | remove `BEGIN;` and `COMMIT;` | T13 (1) fails; the T13 (7) result is recorded |
| M14-1 | T14 | BR4 | b | `applyPartialAllocationCancel` | truncate instead of half up | G2 step 1 is 0.66 |
| M14-2 | T14 | BR4 | b | `applyPartialAllocationCancel` | add the rounded step | G2 step 2 is 1.34 |
| M14-3 | T14 | BR3 | b | `applyPartialAllocationCancel` | refuse on the rounded value | G16: 0.03 passes |
| M14-4 | T14 | BR6 | b | the manual bound | no bound | G9 passes |
| M14-5 | T14 | BR10 | b | `allocationCutCapacity` | the exact cancel without `ceil` | G20 passes |
| M14-6 | T14 | BR7 | b | `planCloseAllocationSplit` | plain `half_up2` shares (P3-R25-F4) | G11 sum 0.03, not 0.02 |
| M14-7 | T14 | BR7 | b | `planCloseAllocationSplit` | the rounded bound on the derived split | G11 refused |
| M14-8 | T14 | RB1 | b | `planCloseAllocationSplit` | the partly filled share by `half_up2` | G13, G14, G15 exceed the exact bound |
| M14-9 | T14 | BR6 floor | b | the manual bound | no floor | G12: only the partial 100 PCS is refused; the close of 150 PCS stays accepted (control) |
| M14-10 | T14 | BR5 | b | `deriveActiveLineQty` | half up | G8 1.52 |
| M14-11 | T14 | BR14 | b | `planCloseAllocationSplit` | walk closed allocations | G17 and G18 differ |
| M14-12 | T14 | BR10 | b | `restInItemUnit` | skip the precision check | G19 passes |
| M17-1 | T17 | BR5 | b | the room function of the dialog | `half_up2(active_qty × d / n)` | label: AC9 case 2 shows 3, not 2; split: on AC9 case 1 "Batalkan sisa" fills 0.99 on the allocation and 0.01 on `Manual`, not 1 and 0 |
| M17-2 | T17 | BR9 | b | the submit converter | keep zero entries | AC33 (3): the shared request schema refuses the body, so the expected `apiFetch` call is missing |
| M17-3 | T17 | BR9 | b | the submit | the close on the manual bucket | AC12: body `manual_cancel_qty` 0.02 |
| M17-4 | T17 | BR9 | b | the bucket sum | `number` addition | AC32: the total is 0.30000000000000004 and the submit fails |
| M17-5 | T17 | BR13 | b | "Batalkan sisa" | ignore `cancel_room_qty` | AC26 (1): the checkbox is on |
| M17-6 | T17 | DS-M07 | b | `po.service.ts`, `cancelPurchaseOrder` | drop `throwOnUnknownOutcome` | the service test: the expected `apiFetch` call with `throwOnUnknownOutcome: true` is missing; `po.service-outcome.test.ts` (real `apiFetch`, 200 with broken JSON): the promise rejects with a `ZodError` from the parse of `null`, not with `ApiOutcomeUnknownError` |
| M17-7 | T17 | AC34 | b | `po-detail.tsx` | the cancel dialog does not claim the slot | the "Buka Form" test: another editor opens while the cancel dialog is open (the AC34 summary test alone does not catch it, T19 r1 F2-R1-F5) |
| M17-8 | T17 | BR11 | b | `use.po-command.ts`, cancel refresh | skip the refresh after 409 | AC23: no GET of the detail; the old values stay |
| M17-9 | T17 | BR11 | b | `cancel-dialog.tsx`, `PoConflictNotice` button | do not run the refresh | AC23: the notice stays and the values are old |
| M17-10 | T17 | DS-M07 | b | `po-detail-page.tsx:97` | map `cancel` to the permission `amend` instead of `order` | "Buka Form" is disabled for a holder of the order permission without the amend permission |
| M17-11 | T17 | BR13 | b | the visibility condition of "Batalkan sisa" | treat an absent room as known (`room_qty ?? open_qty`) | AC33 (1): the checkbox shows and the room-unknown text is gone. The input bound test of AC33 (1) stays a separate test |
| M17-12 | T17 | BR16 | b | the submit converter | drop `cancel_unit` | AC36 web half: the sent cancellation has no `cancel_unit` |
| M17-13 | T17 | BR13, DC6 | b | the room-known reason text | always add the partial offer sentence | the room-0 line shows "Anda bisa membatalkan sebagian sampai 0" |
| M17-14 | T17 | DC1 | b | the room function of the dialog | read the room from the item object instead of `cancel_capacity` | AC9: every bucket is missing (the item object has no room key) |
| M21-1 | T21 | BR1 | a | `cancelPurchaseOrder` | read the allocation bucket in the item unit | C3 stores 1, not 100 PCS |
| M21-2 | T21 | BR11 | a | `cancelPurchaseOrder` | status check before the version check | AC22 on C2 answers 422 |
| M21-3 | T21 | BR7 | a | `planCloseAllocationSplit` | the `active_line_qty` bound on the derived split | C7 answers 422 |
| M21-4 | T21 | RB1 | a | `planCloseAllocationSplit` | the partly filled share by the plain largest remainder | C8: a2 exceeds the exact bound (422 or the stored values differ) |
| M21-5 | T21 | BR13 | a | `cancelPurchaseOrder` | remove the close refusal | C11 step a: the message differs |
| M21-6 | T21 | BR1 | a | `fetchReservedByWorkOrder` | subtract `cancelled_line_qty` | C1: the reservation is 199 PCS |
| M21-7 | T21 | BR13 | a | `resolveDetail`, `cancel_room_qty` | subtract only the active Incoming | C13: the detail gives 100, not 70 |
| M22-1 | T22 | BR5 | a | the room function of the dialog | `half_up2(active_qty × d / n)` | C4 step b renders 0.99; C5 step b renders 3 |
| M22-2 | T22 | BR1 | a | `cancel-dialog.tsx` | the bucket in the item unit | C3 body holds 100 |
| M22-3 | T22 | BR9 | a | `cancel-dialog.tsx` | the close on the manual bucket | C7 body `manual_cancel_qty` 0.02 |
| M22-4 | T22 | BR11 | a | `use.po-command.ts` | skip the refresh after 409 | C2 resend: no reload request |
| M22-5 | T22 | AC34 | a | `po-detail.tsx` | no slot claim | C2 resend: the dialog unmounts when the reload is `CANCELLED` |
| M22-6 | T22 | BR13 | a | the room bound of the form | bound the total by `open_qty` | C11 step a: a PATCH call goes out |

## Coverage matrix

| ID | Tasks |
|---|---|
| BR1 | T9, T12, T21 |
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
| BR13 | T5, T8, T10, T12, T17 |
| BR14 | T8, T9, T10, T11 |
| BR15 | T9 |
| BR16 | T5, T9, T10, T17, T21 |
| AC1 | T9, T12, T14 (G1), T21 (C1) |
| AC2 | T9 |
| AC3 | T9, T14 (G2) |
| AC4 | T9, T14 (G16) |
| AC5 | T8, T14 (G6) |
| AC6 | T14 (G7) |
| AC7 | T8, T9, T14 (G3, G4, G5, G8), T21 (C4–C6) |
| AC8 | T9 (the old checkbox close → BR16 422), T10, T17, T21 (C2, C3), T22 |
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
| AC20 | T11, T14 (G10, G20) |
| AC21 | T11 |
| AC22 | T9, T21 (C2) |
| AC23 | T17, T22 |
| AC24 | T13, T23 |
| AC25 | T13 |
| AC26 | T8, T10, T12 (R4), T17, T21 (C11, C13), T22 |
| AC27 | T10, T14 (G17) |
| AC28 | T10, T14 (G18) |
| AC29 | T9, T10, T21 (C6) |
| AC30 | T9 |
| AC31 | T11, T14 (G19) |
| AC32 | T17, T21 (C12), T22 |
| AC33 | T17 |
| AC34 | T17, T22 |
| AC35 | T9 |
| AC36 | T5, T9, T17 (logic test of the root error) |
| AB1–AB10 | T9 (AB1, AB2, AB4, AB8, AB10), T10 (AB3, AB6, AB10 API control), T12 (AB7, AB9), T17 (AB10 web half), T21 (AB5), T29 |

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder | `bugfix/po-cancel-allocation-unit` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<D9 migration folder>/`, `packages/shared/src/purchase/po/po.schema.ts` and its test, `apps/api/src/test/setup.ts` (T6, in the T5 commit), `apps/api/src/rpc.ts` (checked), `docs/prd/README.md` (the row of this fix: `planned` in the start bundle approval commit, `contract-locked` in T5, `built` in T20), the plan (Execution Context, ledger) | `apps/web/`, `apps/api/src/modules/` |
| be | BE holder | `bugfix/po-cancel-allocation-unit-be` | `apps/api/src/modules/application/purchase/po/` (also `deleted-draft/`), `apps/api/src/modules/application/purchase/internal/`, the reader files that the T12 audit finds wrong (a ledger row names each), `apps/api/src/test/purchase/`, `apps/api/src/test/forecast/rm/` and `apps/api/src/test/qc/incoming/incoming.coverage.test.ts` (N4 tests and the WO list test only), `apps/api/src/test/migration/po-allocation-cancel-unit.migration.test.ts`, `apps/api/src/test/golden/po-cancel-allocation-unit.*`, `apps/api/src/test/arch/golden-fixtures.arch.test.ts` (the name list only), `docs/reviews/2026-12-24-po-cancel-allocation-unit-be-security.md` (T15 and the T26 evidence updates), its ledger table `be`. One owner for `ALLOCATION_STABLE_ORDER` and `resolveDetail` (P1-R25-F4) | `apps/web/`, `packages/`, `apps/api/prisma/` |
| fe | FE holder | `bugfix/po-cancel-allocation-unit-fe` | `apps/web/src/features/purchase/po/` (also `components/po-detail-page.tsx` and `components/po-detail-actions.tsx`), `apps/web/src/test/purchase/po/` (also the new `po.service-outcome.test.ts` and `cancel-stale-tab-error.test.ts`), `docs/reviews/2026-12-24-po-cancel-allocation-unit-fe-security.md` (T18 and the T26 evidence updates), its ledger table `fe` | `apps/api/`, `packages/` |
| integration | BE holder (T21), FE holder (T22) | `bugfix/po-cancel-allocation-unit`, after T20 | four files: `apps/api/src/test/purchase/po/po.cancel-dialog.integration.test.ts`, `po.cancel-dialog.fixture.json`, `po-cancel-dialog.seed.ts`, and the one cross-link line in `apps/api/docs/application/purchase/po/README.md` (T21, BE, DD10); one file: `apps/web/src/test/purchase/po/po.cancel-dialog.integration.test.tsx` (T22). Read only: `po-item-qc.fixture.ts`, `qc/incoming/incoming.coverage.fixture.ts`, `qc/incoming/incoming.count-body.fixture.ts` | production code |
| docs | ARC holder | `bugfix/po-cancel-allocation-unit` | `docs/modules/purchase/po-cancel-allocation-unit/`, `docs/prd/README.md` (the row of this fix: `qa` in T24), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (the "Cancel PO" entry only), the plan ledger | `apps/*/src/`, `packages/` |
| qa | QA holder | `bugfix/po-cancel-allocation-unit`, after T25 | `docs/qa/2026-12-24-po-cancel-allocation-unit.md`, its review records, the ledger tables `verify`, `review-code-branch`, and `qa` | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Plan approved: `approved` (user, 2026-12-25, start bundle by AskUserQuestion: "Setujui, mode 1 Full"; DESIGN and PLAN
  review closed APPROVED at r7, record `bc51b79547`, delta-only; the r7 lows DG1–DG2 fixed in `8e06af4b42` and `53fae2cb0c`)
- Execution mode: `1` (Full execution; user, 2026-12-25, start bundle)
- Transport: `orca`
- Orchestrator: the coordinator session of this branch
- Doc author: `claude:opus`
- Doc reviewer: `codex:gpt-6.2-sol` via cli, `CODEX_HOME=~/.codex` (L655), effort high, parallel slices
- Executors (user, 2026-12-25, start bundle; the same rule as the Recommendation start bundle, "Opus sampai Sonnet
  kembali"): `claude:opus-5-5` for every launch that starts before 2026-12-26 10:00 UTC, then `claude:sonnet-5-5`.
  Reviewers unchanged
- Main executor (contract): `claude:opus` until 2026-12-26 10:00 UTC, then `claude:sonnet` (Executors above)
- Parallel executors: `be = claude:opus; fe = claude:opus` until 2026-12-26 10:00 UTC, then `claude:sonnet` (Executors above)
- Per-position fields: `SA executor = claude:opus; Contract executor = claude:opus; be run shape = launch groups G-be-1 to G-be-7; fe run shape = G-fe-1; O7 baseline and CODE branch review coordination = QA session (T26, T27); Code reviewer (branch) = codex:gpt-6.2-sol; QA final reviewer = PENDING`
- Code reviewer: `codex:gpt-6.2-sol` via cli, `CODEX_HOME=~/.codex`, effort high, parallel slices
- Review cap (CODE): `none` (user decisions 2026-12-24, confirmed in the start bundle 2026-12-25): the loop runs until
  `APPROVED`; after the first CODE round of a scope, the rounds are delta-only, and a medium on a test or process detail
  goes to the ledger
- Finish: `push + draft PR to staging + CI check` (user, 2026-12-25, start bundle: "Push + draft PR, tanpa issue")
- GitHub tracking: `no` (unchanged, start bundle 2026-12-25)
- Team mode: `team`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael`
- QA report: `docs/qa/2026-12-24-po-cancel-allocation-unit.md`
- Golden fixture approval: G1–G20 approved (user, 2026-12-25, start bundle: "Setujui G1–G20"): `approved_by = Mikael`
  (ARC holder, `docs/team.md`), `approved_on = 2026-12-25`, `change_reason = "D9: allocation cancel in the item unit
  (bugfix/po-cancel-allocation-unit)"`, with the map of T14; the PR carries the label `golden-fixture-approved`
- Merge order: this branch into `staging` before `feature/recommendation-approval-v3` (user 2026-12-24)
- Contract SHA: `fb904f107c` (T5 with T6: schema, migration `20261224120000_po_allocation_cancel_unit` checksum `f26351414ae65ee2…` matched (changed by the CODE review fixes of T16: final checksum `e8cdd553a467ae42…`, matched on both track databases after their recreation) on `flamboyan_pocancel` and `flamboyan_pocancel_test`, shared contract, setup.ts)
- Fork SHA (track worktrees start here): `fb904f107c` (equals the contract SHA, O4, P1-R3-F6); worktrees `../ERP-FLAMBOYAN-po-cancel-allocation-unit-be` and `-fe`
- Base commit: `72f15a9da9`
- D9 migration folder (N2): `20261224120000_po_allocation_cancel_unit` (planned; a rename before the merge updates this line)
- Base check (orchestrator, 2026-12-25): `origin/staging` = `72f15a9da9` is an ancestor of HEAD. The orchestrator wrote
  `apps/api/.env` and `.env.test` (gitignored), ran `migrate deploy` on both databases, `prisma generate`, and the API build
- Environment per track (orchestrator, O3, flow §6.4): `contract` and `be`: development database `flamboyan_pocancel`,
  test database `flamboyan_pocancel_test`, Redis port 6408 (development `REDIS_DB` 15, test `REDIS_DB` 14); `fe`: no
  database. The orchestrator writes the `.env` files before the T5 launch

## Ledger

Format and writer: `docs/ai-development-flow.md` §7. One table per track and per review loop (L479). The orchestrator owns
this table and the review tables; each track appends only to its own table.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | 72f15a9da9 → 23508e8298 | read README BR1–BR12 against AC1–AC25 and ui.md Elements | 0 | Every BR has an AC; every AC has a negative or boundary case (AC2, AC4, AC12, AC17, AC20, AC22, AC25); every ui.md element names its source field and endpoint |
| launch | docs (T1–T4, plan) | claude:opus | 72f15a9da9 → 7a5685d4e3 | docs phase D9, Orca task_b72bb49059d2 | 0 | module docs folder, plan, PRD row; r25 N10 |
| launch | review r1 fixes | claude:opus | a4319355c6 → 9e4784c872 (module docs) → c659acc10e (plan) | Orca task_a64130626e98; directions DA1–DA11, PS | 0 | N11 maps every r1 finding; PS sweep: BR1–BR15 and AC1–AC35 each map to a task; every r1 finding id appears in N11 |
| launch | review r2 fixes | claude:opus | 37c8c0db30 → 8ce02d1d49 (module docs, Postman entry) + the plan commit of this row | Orca task_233bc951ea14; directions DB1–DB9, PS | 0 | N13 maps every r2 finding; PS sweep: BR1–BR15, AC1–AC35, and AB1–AB9 each map to a task; every r1 and r2 finding id appears in N11 or N13; every mutation row id is unique |
| self-review SA | r2 README and UI changes | claude:opus | 37c8c0db30 → 8ce02d1d49 | read the changed rows AC20 (2), AC26 (2), AC33, AB8, AB9 against their BR and ui.md Elements (line header, bucket, "Batalkan sisa", line total) | 0 | Each changed AC has its BR and a negative or boundary case (AC26 (2) close refused, AC33 (1) room unknown); AB8 and AB9 name their rule and expected result; each changed ui.md element names its source field and endpoint (P2-R3-F11) |
| self-review SA | r3 README and UI changes | claude:opus | 063aacca87 → f48123907f | read BR11, BR13, BR15, new BR16, AC26 (2), AC33, new AC36, AB4 (3), AB9, new AB10 against ui.md Elements (room source, reason texts, line total, sent values, errors, line table) | 0 | BR16 has AC36 (refusal and the manual-only control) and AB10; AC26 (2) states the COUNT Incoming lot state; AC33 uses the map and the room-unknown field message; every changed ui.md element names `cancel_capacity` or its field and endpoint; the line table cites `po-lines-table.tsx:99-100` |
| launch | review r3 fixes | claude:opus | 063aacca87 → f48123907f (module docs, Postman entry) + the plan commit of this row | Orca task_5b10f92afd6c; directions DC1–DC8, PS; coordinator answer to the stale-tab gap: option 1, the request marker (L544) | 0 | N14 maps every r3 finding; PS sweep: BR1–BR16, AC1–AC36, and AB1–AB10 each map to a task; every r1, r2, and r3 finding id appears in N11, N13, or N14; every mutation row id is unique; the Postman 200 example parses with `ResponsePurchaseOrderSchema` (scratch check, exit 0) |
| process slip | review r3 fixes | claude:opus | 063aacca87 → 57ed383500 | one `sed -i` range edit in the module README; one scratch script copied into `packages/shared/` and removed before the commit | – | Both broke the launch constraints (Edit or Write only; scratch only in `/tmp/po-cancel-allocation-unit/`). The README result was correct and no scratch file reached a commit. Recorded by the r4 dispositions; the r4 fix launch used Edit or Write and `/tmp` only |
| self-review SA | r4 README and UI changes | claude:opus | cfe58a3961 → 141cb6f5c0 | read BR11, BR16, AC30, AC36, AB4, AB10 against flow.md → Check order and ui.md → Field and form errors | 0 | BR16 has AC36 (1) refusal in the form root, (2) controls on a line without an allocation, (3) the marked body, and the AB10 API control; AB4 names its regression parts and AC30 its new part; the ui.md error row names the `["root"]` path and `handleApiFormError` |
| launch | review r4 fixes | claude:opus | cfe58a3961 → 141cb6f5c0 (module docs, Postman entry) + the plan commit of this row | Orca task_51278f5aac4b; directions DD1–DD10, PS | 0 | N15 maps every r4 finding; PS sweep: BR1–BR16, AC1–AC36, and AB1–AB10 each map to a task; every r1–r4 finding id appears in N11, N13, N14, or N15; every mutation row id is unique; the Postman 200 example parses with `ResponsePurchaseOrderSchema` (scratch check, exit 0) |
| self-review SA | r5 README changes | claude:opus | 7ee279e08c → 3a3f910b73 | read AC8, AC36, AB10, H06, and the r5 decisions against `cancel-dialog.tsx:59-83`, `:150-177` and `po.schema.ts:412-422` | 0 | The AC8 checkbox close sends one entry `min(100, 2) = 2` and gets the BR16 422 (AC36 (1)); the AC7 (3) zero entry fails the local parse and sends no PATCH (AB10); H06 names only the item object as strict |
| launch | review r5 fixes | claude:opus | 7ee279e08c → 3a3f910b73 (module docs) + the plan commit of this row | Orca task_eb1d98dc0072; directions DE1–DE5 (DE5 corrected by the orchestrator, msg_289a81f0b527), PS | 0 | N16 maps every r5 finding; PS sweep: BR1–BR16, AC1–AC36, and AB1–AB10 each map to a task; every r1–r5 finding id appears in N11, N13, N14, N15, or N16; every mutation row id is unique. The Postman entry needed no change (no old-dialog or strict claim) |
| self-review SA | r6 README changes | claude:opus | 7835aa4f6d → da8ddf6fa9 | read AB10 and the r6 decision against `cancel-dialog.tsx:123-127`, `:163-177`, `po.schema.ts:27-28`, and `decimal.ts:3-4` | 0 | `hasMaxDecimals(2)` refuses 0.30000000000000004 (`toFixed(2)` gives 0.3), so the AC32 old body sends no PATCH; AC7 (3) refuses the zero entry; AC8 still reaches BR16 |
| launch | review r6 fixes | claude:opus | 7835aa4f6d → da8ddf6fa9 (module docs) + the plan commit of this row | Orca task_c8edbcc28485; directions DF1–DF2, PS | 0 | N19 maps every r6 finding; PS sweep: BR1–BR16, AC1–AC36, and AB1–AB10 each map to a task; every r1–r6 finding id appears in the plan notes; every mutation row id is unique. The Postman entry needed no change |
| self-review SA | r7 README changes | claude:opus | bc51b79547 → 8e06af4b42 | read AB10 and the r7 decisions against `cancel-dialog.tsx:59-70`, `:123-127`, `:163-177` and `po.schema.ts:27-28`, `:147-155` | 0 | The "Batalkan sisa" walk gives 0.30 − 0.10 = 0.19999999999999998 for the second entry, which the entry schema refuses; the AB10 422 sentence names allocation entries and no marker; AC36 (2) stays 200 |
| launch | review r7 lows | claude:opus | bc51b79547 → 8e06af4b42 (module docs, PRD row `designed / ARC`) + the plan commit of this row | Orca task_e96d55d9a702; directions DG1–DG2, PS; no new review round | 0 | N19 maps every r7 finding; PS sweep: BR1–BR16, AC1–AC36, and AB1–AB10 each map to a task; every r1–r7 finding id appears in the plan notes; every mutation row id is unique. The Postman entry needed no change (it already names allocation entries and no `cancel_unit`) |
| self-review ARC | T4 | claude:opus | 53fae2cb0c → `3846455a96` (recorded with the plan approval commit; QA final review r1, QA1-F11) | `feature-plan/references/plan-checks.md`; the PS sweep (finding ids, Coverage matrix) | 0 | Recorded late, in the approval commit: T4 asks for it before the start bundle. The checks ran on the approved text: each endpoint change has a consumer (`cancel_capacity` of GET `/:slug` and `cancel_unit` of PATCH `/:slug/cancel` → the cancel dialog, T17); BR1–BR16, AC1–AC36, and AB1–AB10 each map to a task (0 missing); all 157 r1–r7 finding ids appear in the plan notes (N10, N11, N13–N16, N19) |
| approval | T4 | user | 53fae2cb0c → the commit of this row | start bundle (AskUserQuestion, 2026-12-25); `bun run check:workflow` | 0 | The user approved the docs and the plan ("Setujui, mode 1 Full"), mode `1`, golden fixtures G1–G20 ("Setujui G1–G20"; `approved_by` Mikael, `approved_on` 2026-12-25), the finish "Push + draft PR, tanpa issue", the executors (Opus until 2026-12-26 10:00 UTC, then Sonnet), and the CODE review cap `none` (Execution Context). PRD row `planned / ARC` (N1, T4). The orchestrator ran the base check (`origin/staging` `72f15a9da9` is an ancestor of HEAD) and set the environment per track |
| exception | plan gate | claude:opus-5-5 (orchestrator) | `3846455a96` | `bun run check:plan-gate` | 1 | user decision 2026-12-25 ("Pengecualian tercatat"): the commits `8ce02d1`, `f481239`, and `141cb6f` changed only `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (documentation, no code) before the approval, because the orchestrator dispatches allowed it; history is not rewritten (the review records cite the SHAs); branch-finish §1 reports this check red with this row as the accepted exception, and the PR body names it; lesson L655 |
| hand-off | T7 | claude:opus-5-5 (orchestrator, ARC) | `fb904f107c` | contract SHA = Fork SHA; next BE (Mikael) and FE (Mikael); ARC stops until T16 and T19 | – | orchestrator check: commit exists, tree clean, `shasum -a 256` of the migration = `_prisma_migrations.checksum` on both databases (finished, not rolled back), no `DROP INDEX`, shared `po.schema.test.ts` 135 pass; worker gaps: the repair ran on 0 allocations (T13 tests seeded rows), the RED run of the new shared tests against the old schema was refused by the permission layer |
| rehearsal | T23 | claude:opus-5-5 (orchestrator, ARC) | `37876af1f9` (unchanged) | fresh read-only `pg_dump -Fc` of production `mandalika`, `flamboyan`, `performance` (server at `6ce6ff131`, `PGOPTIONS=default_transaction_read_only=on`, through the SSH ControlMaster) → local clones `d9reh_<db>`; `/tmp/po-cancel-allocation-unit/rehearsal/rehearse.sh`: (A) every folder before `20261224120000_po_allocation_cancel_unit`, (B) the injected-failure copy, 6.3.1 and 6.3.2 checks, `migrate resolve --rolled-back`, (C) the real file; `bun run --cwd apps/api test:migration` | 0 | All three clones: deploy B exit 1 with one unfinished row for the D9 folder (the older rows carry `rolled_back_at`), no column `cancelled_line_qty`, no table `po_allocation_cancel_repairs`, sum of allocation `cancelled_qty` unchanged; resolve exit 0; real file byte-identical, deploy C exit 0, status up to date, checksum `e8cdd553a467ae42…` on each. Definitions as data.md step 5. mandalika: 725 PO lines all without a ratio, 46 allocations, sum `cancelled_qty` 2035000.00 before and after (`cancelled_line_qty` sum 2035000.00), eligible 0, changed 0, audit 0, over-allocated 0, closed lines in scope 0, negative manual part 0. flamboyan: 0 allocations; all counts 0. performance: 88 lines without a ratio, 1 allocation, sum 0.00 before and after, eligible 0, changed 0, audit 0, over-allocated 0; negative manual part 1 (Q-R23b read-only report): PO `manual-16-2026-10` line `manual-16-2026-10-125` (manual 0.00, line cancelled 300.00, allocation cancels 0), unchanged. No raise. Production has no line with a ratio yet (item:migrate sets 1/1, `stage-item-keys.ts:85`), so the repair changes nothing at release 1; the item:migrate data step was not run on the clones (its mapping files are not kept), and it cannot make a row eligible. Deviation, clone only: production ran 17 QC migrations of main under their old names, and `staging` holds them renamed (`20261221090000` to `20261222090400`); the first deploy A failed P3018 (`QC_COUNT_DIFFERENCE` exists). The clones marked the 17 renamed folders `--applied` before deploy A (map `/tmp/po-cancel-allocation-unit/rehearsal/rename-map.txt`). This is a release 1 blocker outside D9, for the release owner (L657). test:migration 1445 pass 0 fail |
| launch | T24 | claude:sonnet-5-5 (Orca worker, dispatch ctx_e635fb29b6b7) | `8b33324f58` | spec `/tmp/po-cancel-allocation-unit/spec-arc-T24.md` | – | records: module docs `implemented`, PRD row `qa / QA`, the Cancel PO Postman entry, the 200-example parse script |
| task | T24 | claude:sonnet-5-5 (Orca worker, dispatch ctx_e635fb29b6b7) | `8a2b0f6aab` → `82720cb860` | scratch parse of every stored 200 example with `ResponsePurchaseOrderSchema`; `postman:validate`; `lessons.ts check`; `check:workflow` | 0 / 0 / 0 / 0 | module docs `implemented`, PRD row `qa / QA`, Cancel PO Postman entry from the C7 close step; 20 links resolve; the legacy cross-link sits at `apps/api/docs/application/purchase/po/README.md:65`; a broken `DATABASE.md` link at that README :448 is older than D9 and stays; orchestrator rerun `postman:validate` exit 0 |
| hand-off | T25 | claude:opus-5-5 (orchestrator, ARC) | `82720cb860` | – | – | records SHA `82720cb860`; rehearsal counts in row T23 (all repairs 0, one read-only negative manual line in performance); next QA (Mikael): T26 O7 baseline, T27 CODE branch review, the QA report. ARC stops |

### Ledger review-design

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-DESIGN | r1 | codex:gpt-6.2-sol | 7a5685d4e3 → a4319355c6 | DESIGN review, slice D1, effort high | REVISE; high 2, medium 10, low 3 (15 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r1.md` |
| review-DESIGN | r2 | codex:gpt-6.2-sol | c659acc10e → 37c8c0db30 | DESIGN review, slice D1, effort high | REVISE; high 1, medium 9 (10 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r2.md` |
| review-DESIGN | r3 | codex:gpt-6.2-sol | de2f09ea48 → 063aacca87 | DESIGN review, slice D1, effort high | REVISE; high 1, medium 5, low 1 (7 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r3.md` |
| review-DESIGN | r4 | codex:gpt-6.2-sol | 57ed383500 → cfe58a3961 | DESIGN review, slice D1, effort high | REVISE; high 1, medium 4, low 2 (7 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r4.md` |
| review-DESIGN | r5 | codex:gpt-6.2-sol | e8a9f73a5d → 7ee279e08c | DESIGN review, slice D1, effort high | REVISE; medium 2 (2 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r5.md` |
| review-DESIGN | r6 | codex:gpt-6.2-sol | 0a5737e898 → 7835aa4f6d | DESIGN review, slice D1, effort high | APPROVED; low 1 (1 finding, ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r6.md` |
| review-DESIGN | r7 | codex:gpt-6.2-sol | 53222d2f04 → bc51b79547 | DESIGN review, slice D1, delta-only, effort high | APPROVED; low 1 (1 finding, ACCEPTED, fixed without a new round) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-design-r7.md` |

### Ledger review-plan

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-PLAN | r1 | codex:gpt-6.2-sol | 7a5685d4e3 → a4319355c6 | PLAN review, slices P1, P2, effort high | REVISE; high 5, medium 26, low 2 (33 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-plan-r1.md` |
| review-PLAN | r2 | codex:gpt-6.2-sol | c659acc10e → 37c8c0db30 | PLAN review, slices P1, P2, effort high | REVISE; high 1, medium 29, low 2 (32 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-plan-r2.md` |
| review-PLAN | r3 | codex:gpt-6.2-sol | de2f09ea48 → 063aacca87 | PLAN review, slices P1, P2, effort high | REVISE; high 2, medium 13, low 6 (21 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-plan-r3.md` |
| review-PLAN | r4 | codex:gpt-6.2-sol | 57ed383500 → cfe58a3961 | PLAN review, slices P1, P2, effort high | REVISE; high 2, medium 9, low 3 (14 findings, all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-plan-r4.md` |
| review-PLAN | r5 | codex:gpt-6.2-sol | e8a9f73a5d → 7ee279e08c | PLAN review, slices P1, P2, effort high | REVISE; high 1, medium 5, low 1 (7 findings, all ACCEPTED; DE5 text corrected by the orchestrator, msg_289a81f0b527) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-plan-r5.md` |
| review-PLAN | r6 | codex:gpt-6.2-sol | 0a5737e898 → 7835aa4f6d | PLAN review, slices P1, P2, effort high | REVISE; medium 2, low 2 (4 findings, one shared medium; all ACCEPTED) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-plan-r6.md` |
| review-PLAN | r7 | codex:gpt-6.2-sol | 53222d2f04 → bc51b79547 | PLAN review, slices P1, P2, delta-only, effort high | APPROVED; low 2 (2 findings, ACCEPTED, fixed without a new round) | `docs/reviews/2026-12-24-po-cancel-allocation-unit-plan-r7.md` |

### Ledger be

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T8 | claude:opus-5-5 (Orca worker ctx_f81e656ac267) | `fb904f107c` → `6d49745a6f` | serial `src/test/purchase/po/po.active-line-qty.test.ts`; API typecheck; serial `src/test/purchase/po/amend/`; `check:conventions` | 0 / 0 / 0 / 0 | RED (missing export, then 9 fail) → GREEN 14 pass; amend 159 pass; impact set 245 pass; M8-1…M8-7 each red then restored; orchestrator rerun 14 pass; worker choice accepted: the cancel room check calls the same `lineCancelRoomQty` (same result, one rule; inside the T9 function); L493: line cites of `po.service.ts`, `purchase-order.shared.ts`, and the mapper shifted, remap at the records task |
| build | T9 | claude:opus-5-5 (Orca worker ctx_8ead749400fa, stopped at the usage limit), finished by claude:sonnet-5-5 (ctx_af5672ecfbbf) | `6d49745a6f` → `daab0d5af9` | serial `po.cancel-allocation-unit.test.ts`; API typecheck; `check:conventions` | 0 / 0 / 0 | RED 17 fail → GREEN 25 pass; M9-1…M9-18 each red then restored (M9-12, M9-13 in a scratch worktree, removed); AC29 (2) and the BR15 order test were green at the baseline (the mutants M9-4, M9-8, M9-15, M9-17 prove they discriminate); report `/tmp/po-cancel-allocation-unit/be/t9-report.md` |
| fix | T9 | claude:sonnet-5-5 (ctx_af5672ecfbbf, dispatch ctx_5d3568fe2e2a) | `daab0d5af9` → `3645d721aa` | serial `src/test/purchase/po/` + `tracking.quantity-flag.test.ts`; API typecheck | 0 / 0 | the orchestrator run of the PO folder on `daab0d5af9` had 2 fail (`po.wo-locks` remainder cancel lock, `candidates.merge-lock-order` deadlock): the tests sent the old cancel body, so the BR16 422 came before the locks; requests now send `cancel_unit: "LINE"`, every lock and deadlock assertion kept, no code change; folder 1361 pass, 0 fail; orchestrator rerun of the three files 33 pass. Rule for the next be tasks: run the whole PO test folder, not only the row files |
| build | T10 | claude:sonnet-5-5 (Orca worker ctx_96a71b224158) | `3645d721aa` → `8189b3fecb` | serial `po.cancel-close.test.ts`; API typecheck; `check:conventions`; serial `src/test/purchase/po/` + `tracking.quantity-flag.test.ts` | 0 / 0 / 0 / 0 | RED 15 fail → GREEN 20 pass; PO folder 1381 pass, 0 fail; M10-1…M10-9 each red then restored; orchestrator rerun of the two cancel suites 45 pass; report `/tmp/po-cancel-allocation-unit/be/t10-report.md` |
| build | T11 | claude:sonnet-5-5 (Orca worker ctx_573c1febd894) | `8189b3fecb` → `26cbe3d3dc` | serial T11 tests; serial `src/test/purchase/po/amend/`; serial PO folder + `tracking.quantity-flag.test.ts`; API typecheck; `check:conventions` | 0 / 0 / 0 / 0 / 0 | RED then GREEN 21 new tests; amend 180 pass; PO folder 1402 pass, 0 fail; M11-1…M11-5 each red then restored; a cut above capacity answers 422 on `items[i].ordered_qty` (was a plain Error); report `/tmp/po-cancel-allocation-unit/be/t11-report.md` |
| build | T12 | claude:sonnet-5-5 (Orca worker ctx_069e992e68f1) | `26cbe3d3dc` → `3a2dee30a6` | serial T12 tests; serial PO folder + tracking + `forecast/rm` + incoming coverage; API typecheck; `check:conventions` | 0 / 0 / 0 / 0 | 12 readers audited; the `publicAuditSnapshot` leak of `cancelled_line_qty` fixed (RED 2 → GREEN); races R1–R4, deleted draft, and WO list tests green at the baseline and proven by M12-1…M12-6 (each red then restored); 2552 pass, 0 fail; no N4 test change; report `/tmp/po-cancel-allocation-unit/be/t12-report.md` |
| build | T13 | claude:sonnet-5-5 (Orca worker ctx_5608312b0120) | `3a2dee30a6` → `de5f2f2294` | migration test; `test:migration`; serial PO folder + `tracking.quantity-flag.test.ts`; API typecheck; `check:conventions`; `check:arch` | 0 / 0 / 0 / 0 / 0 / 0 | migration test 13 pass; `test:migration` 1432 pass on the second run (the first run had 2 timeouts of 5000 ms in `purchase-index-plans`, pass alone and on rerun: a flake to check at O7); PO folder 1410 pass, 0 fail; M13-1…M13-10 each green, red, green; report `/tmp/po-cancel-allocation-unit/be/t13-report.md` |
| build | T14 | claude:sonnet-5-5 (Orca worker ctx_238c12b65bd0) | `de5f2f2294` → `a00589aa5d` | golden and arch tests; API typecheck; serial PO folder; `check:golden` | 0 / 0 / 0 / 0 | G1–G20 fixture with the user approval (Mikael, 2026-12-25, the D9 change reason); 33 pass; PO folder 1410 pass, 0 fail; M14-1…M14-12 each red then restored; orchestrator rerun 33 pass; report `/tmp/po-cancel-allocation-unit/be/t14-report.md` |
| self-review BE | T15 | claude:sonnet-5-5 (Orca worker ctx_7bb52d5a88bb) | `a00589aa5d` → `8587640049`, `2234931bbc` | `backend-security-review`; serial PO folder; API typecheck; `check:conventions`; `check:security -- --base fb904f107c --head HEAD`; `check:golden --head a00589aa5d` | 0 / 0 / 0 / 0 / 0 / 0 | no finding (0 high, 0 medium, 0 low); `security-quality: PASS (22 changed files, 1 security scope(s))` on both heads; golden ok; PO folder 1410 pass; observation: the cancel has no idempotency_key (A30 non-goal), the version check stops a replay with 409 (AC22); evidence Status PASS |

### Ledger fe

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| build | T17 | claude:opus-5-5 (Orca worker ctx_aa37ac3356fe, stopped at the usage limit), finished by claude:sonnet-5-5 (ctx_a86f2e0ed362) | `fb904f107c` → `ec28091b4f`, `5fd334e4f6` | web `test:logic` (78 files, 854 tests); web `test:ui` (72 files, 934 tests); web typecheck; web gate | 0 / 0 / 0 / 0 | M17-1…M17-4 red by the first worker; the resume worker restored a left-over M17-4 mutant in the tree (never committed: the committed bucket sum adds cents, `cancel-dialog.schema.ts` `sumQuantities`) and ran M17-5…M17-14, each red then green; orchestrator rerun `test:logic src/test/purchase` 93 files, 1283 pass; no report file (the resume worker reported in the message only) |
| self-review FE | T18 | claude:sonnet-5-5 (Orca worker ctx_e99b5f4fd5ff) | `5fd334e4f6` → `20379ef8e4`, `c945067f6a` | `frontend-security-review`; `check:security -- --base fb904f107c --head HEAD` (twice) | 0 / 0 | no finding; `security-quality: PASS (20 changed files, 1 security scope(s))`; evidence `docs/reviews/2026-12-24-po-cancel-allocation-unit-fe-security.md` Status PASS; verify after merge: the cancel route category key (AB4) and 409 before 422 with the BR16 marker (BR11, T9); 7 of 14 M17 rows have no per-row restore log (process low: the final full runs on the committed code are green and the tree is clean); report `/tmp/po-cancel-allocation-unit/fe/t18-report.md` |

### Ledger integration

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| merge | T20 | orchestrator (ARC) | `3c1a7aa130` → `2095348cb4` (merge `c383b226e1`, be), `d84a164b3c` (merge `fb12daf3f8`, fe) | `git merge --no-ff` (no `-m`, no conflict); API typecheck; API build; web typecheck | 0 / 0 / 0 / 0 | integration SHA `d84a164b3c`; the last track hand-off recorded; PRD row `built / ARC` |
| build | T21 | claude:sonnet-5-5 (Orca worker ctx_36ba3fefa661) | `c1baf8af06` → `9b80e94980` | serial integration test; API typecheck; `check:conventions`; serial PO folder + `tracking.quantity-flag.test.ts` | 0 / 0 / 0 / 0 | cases C1–C13, 14 tests (RED without the fixture → GREEN after the record run); fixture JSON recorded by the test (`PO_CANCEL_DIALOG_RECORD=1`), normalized clock and requestId placeholders (T22 and T24 expect them); PO folder 1426 pass, 0 fail; M21-1…M21-7 each red then restored (scratch worktree removed); no production code; report `/tmp/po-cancel-allocation-unit/integration/t21-report.md` |
| build | T22 | claude:sonnet-5-5 (Orca worker ctx_4c4f14a58641) | `8e22514851` → `09ffe194ad` | the row test; web `test:ui purchase/po`; web typecheck; web `check:conventions`; web `check:arch`; serial API PO folder + `tracking.quantity-flag.test.ts` | 0 / 0 / 0 / 0 / 0 / 0 | 37 tests drive PurchaseOrderDetailPage from the T21 fixture (typed and "Batalkan sisa" paths, exact request bodies, C2 resend 409, C7, C8, C11–C13); UI 991 pass; API PO folder 1426 pass; M22-1…M22-6 each red then restored (scratch worktree removed); no production code; report `/tmp/po-cancel-allocation-unit/integration/t22-report.md` |

### Ledger review-code-be

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-CODE | T16 r1 | codex:gpt-6.2-sol high (CLI, 3 slices) | `2234931bbc` | `codex exec -s read-only` | 0 | REVISE (1 high design: the repair reopens a reservation on a closed line; 1 medium: double rounding in SQL; 13 low); user decision Q-D9-2 "Terapkan aturan close", docs `0bf53d7ec4`; record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-be-r1.md` |
| fix | T16 r1 | claude:sonnet-5-5 (Orca worker ctx_f9f9ceb61a0b) | `2234931bbc` → `06cc4cfada`, `ebf0b1e1b3` | `test:migration`; serial PO folder; tracking flag, `forecast/rm`, golden, arch; API typecheck; `check:conventions`; `check:security`; `check:golden` | 0 / 0 / 0 / 0 / 0 / 0 / 0 | the migration replays the close rule on closed lines (Q-D9-2; open quantity from the coverage CTE in SQL), rounds half up in whole cents, writes `repaired_at` in UTC; new checksum `07f1eaf824…`; lesson L656 (D9 branch); `test:migration` 1442 pass; orchestrator recreated `flamboyan_pocancel` and `_test`, `migrate deploy` 0 on both, checksum matches, cancel suites 47 pass; G9 runner and G12 step changed: user confirmation of the golden change is owed at the PR |
| review-CODE | T16 r2 | codex:gpt-6.2-sol high (CLI, 2 slices, delta-only) | `ebf0b1e1b3` | `codex exec -s read-only` | 0 | REVISE (1 medium: the audit misses rows where only `cancelled_line_qty` changes; 5 low); the Q-D9-2 replay and the whole-cent rounding are right; record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-be-r2.md` |
| fix | T16 r2 | claude:sonnet-5-5 (Orca worker ctx_f9f9ceb61a0b, dispatch ctx_217162f88128) | `ebf0b1e1b3` → `b1448fd3a6`, `dcd1a00ebe` | `test:migration`; serial PO folder and tracking, `forecast/rm`, golden, arch (scratch database); API typecheck; `check:conventions`; `check:security`; `check:golden` | 0 / 0 / 0 / 0 / 0 / 0 | one audit row per updated allocation; the audit table gains `old_cancelled_line_qty` and `new_cancelled_line_qty` (schema.prisma `POAllocationCancelRepair` too); new checksum `147f606aa2…`; `test:migration` 1445 pass; orchestrator recreated both track databases, `migrate deploy` 0, checksum matches, repair-audit and close suites 23 pass; data.md updated by the orchestrator |
| review-CODE | T16 r3 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `dcd1a00ebe` | `codex exec -s read-only` | 0 | APPROVED (0 high, 0 medium, 1 low: a migration comment); the low is fixed without another round (user decision); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-be-r3.md` |
| fix | T16 r3 | claude:sonnet-5-5 (Orca worker ctx_f9f9ceb61a0b, dispatch ctx_4788f56864fb) | `dcd1a00ebe` → `46447fd1f2`, `c383b226e1` | `test:migration`; repair-audit test; `check:security`; `check:golden` | 0 / 0 / 0 / 0 | R3-F1 fixed (a comment only); final migration checksum `e8cdd553a467ae42…`; orchestrator recreated both track databases, `migrate deploy` 0, checksum matches |
| hand-off | T16 | orchestrator (be track settled) | `c383b226e1` | – | – | be READY, not merged; APPROVED at r3 `dcd1a00ebe`, head `c383b226e1` after the low fix (user decision); next ARC (T20) |

### Ledger review-code-fe

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-CODE | T19 r1 | codex:gpt-6.2-sol high (CLI, 2 slices) | `c945067f6a` | `codex exec -s read-only` | 0 | REVISE (4 medium, 13 low); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r1.md`; F1-R1-F9 and F2-R1-F8 rejected (the ledger is on the plan branch) |
| fix | T19 r1 | claude:sonnet-5-5 (Orca worker ctx_e99b5f4fd5ff, dispatch ctx_24e967d4b37b) | `c945067f6a` → `3a64096612`, `8680b0b26b` | web `test:logic src/test/purchase`; web `test:ui src/test/purchase`; web typecheck; web `check:conventions`; `check:security -- --base fb904f107c --head HEAD` | 0 / 0 / 0 / 0 / 0 | 14 fixed, F2-R1-F5 confirmed by a mutation (test only), 2 rejected as disposed; RED 4 logic and 9 UI → GREEN 1291 logic and 1479 UI tests; 6 mutations red then restored; security PASS (21 files); one test append by a heredoc (process deviation); orchestrator rerun of the PO component UI tests 739 pass; visual evidence of the dialog is owed at the live QA (no live server in the track) |
| review-CODE | T19 r2 | codex:gpt-6.2-sol high (CLI, 2 slices, delta-only) | `8680b0b26b` | `codex exec -s read-only` | 0 | REVISE (5 medium); round 1: 11 fixed, 4 partly fixed, 2 rejections stand; record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r2.md` |
| fix | T19 r2 | claude:sonnet-5-5 (Orca worker ctx_e99b5f4fd5ff, dispatch ctx_9453da1992cf) | `8680b0b26b` → `56afa17aeb`, `084c8bcc69` | web `test:logic src/test/purchase`; web `test:ui src/test/purchase`; web typecheck; web `check:conventions`; `check:security` | 0 / 0 / 0 / 0 / 0 | 5 of 5 fixed; RED 2 logic and 6 UI → GREEN 1293 logic and 1485 UI tests; 5 mutations red then restored; security PASS (21 files); a 403 keeps the existing "Periksa Akses" notice |
| review-CODE | T19 r3 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `084c8bcc69` | `codex exec -s read-only` | 0 | APPROVED (0 high, 0 medium, 2 low; round 2: 5 of 5 fixed); the lows are fixed next and a one-slice delta round covers the head; record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r3.md` |
| fix | T19 r3 | claude:sonnet-5-5 (Orca worker ctx_e99b5f4fd5ff, dispatch ctx_751f759a324a) | `084c8bcc69` → `be0e7d94af`, `ca12e6c227` | web `test:logic src/test/purchase`; web `test:ui src/test/purchase`; web typecheck; web `check:conventions`; `check:security` | 0 / 0 / 0 / 0 / 0 | 2 lows fixed; RED 1 UI → GREEN 1293 logic and 1486 UI tests; 1 mutation red then restored; security PASS (21 files) |
| review-CODE | T19 r4 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `ca12e6c227` | `codex exec -s read-only` | 0 | REVISE (1 medium on the new "Coba lagi" path: a stale bound and version after a successful retry); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r4.md` |
| decision | review loop | user (2026-12-25, "Lewati ronde low-only") | – | – | – | After a per-track CODE review is APPROVED (no high, no medium), its lows are fixed without another per-track round; the T19 hand-off SHA is the head after those fixes, and the branch CODE review (T27) covers it. A round with a medium still gets its next round |
| fix | T19 r4 | claude:sonnet-5-5 (Orca worker ctx_e99b5f4fd5ff, dispatch ctx_03c8c41178c7) | `ca12e6c227` → `02b6d24d9a`, `84560d3908` | web `test:logic src/test/purchase`; web `test:ui src/test/purchase`; web typecheck; web `check:conventions`; `check:security` | 0 / 0 / 0 / 0 / 0 | R4-F1 fixed ("Coba lagi" applies the newest view through the 409 recovery path); RED 1 UI → GREEN 1293 logic and 1487 UI tests; 1 mutation red then restored; one UI run failed once in `candidates-card` AC24 (an untouched file) and passed on rerun: a flake to check at the O7 baseline |
| review-CODE | T19 r5 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `84560d3908` | `codex exec -s read-only` | 0 | REVISE (1 medium: a retry GET during a save resets the shown quantities); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r5.md` |
| fix | T19 r5 | claude:sonnet-5-5 (Orca worker ctx_e99b5f4fd5ff, dispatch ctx_e11d367c030b) | `84560d3908` → `963480ae3a`, `1857aff24c` | web `test:logic src/test/purchase`; web `test:ui src/test/purchase`; web typecheck; web `check:conventions`; `check:security` | 0 / 0 / 0 / 0 / 0 | R5-F1 fixed (retry read and save never overlap); RED 2 UI → GREEN 1293 logic and 1489 UI tests; 2 mutations red then restored; security PASS (21 files) |
| review-CODE | T19 r6 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `1857aff24c` | `codex exec -s read-only` | 0 | REVISE (1 medium: the retry read checks the last render, not the slot phase; 1 low); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r6.md` |
| fix | T19 r6 | claude:sonnet-5-5 (Orca worker ctx_e99b5f4fd5ff, dispatch ctx_03d73051f6d1) | `1857aff24c` → `a4cd67f527`, `b748584be0` | web `test:logic src/test/purchase`; web `test:ui src/test/purchase`; web typecheck; web `check:conventions`; `check:security` | 0 / 0 / 0 / 0 / 0 | R6-F1 and R6-F2 fixed; RED 1 UI → GREEN 1293 logic and 1490 UI tests; 1 mutation red then restored; security PASS (21 files) |
| review-CODE | T19 r7 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `b748584be0` | `codex exec -s read-only` | 0 | APPROVED (0 high, 0 medium, 1 low); the low is fixed without another round (user decision); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-fe-r7.md` |
| fix | T19 r7 | claude:sonnet-5-5 (Orca worker ctx_e99b5f4fd5ff, dispatch ctx_083f8f1a31e1) | `b748584be0` → `37fa9f6796`, `fb12daf3f8` | web `test:logic src/test/purchase`; web `test:ui src/test/purchase`; web typecheck; web `check:conventions`; `check:security` | 0 / 0 / 0 / 0 / 0 | R7-F1 fixed (test only, a mutation proves the bounded wait fails fast); 1293 logic and 1490 UI tests; security PASS (21 files) |
| hand-off | T19 | orchestrator (fe track settled) | `fb12daf3f8` | – | – | fe READY, not merged; head `fb12daf3f8` (APPROVED at r7 `b748584be0` plus the low fix, user decision); next ARC (T20); visual evidence of the dialog is owed at the live QA |

### Ledger verify

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| baseline | T26 | claude:opus-5-5 (orchestrator, QA) | `74e2963530` | `check:bun`; api `gate`; shared `gate`; api `test`; api `test:migration`; web `gate`; web `test:ui`; `check-parity --strict`; `git fetch origin main staging`; `check:security --base 72f15a9da9 --head HEAD` | 0 / 0 / 0 / 0 / 1 → 0 / 0 / 0 / 0 / 0 / 0 | api 13569 pass 0 fail; migration first run 1445 pass, 1 fail: the beforeEach hook of `qc-penyerahan-to-handovers.migration.test.ts` timed out at 120 s (not a D9 file); the file alone 20 pass, the full `test:migration` again 1445 pass 0 fail; web logic 7176, arch 13, UI 6572 pass; parity 0 error; `security-quality: PASS (91 changed files, 2 security scope(s))`. Evidence match by scope: be file newest line `46447fd1f2` → HEAD has no non-test change in apps/api or packages (only the T21 test and its fixture); fe file newest line `37fa9f6796` → HEAD has no non-test change in apps/web (only the T22 test); same findings (none), so both evidence files stand and no update runs |
| final verify | branch-finish §2 | claude:opus-5-5 (orchestrator, QA) | `702c3b5341` | the T26 command set; branch-finish §1: `check-protected-branch --base staging`, `check:positions`, `check-commit-msg`, `check:workflow`, `check:plan-gate` | see evidence | check:bun, api gate, shared gate, web gate (logic 7177, arch 13), web `test:ui` 6596, parity, security PASS (101 files, 2 scopes): exit 0. api `test` 13570 pass, 1 fail: `warehouse/stock-opname/item-opname.start.test.ts:271` (BR58, `started_at` 1 ms before the movement `created_at`); not a D9 file (no D9 change under warehouse); the file alone failed 1 of 3 runs → a flaky test on `staging`, reported to the user. `test:migration` first run 1 hook timeout in `qc-penyerahan-to-handovers.migration.test.ts` (as in T26), rerun 1445 pass 0 fail. Gate: protected-branch 0, positions 0 errors, commit-msg ok, workflow 0 error; plan-gate 1 = the recorded exception (user 2026-12-25, "Pengecualian tercatat") |

### Ledger review-code-branch

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-CODE | T27 r1 | codex:gpt-6.2-sol high (CLI, 2 slices) | `74e2963530` | `codex exec -s read-only` | — | launched: X1 integration of the cancel contract, X2 migration, records, lesson L657 and its skill line |
| review-CODE | T27 r1 | codex:gpt-6.2-sol high (CLI, 2 slices) | `74e2963530` | `codex exec -s read-only` | 0 / 0 | REVISE (1 high design, 1 medium, 11 low); X1-R1-F1 set to low (the resend keeps its `expected_version`, so a committed first PATCH answers 409); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-branch-r1.md` |
| fix | T27 r1 (ARC part) | claude:opus-5-5 (orchestrator, ARC) | `687c47055d` → the commit of this row | `lessons.ts check`; rehearsal rerun `/tmp/po-cancel-allocation-unit/rehearsal/rehearse.sh <db>` on the three clones | 0 / 0 / 0 / 0 | X2-R1-F1 data.md step 6 (release 1 runbook owns the order, L657 prerequisite); X2-R1-F6, F7 lesson L657 and the `branch-finish` line; X2-R1-F2, F3 script reads the folder name, one log per attempt, ratio scope and either-column audit metrics: all three clones deploy B exit 1, resolve 0, deploy C 0, checksum `e8cdd553a467ae42…`, ratio scope 0 lines, audit 0, sums unchanged, the one performance negative manual line unchanged |
| fix | T27 r1 | claude:sonnet-5-5 (Orca worker, dispatch ctx_abaf7f4b1a1c) | `7bad3dbd9e` → `28e992bbd8`, `2c17446c73` | web `test:ui src/test/purchase/po`; api T21 test; web and api typecheck; web `check:conventions`; `postman:validate`; `check:security` | 0 / 0 / 0 / 0 / 0 / 0 | X1-R1-F1 dialog lock (RED 1 of 38, then GREEN), F2 C11 422 web test, F3 `detail_after` per 200 step in the fixture (no other value changed) and the GET-after-PATCH agreement in both tests, F4 C-to-G mapping comments, F5 neutral conflict text on 7 callers, F6 and X2-R1-F4, F5 Postman; fe evidence re-review line; orchestrator rerun web `test:ui src/test/purchase/po` 1012 pass exit 0 |
| review-CODE | T27 r2 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `2c17446c73` | `codex exec -s read-only` | — | launched; delta `74e2963530..2c17446c73` |
| review-CODE | T27 r2 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `2c17446c73` | `codex exec -s read-only` | 0 | APPROVED (3 low; R2-F2 no change: ratio scope 0 on every clone); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-branch-r2.md`; lows R2-F1 and R2-F3 fixed without a round |
| fix | T27 r2 lows | claude:sonnet-5-5 (Orca worker, dispatch ctx_5e196f4ba8b8) | `4d58818bfc` → `17776d1297`, `abb2ce9294` | web `test:ui src/test/purchase/po`; web typecheck; `check:conventions`; `postman:validate`; `check:security` | 0 / 0 / 0 / 0 / 0 | R2-F1 the dialog lists "Akan dikirim ulang" with the SKU and quantity of the saved payload (RED 1 of 56, then 56 pass); R2-F3 the C11 example URL uses `pcdlg-po-11`; fe evidence re-review line; slip: two file edits by heredoc and python instead of Edit (same content, accepted); orchestrator rerun `po.cancel-dialog.integration.test.tsx` 56 pass exit 0 |
| review-CODE | T27 r3 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `b93e041a96` | `codex exec -s read-only` | 0 | APPROVED (2 low on the new conflict message: the text when every line has Open 0, the `Alert` component); covers the code after r2 (QA fixes, LQ-F1); lows fixed without a round; record `docs/reviews/2026-12-24-po-cancel-allocation-unit-code-branch-r3.md` |
| fix | T27 r3 lows | claude:sonnet-5-5 (Orca worker, dispatch ctx_8f8e73621608) | `b702f96240` → `bb2be6a7a0`, `de8a9c3acb` | web `test:ui` PO; web typecheck; `check:conventions`; `check:security` | 0 / 0 / 0 / 0 | R3-F2 the reload notice uses `Alert` (warning); R3-F1 "PO ini tidak punya qty open lagi. Tutup dialog ini." when every line has Open 0; RED first; 1024 UI pass |

### Ledger qa

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| task | T28, T29 | claude:sonnet-5-5 (Orca worker, dispatch ctx_c84e413bf1ac) | `6add104845` → `312bd47aaa` | api `src/test/purchase/po/` + `src/test/golden/`; web `test:ui src/test/purchase/po`; api `test:migration`; web `test:logic` PO; shared `po.schema` | 0 / 0 / 0 / 0 / 0 | QA report: BB1–BB46 PASS (AC1–AC36 and permission, state, negative cases), WB1–WB29 PASS (BR1–BR16, AB1–AB10, D09, H06, D11), 0 FAIL; both evidence files PASS by code scope; branch review r2 APPROVED; open low Q2 (final verify at branch-finish §2) and Q3 (browser part waits for the user's yes, 13 UI rows) |
| self-review QA | T30 | claude:opus-5-5 (orchestrator, QA) | `312bd47aaa` | grep of AC1–AC36 and BR1–BR16 in the QA report; ledger self-review rows | 0 | every AC has a BB case, every BR has a WB row; self-review rows: SA (617–631), ARC T4 (633), BE T15 (678), FE T18 (685); findings Q1 fixed, Q2 and Q3 open low with owners |
| review-QA | T30 r1 | codex:gpt-6.2-sol high (CLI, 1 slice) | the commit of this row | `codex exec -s read-only` | — | launched: QA final review (`.agents/prompt-review.md` → Team mode) |
| review-QA | T30 r1 | codex:gpt-6.2-sol high (CLI, 1 slice) | `0024dc1140` | `codex exec -s read-only` | 0 | REVISE (5 medium: QA cases that claim PASS without a matching assertion, BB23, BB39, BB43, WB11, WB26; 6 low incl. the dialog shows `2 LINE` instead of the line unit); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-qa-final-r1.md`; QA1-F11 fixed in this commit |
| fix | T30 r1 | claude:sonnet-5-5 (Orca worker, dispatch ctx_e8cf5d15dc33) | `33ced6716e` → `3125bef839`, `afbcd741be`, `192cac028c` | web `test:ui` and `test:logic` PO; api PO route file; web typecheck; `check:conventions`; `postman:validate`; `check:security` | 0 / 0 / 0 / 0 / 0 / 0 / 0 | QA1-F1 to F5 new assertions, QA1-F6 the resend list shows the line unit (ROLL), RED 1 then 56 pass, QA1-F7 Postman space; report updated (QA1-F8 to F10, 18 UI rows browser-pending); AB10 old-tab part stays not proven (Q4, low) |
| review-QA | T30 r2 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `cb922a5dbf` | `codex exec -s read-only` | 0 | REVISE (2 medium on report claims BB23 and WB26, 2 low); QA2-F1, F2, F4 fixed by the orchestrator (QA) in `528f341f9c`; QA2-F3 to a worker; record `docs/reviews/2026-12-24-po-cancel-allocation-unit-qa-final-r2.md` |
| fix | T30 r2 QA2-F3 | claude:sonnet-5-5 (Orca worker, dispatch ctx_5f4e4fdf0cfe) | `c6d9ef5f23` → `4c44cec99b`, `d1df401e03`, `e6fd6bdde3` | web `test:ui` and `test:logic` PO; web typecheck; `check:conventions`; `check:security` | 0 / 0 / 0 / 0 / 0 | the resend list reads the line view stored with the payload; new test `cancel-dialog.test.tsx:569-594` (amend ROLL → PCS, version 3 → 4, the list keeps 2 ROLL), RED then GREEN; 1015 UI and 865 logic pass; QA row BB23 cites it |
| review-QA | T30 r3 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `e6fd6bdde3` | `codex exec -s read-only` | 0 | REVISE (1 medium BB23 claim, 4 low report details); all fixed by the orchestrator (QA) in `7630244539`; record `docs/reviews/2026-12-24-po-cancel-allocation-unit-qa-final-r3.md` |
| review-QA | T30 r4 | codex:gpt-6.2-sol high (CLI, 1 slice, delta-only) | `d3b9df0269` | `codex exec -s read-only` | 0 | APPROVED (3 low, fixed by the orchestrator without a round: WB13 cites the full R4 title, Environment points to the r2 fix run, this row names the delta as the QA report, the review record, and the ledger); record `docs/reviews/2026-12-24-po-cancel-allocation-unit-qa-final-r4.md` |
| decision | end stop | user (AskUserQuestion, 2026-12-25) | `81cbaead61` | — | — | "Uji browser dulu": the browser run of the 18 UI rows and the old-tab part of WB26 runs before the PR (Haiku subagent, screenshots checked by the orchestrator); "Setujui": the golden change of G9 (the production guard) and G12 (one step for the manual check and the 100 PCS partial cancel), expected values G1–G20 unchanged, label `golden-fixture-approved`; "Push + draft PR ke staging" after QA |
| launch | live QA env | claude:sonnet-5-5 (Orca worker, dispatch ctx_86c559dec0c5) | `81cbaead61` | spec `/tmp/po-cancel-allocation-unit/spec-liveqa-env.md` | — | database `flamboyan_pocancel_live_test` with the C1–C13 seeds, D9 API :3110, D9 web :3111, old staging web :3112 |
| browser QA | T28 browser part | claude:haiku (subagent) + orchestrator screenshot check | `81cbaead61` (env), `702c3b5341` code | Orca browser tab beside the session (user confirmed visible); D9 web :3111, old staging web :3112, API :3110 on `flamboyan_pocancel_live_test`; screenshots `/tmp/po-cancel-allocation-unit/liveqa/shots/` | — | PASS: login; C1 partial 1 ROLL (dialog units ROLL, WO room 2 ROLL, stored 1 ROLL); C7 close (status CANCELLED, open 0; the form shows the split and sends the empty split, as BR8); C11 the close checkbox is disabled with its reason (Incoming), partial 40 stored; old web: a 0 entry and a 3-decimal entry refused by the form with no PATCH, an old body refused 422 "Halaman sudah usang. Muat ulang halaman, lalu ulangi pembatalan." with nothing stored. FAIL LQ-F1 (D9 regression): a 409 from a second tab reloads the dialog at once and the notice "Versi PO ini sudah berubah." disappears (`cancel-dialog.tsx:127-131`; staging kept it until the user reloaded). Low LQ-F2: the MANUAL field holds 0.019999999552965164 after the close of C7. Not D9: the old web shows an English bound message "Value must be less than or equal to 0,1." (staging code, replaced by the release); a direct load of the PO detail URL stays on "Memuat ..." in this dev setup (navigation works). Not run in a browser: BB23 (a lost answer), BB39 (needs a `localOrder`-only account) → component evidence |
| launch | live QA fix | claude:sonnet-5-5 (Orca worker) | HEAD | spec `/tmp/po-cancel-allocation-unit/spec-liveqa-fix.md` | — | LQ-F1, LQ-F2 |
| fix + browser recheck | LQ-F1, LQ-F2 | claude:sonnet-5-5 (Orca worker, dispatch ctx_7e678e556118) + claude:haiku (subagent) | `5309a0ad7c` → `e1e1444d4b`, `b93e041a96` | web `test:ui` and `test:logic` PO; web typecheck; `check:conventions`; `check:security`; browser recheck on C3 | 0 / 0 / 0 / 0 / 0 / PASS | LQ-F1 the dialog keeps "PO sudah berubah. Data terbaru sudah dimuat." after the reload that follows a 409 until an input changes (6 RED then GREEN; 1022 UI pass; browser recheck PASS, shots `recheck-tab1-after-409*.png`); LQ-F2 not reproduced in code (the close works in cents, a float32 regression test kept) |
| task | T28 browser part | claude:opus-5-5 (orchestrator, QA) | `a871a29c96`, `c07778d45c` | — | — | QA report: browser run recorded, WB26 PASS (old tab in the browser), Q4 closed, 46 BB and 29 WB PASS, Result PASS |
