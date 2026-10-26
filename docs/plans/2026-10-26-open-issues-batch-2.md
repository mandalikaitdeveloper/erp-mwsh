# Plan: open issues batch 2

Date: 2026-10-26 · Branch: `feature/open-issues-batch-2` (flow §2.0) · Tier: Full (both tracks,
three modules, two migrations)
Modules: `inventory` (FG reject), `rbac` (division; later role and permission), `purchase` (later
PO approval), web shell and `DataTable` (`apps/web/src/components/ui/table/`)

## Change brief

Close the open GitHub issues on one branch, in the order the user chose (2026-10-26 13:50):
#141 → DataTable height bug (user report, no issue) → #114 → #135 → #136 → #110 and #111.
Part A (T1–T13) has no business-rule question and runs from the design notes below. T14 is the Part B design step. Part B
(#110, #111) is Full tier with open business rules: `feature-design` writes
`docs/modules/rbac/` and the purchase approval section, the user approves them, then a plan
addendum (§B) adds its tasks. Part B starts only after the Part A tasks are committed.
Non-goals: #131 (needs production data access; stays open), WO candidate approval hierarchy
(user decision 2026-10-26: WO keeps the permission check only), reject month zone (UTC stays,
see N4), dark mode.

### Design notes (Part A)

- **#141 pending state** (user choice 2026-10-26: global pending component + top bar).
  `router.tsx:31-39` sets no `defaultPendingComponent`, `defaultPendingMs`, or
  `defaultPendingMinMs`; 52 file routes use `loader` + `ensureQueryData`; 10 set their own
  `pendingComponent`. Fix: `src/components/route-pending.tsx` (`RoutePending`, page skeleton on
  `Skeleton`), registered as `defaultPendingComponent` with `defaultPendingMs: 300` and
  `defaultPendingMinMs: 300` (TanStack Router 1.170 options). The topbar shows a 2px progress
  bar (`bg-primary`, `role="progressbar"`) while `useRouterState({ select: s => s.status })`
  is `pending`. Error presentation (user choice): the route loader keeps `RouteError`; the
  in-page refetch error of the RM and FG stock lists renders the same `RouteError` with
  `reset={refetch}`, so both failures look the same. Per-route pending components stay.
- **DataTable height bug** (user report 2026-10-26 14:00: on a landscape or short viewport
  the table footer and pagination are cut off). Causes: `app/(application)/route.tsx:118`
  shell `h-screen` with `__root.tsx:46` `<html class="overflow-hidden">`, so on a mobile or
  tablet landscape browser the shell is taller than the visible area and the bottom of `<main>`
  hides behind the toolbar [Likely]; `components/ui/table/data.tsx:370` scroll box
  `max-h-[600px]` is taller than `<main>` on a short screen, so the `tfoot`
  (`data-table-grid.tsx:292`, not sticky) and the pagination below the box need two nested
  scrolls [Likely]. Fix (N1): shell `h-dvh`, column `min-h-0`; scroll box
  `max-h-[min(600px,calc(100dvh-14rem))] min-h-56`; `tfoot` `sticky bottom-0 z-20`.
  `VIRTUAL_INITIAL_RECT` stays 600 (an estimate only).
- **#114 hidden Divisions.** Hidden = `deleted_at` set (`schema.prisma:138-153`);
  `listDivisions` (`division.service.ts:75-90`) and the tree always filter `deleted_at: null`;
  `PATCH /:id/visibility?action=show` exists (`division.route.ts:42-48`) and the FE service has
  `changeVisibility(id, "show")` (`division.service.ts:33-35`) with no caller. Contract: add
  `visibility: z.enum(["active","hidden","all"]).default("active")` to `QueryDivisionSchema`
  (`include_system` pattern, `position.schema.ts:33`); `hidden` and `all` need
  `system:division:manage` or `is_system`, else 403 (the list route stays on
  `requireAnyPerm(...RBAC_READ_KEYS)`; the service receives the actor). FE: a "Divisi
  tersembunyi" section in the org-chart panel (list query `visibility: "hidden"`,
  `useActionDivision().show`, `<Can perm={divisionManage}>`), invalidates
  `DIVISION_DEPENDENTS`. Why an enum, not `include_hidden`: the screen lists hidden rows only;
  a boolean would force a browser filter (FU06).
- **#135 reject numbering.** `nextDocumentNumber` (`reject.service.ts:100-113`) takes
  `pg_advisory_xact_lock` inside the posting transaction; the lock lives until commit, after the
  stock row locks. Fix (N2): table `stock_document_sequences` (`document_type` enum
  `StockDocumentSequenceType { RJF, RJR }`, `period_key VarChar(6)`, `next_value Int`,
  `updated_at`, PK `(document_type, period_key)`, CHECK `next_value BETWEEN 1 AND 100000`;
  the allocator's `WHERE next_value <= 99999` keeps the stored value inside the CHECK, so the
  last number of a month is `99999` and the next call gets the domain error, PLAN r1 F1), the
  `purchase_document_sequences` pattern (`schema.prisma:1512-1520`,
  `purchase.coverage.shared.ts:215-227`). The number is allocated in its own short transaction
  that commits before the posting transaction starts, so no stock lock waits on it. A failed
  posting leaves a gap; the number stays unique (`document_number @unique`). The migration
  backfills `next_value` per type and month from the existing `stock_condition_documents`.
  Format `RJF-YYYYMM-00001` is unchanged.
- **#136 attachment churn.** `uploadAttachment` (`reject.service.ts:371-432`) caps active rows
  at 30 (`DOCUMENT_ATTACHMENT_MAX_ACTIVE`); `removeAttachment` (`:446-481`) tombstones and keeps
  the S3 object. Fix: (a) `DOCUMENT_ATTACHMENT_MAX_TOTAL = 90` in the shared
  document-attachment schema; the limit check counts every row of the document (active and
  tombstoned), error `DOCUMENT_ATTACHMENT_TOTAL_REACHED` (400); (b) column
  `object_purged_at DateTime?` on `stock_document_attachments` with index
  `(deleted_at, object_purged_at)`; (c) repeatable job `STOCK_ATTACHMENT_PURGE` (daily 02:30
  Asia/Jakarta, fixed `jobId`, `activity-log` pattern with a Redis `SET NX` lock) that deletes
  the S3 object of each tombstone older than `STOCK_ATTACHMENT_RETENTION_DAYS` (env, default
  30) and sets `object_purged_at`; download of a tombstoned attachment already returns 404
  (verify in T10, N3). No rate limiter: the cap bounds the storage cost.

### Codebase findings

- Exists: `RouteError` (`apps/web/src/components/route-error.tsx:15`), `Skeleton`
  (`components/ui/skeleton.tsx`), `TableSkeleton`, Radix `Progress`;
  `zQueryBool` and `include_system` (`position.schema.ts:33`, `position.service.ts:67`);
  `changeVisibilitiesDivision` rules (`division.service.ts:198-232`); `useActionDivision`
  (`use.division.ts:52-76`); `nextPurchaseReceiptNumber` allocator; `deleteObject`
  (`lib/s3.ts:26-32`); `bootstrapActivityLogCleanup` cron with lock
  (`queues/activity-log.processor.ts:57-67`, `activity-log.queue.ts:36-60`); `rateLimiter`.
- Reuse: all of the above. No new primitive.
- Affected: `router.tsx`, `topbar.tsx`, `app/(application)/route.tsx`, `data.tsx`,
  `data-table-grid.tsx`, RM and FG stock list components and their tests, division shared
  schema, service, controller, route tests, FE division feature, reject service and tests,
  `schema.prisma`, `worker.ts`, `config/queue.ts`, `config/env.ts`.
- Not found: a global navigation indicator; a FE list query for divisions; a sequence table
  for stock documents; an S3 retention job of any kind.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | ui | `apps/web/src/components/route-pending.tsx`, `apps/web/src/router.tsx`, `apps/web/src/components/layout/topbar.tsx`, `apps/web/src/test/components/route-pending.test.tsx`, `apps/web/src/test/components/topbar-progress.test.tsx` | `frontend-route`, `frontend-ui`, `frontend-testing` | FU04, FU02, FU05, FT05, FQ02 | `bun run --cwd apps/web test:ui src/test/components/route-pending.test.tsx src/test/components/topbar-progress.test.tsx` fails first (missing module; progress bar absent when status `idle`, present when `pending`); then passes; `bun run --cwd apps/web typecheck` | – |
| T2 | fe | ui | `apps/web/src/features/inventory/rm/stock/components/index.tsx`, `apps/web/src/features/inventory/fg/stock/components/index.tsx`, their `__tests__/index.test.tsx` | `frontend-ui`, `frontend-testing` | FU04, FQ02 | the two component tests fail first on the new text "Gagal Memuat Halaman" and a "Coba Lagi" click that calls `refetch`; then `bun run --cwd apps/web test:ui src/features/inventory` passes | T1 |
| T3 | fe | ui | `apps/web/src/app/(application)/route.tsx`, `apps/web/src/components/ui/table/data.tsx`, `apps/web/src/components/ui/table/data-table-grid.tsx`, `apps/web/src/test/components/table/data-table-grid.test.tsx` | `frontend-ui`, `frontend-testing` | FU02, FU03, FU04, FQ02 | `data-table-grid.test.tsx` fails first on `tfoot` class `sticky bottom-0`; then passes; `bun run --cwd apps/web test:ui src/test/components/table`; visual: RM stock list at 1024×500 and 390×844 (screenshot, footer and pagination visible) | – |
| T4 | contract | shared contract | `packages/shared/src/rbac/division/division.schema.ts`, `division.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H03 | `cd packages/shared && bun test src/rbac/division` fails first on `visibility: "hidden"` and the default `active`; then passes; `bun run --cwd packages/shared gate` | – |
| T5 | be | endpoint | `apps/api/src/modules/application/rbac/division/division.{service,controller}.ts`, `apps/api/src/test/rbac/division.service.test.ts`, `division.route.test.ts` | `backend-endpoint`, `backend-auth`, `backend-testing` | A04, S01, S05, H04, T01, T02 | service test fails first: `visibility: "hidden"` returns only hidden rows, `"all"` both, actor without `system:division:manage` → 403 for `visibility: "hidden"` and for `visibility: "all"`, `is_system` passes both, `"active"` passes for any RBAC read key; route test: 401, 403 (`account:assign` token with `visibility=hidden` and with `visibility=all`), 200 with the manage token for both; then `cd apps/api && NODE_ENV=test bun test --serial src/test/rbac/division.service.test.ts src/test/rbac/division.route.test.ts` passes | T4 |
| T6 | fe | api-client | `apps/web/src/features/rbac/division/division.{service,queries}.ts`, `use.division.ts`, `apps/web/src/test/rbac/division.service.test.ts`, `rbac.queries.test.ts`, `use.rbac.test.tsx` | `frontend-api-client`, `frontend-testing` | FA02, FD05, FD10, FQ01, FQ07 | tests fail first: `list({ visibility: "hidden" })` exact call; `divisionQueries.hidden()` key `[...RBAC_KEYS.division, "hidden"]`; `useActionDivision().show` sends `action=show` and invalidates `DIVISION_DEPENDENTS`; then `bun run --cwd apps/web test:logic src/test/rbac` passes | T4 |
| T7 | fe | ui | `apps/web/src/features/rbac/division/components/hidden-division-list.tsx`, `org-chart-panel.tsx`, `apps/web/src/test/rbac/hidden-division-list.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FU01, FU04, FU08, FS01, FQ02, FQ04 | UI test fails first: hidden rows render with a "Tampilkan" button only for `system:division:manage`; click calls `show(id)`; empty state "Tidak ada Divisi tersembunyi"; then `bun run --cwd apps/web test:ui src/test/rbac` passes | T6 |
| T8 | contract | migration | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_stock_document_sequences/migration.sql` | `backend-database` | D01, D02, D13 | `bunx prisma migrate dev --create-only --name stock_document_sequences`; SQL reviewed: CHECK constraint and the backfill `INSERT … SELECT` per type and month from `stock_condition_documents` added by hand, no `DROP`; `migrate deploy` on dev and `_test`; `bunx prisma generate`; `bun run --cwd apps/api test:migration` | – |
| T9 | be | service | `apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts`, `apps/api/src/test/inventory/fg/stock/reject/reject.service.test.ts` | `backend-database`, `backend-testing` | D04, D08, D14, S10, T01, T07, T08 | tests fail first: the next number continues after the backfilled max of the month; 10 parallel `create` calls get 10 distinct consecutive numbers (ST-06 extended); 5 parallel `create` calls with one `idempotency_key` post once and the others replay (`replayed: true`); a posting that fails after allocation leaves a gap and the next call takes the next value; a sequence row at `99999` allocates `99999` and the next call throws `STOCK_DOCUMENT_SEQUENCE_EXHAUSTED` (409); `pg_locks` shows no advisory lock during `create`; then `cd apps/api && NODE_ENV=test bun test --serial src/test/inventory/fg/stock/reject` passes | T8 |
| T10 | contract | migration + shared contract | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_stock_attachment_object_purged/migration.sql`, `packages/shared/src/inventory/document-attachment/document-attachment.schema.ts`, `document-attachment.schema.test.ts` | `backend-database`, `backend-endpoint` | D01, D02, H01 | `migrate dev --create-only --name stock_attachment_object_purged` (column + index, no `DROP`); deploy dev and `_test`; `generate`; `test:migration`; `cd packages/shared && bun test src/inventory/document-attachment` fails first on `DOCUMENT_ATTACHMENT_MAX_TOTAL === 90`; `bun run --cwd packages/shared gate` | T8 |
| T11 | be | service | `apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts`, `apps/api/src/test/inventory/fg/stock/reject/reject.service.test.ts` | `backend-security-review`, `backend-testing` | S19, E01, T01, T11 | test fails first: a document with 60 tombstones and 30 active rows → upload 400 `DOCUMENT_ATTACHMENT_TOTAL_REACHED`; 89 rows → upload passes; download of a tombstoned attachment → 404 (N3); then the reject suite passes | T10 |
| T12 | be | jobs | `apps/api/src/modules/application/inventory/fg/stock/reject/purge/purge.{service,queue,processor}.ts`, `apps/api/src/config/queue.ts`, `apps/api/src/config/env.ts`, `apps/api/.env.example`, `apps/api/src/worker.ts`, `apps/api/src/test/inventory/fg/stock/reject/purge.service.test.ts`, `purge.processor.test.ts`, `purge.queue.test.ts` | `backend-jobs`, `backend-testing` | A04, J01, J03, J05, J06, J07, J09, T01, T04 | service test fails first: `purgeTombstonedAttachments({ olderThanDays, limit })` deletes the S3 object (spyOn `deleteObject`) and sets `object_purged_at` for tombstones older than the retention; newer, active, and already purged rows untouched; a failing `deleteObject` leaves the row unmarked, the function continues with the other rows and returns `{ purged, failed }`; one call stops after `limit` rows (N6); processor test: `Schema.parse(job.data)`, one service call, a held lock skips the run, and a result with `failed > 0` makes the processor throw after the lock release so BullMQ retries the job (J05, r6 F1); queue test: the repeatable job is registered with a fixed `jobId`, `tz: "Asia/Jakarta"`, `attempts: 3`, and `backoff: { type: "exponential", delay: 60_000 }` (J05, J09; read back with `queue.getJobSchedulers()` or `getRepeatableJobs()` and the job options); then `cd apps/api && NODE_ENV=test bun test --serial src/test/inventory/fg/stock/reject` passes; `bun run --cwd apps/api typecheck` | T10 |
| T13 | docs | docs | `apps/api/docs/application/rbac/division/README.md`, `apps/api/docs/application/inventory/fg/stock/reject/`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `apps/api/docs/DATABASE.md`, `README.md` (env var), this plan's ledger | `module-documentation` | – | `visibility` query, the sequence table, the total cap, the purge job and env documented; `bun run --cwd apps/api postman:validate`; runs before the last CODE review | T5, T9, T11, T12 |
| T14 | docs | design | `docs/modules/rbac/`, `docs/modules/purchase/` (approval section), this plan §B addendum | `feature-design`, `module-documentation`, `feature-plan` | – | module docs approved by the user; §B task rows added with `REQUIRED SKILL` and `Verification`; PLAN review of §B (cap per Execution Context) | T13 |

Notes (only decisions a skill template cannot show):
- N1: Height chain. `h-dvh` on the shell root (`route.tsx:118`), `min-h-0` on the content
  column (`:143`); `<main>` stays `flex-1 overflow-auto`. DataTable scroll box:
  `max-h-[min(600px,calc(100dvh-14rem))] min-h-56` (14rem ≈ topbar 3.5rem + page padding +
  toolbar + pagination). `tfoot`: `sticky bottom-0 z-20`; its `td` keeps `bg-muted` so rows do
  not show through. `org-chart-canvas.tsx:86` `min-h-[420px]` is out of scope (it is not a
  DataTable); mention it in the PR.
- N2: Allocation order in `create` and `reverse`: (1) replay check, (2)
  `prisma.$transaction` A: `INSERT … VALUES (type, period, 2, …) ON CONFLICT DO UPDATE SET
  next_value = next_value + 1 WHERE stock_document_sequences.next_value <= 99999 RETURNING
  next_value - 1`; no row → `ConflictError("Nomor dokumen bulanan sudah habis",
  "STOCK_DOCUMENT_SEQUENCE_EXHAUSTED")` (T9 tests the allocation of `99999` and the error on
  the call after it); (3) `prisma.$transaction` B: the existing posting with
  the number from A; `reverse` keeps its document `FOR UPDATE` as the first lock of B. The
  idempotency replay inside B stays: a replay found there returns the stored document and the
  number from A becomes a gap. `nextDocumentNumber` and its advisory lock are removed.
  Backfill SQL (PLAN r2 F1): the document has no type column; the prefix of `document_number`
  (`RJF-YYYYMM-NNNNN`, `RJR-YYYYMM-NNNNN`) is the source.
  `INSERT INTO stock_document_sequences (document_type, period_key, next_value, updated_at)
  SELECT substr(document_number, 1, 3)::"StockDocumentSequenceType", substr(document_number, 5, 6),
  max(substr(document_number, 12)::int) + 1, now() AT TIME ZONE 'UTC' FROM stock_condition_documents
  WHERE document_number ~ '^RJ[FR]-[0-9]{6}-[0-9]{5}$' GROUP BY 1, 2`. T8 verifies it on the
  `_test` database with one `RJF` and one `RJR` row of the same month (R010).
  Rollout (PLAN r1 F2): an old API instance that still runs the advisory-lock allocator reads
  `max(document_number) + 1`, which can equal the number a new instance took from the sequence
  before its posting committed. The `document_number @unique` constraint then fails one
  posting. Deploy order: stop the API and the worker, `prisma migrate deploy`, start the new
  build; never run both builds at once. T13 writes this order into the reject README and the
  PR body. Residual risk after the deploy: none; the old allocator no longer exists.
- N6: Purge batch bound (PLAN r1 coverage note): one run handles at most 200 tombstones
  (`take: 200`, oldest first) and logs the count; the next daily run continues. The service
  reads the batch in one query; the per-row work is the S3 delete and one `update` per row
  (external IO per row, not an N+1 read; D09 review note).
- N3: Download path. `reject.route.ts` GET download reads the attachment by slug; T11 asserts
  the tombstoned row returns 404 before the purge job exists, so a purged object is never
  presigned. If the current code returns 200 for a tombstone, T11 fixes it (`deleted_at: null`
  in the lookup).
- N4: Reject numbers keep the UTC month (`reject.service.ts:101`); the WIB business-date
  test at `reject.service.test.ts:251` stays. A month-zone change is a separate decision.
- N5: Part B design input (discovery 2026-10-26): Role = Jabatan (Division × Position,
  `schema.prisma:171-187`); `Position.rank Int?` (rank 1 = highest, user decision
  2026-10-26), `is_cross_division`; every PO actor field stores an email
  (`PurchaseApproval.submitted_by`, `PurchaseOrder.created_by`); `assertPurchaseOrderPermission`
  (`po.service.ts:151-158`) is the only `is_system` bypass; SoD at `:2926-2933` and in
  `requestPurchaseOrderCorrection`; `listApprovals` (`:1858-2000`) must mirror any hierarchy
  filter; the permission registry has 148 keys, 54 with `group`, no dependency map; the only
  capability map is `purchase-capabilities.ts`; "Salin dari Jabatan" exists in the FE only.

## Gates (not tasks, flow §7 and `feature-plan` rule 6)

Order after the last Part A task and again after the last Part B task:

1. `backend-security-review` on the `be` and `contract` diff → `docs/reviews/2026-10-26-open-issues-batch-2-be-security.md`.
2. `frontend-security-review` on the `fe` diff → `docs/reviews/2026-10-26-open-issues-batch-2-fe-security.md`.
3. `backend-verify` (bun pin, prisma validate and generate, migrate status dev and test, `apps/api gate`, `packages/shared gate`, serial `bun test`, `test:migration`, `check:parity --strict`, web typecheck, `check:security`).
4. `frontend-verify` (`apps/web gate`, `test:ui`, `build`, route tree, canonical greps, `check:security`).
5. CODE review by `codex:gpt-6-luna` of `git diff <base>..HEAD` (slices of at most 30 files, L002), rounds until APPROVED (Execution Context).
6. `branch-finish`: fresh verify, docs current, push, PR with `Closes #141 #114 #135 #136` (and #110, #111 after Part B).

## §B Addendum — Part B (#110, #111)

Tier: Full (contract change used by both apps, cross-module rule). Design approved by the user on
2026-10-26 15:53: [`docs/modules/purchase/`](../modules/purchase/README.md) (#110) and
[`docs/modules/rbac/`](../modules/rbac/README.md) (#111); reviews `…-design-r1.md`, `…-design-r2.md`.
No Prisma change, no new endpoint, no new permission key. Contract changes: additive
`viewer_can_decide` on `ResponsePurchaseOrderSchema` (H06), and two new data files in
`packages/shared/src/rbac/`. Execution mode, roster, reviewer, and finish carry over from Part A.

### §B Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| TB1 | contract | shared contract | `packages/shared/src/purchase/po/po.schema.ts`, `po.schema.test.ts` | `backend-endpoint`, `backend-testing` | H01, H06 | `cd packages/shared && bun test src/purchase/po` fails first on a detail response with `viewer_can_decide: true` and a list item without it; then passes; `bun run --cwd packages/shared gate`; web and API typecheck exit 0 | T14 |
| TB2 | contract | shared contract | `packages/shared/src/rbac/permission-levels.ts`, `permission-levels.test.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `permission-dependencies.test.ts` | `backend-auth`, `backend-testing` | H01, S14 | tests fail first (missing modules): every registry key appears once in the level map; each non-default level has a reason; every dependency key exists in the registry; the map has no cycle; a scope without a "Lihat" key adds no read prerequisite; each PO write key needs its draft bundle from `purchase-capabilities.ts`; then `bun run --cwd packages/shared gate` | T14 |
| TB3 | be | service | `apps/api/src/lib/rbac/approval-hierarchy.ts`, `apps/api/src/lib/rbac/locks.ts`, `apps/api/src/test/rbac/approval-hierarchy.test.ts` | `backend-auth`, `backend-database`, `backend-testing` | A08, D09, D14, S05 | tests fail first: `canDecide(approver, submitter, divisions)` pure rule for AC1–AC7 (rank, ancestor Division, cross-division, same rank, system, no Role, system submitter); `lockDecisionParties(tx, approverEmail, submitterEmail)` takes `FOR SHARE` on accounts then Positions in id order and returns the parties with the Division rows; the caller takes the shared `DIVISION_TREE` lock and the PO lock before it (N7); `eligibleSubmitterEmails(approverEmail)` returns the set for the inbox with one account query and one Division query; then `cd apps/api && NODE_ENV=test bun test --serial src/test/rbac/approval-hierarchy.test.ts` passes | TB1 |
| TB4 | be | service | `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/test/purchase/po/po.approval.test.ts`, `po.correction.test.ts`, `po.routes.test.ts` | `backend-auth`, `backend-testing` | S05, S14, D14, T07 | tests fail first: approve and request correction refuse a non-eligible approver with 403 `PURCHASE_APPROVAL_HIERARCHY` and change nothing (AC3, AC5, AC7, AC8); eligible ones pass (AC1, AC2, AC4, AC6); a held-lock race: a Role change of the approver holds the account row, the decision waits, then reads the new Role and refuses (AB3, L036, prove by removing the lock); a second held-lock race: a Division move holds `DIVISION_TREE` and moves the submitter's Division out of the approver's line, the decision waits, then refuses (BR7, L036); a third: a resubmit by another submitter commits under the PO lock while the decision waits for the PO lock, and the decision then reads the new latest `PENDING` approval (N7); a system account that created or submitted the PO gets 403 (SoD message) and the PO, its approval, and its version stay unchanged (BR2, AB2); SoD stays for system accounts; route test in `po.routes.test.ts`: `POST /:slug/approve` and `/:slug/request-correction` by a non-eligible approver token → 403 with code `PURCHASE_APPROVAL_HIERARCHY` (AC3); then `NODE_ENV=test bun test --serial src/test/purchase/po` passes | TB3 |
| TB5 | be | service | `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/test/purchase/po/po.approval.test.ts`, `po.service.test.ts` | `backend-endpoint`, `backend-testing` | S05, D09, H04, T09 | tests fail first: `listApprovals` lists only PO whose pending submitter is eligible for the actor (AC9), with paging and total correct, and a system actor sees all; the detail returns `viewer_can_decide` true or false per AC10, and the list omits it; then `NODE_ENV=test bun test --serial src/test/purchase/po` passes | TB4 |
| TB6 | fe | ui | `apps/web/src/features/purchase/po/components/po-detail.tsx`, `apps/web/src/test/purchase/po/po-detail-approval.test.tsx` | `frontend-ui`, `frontend-auth`, `frontend-testing` | FS01, FS09, FQ02, FQ04 | UI test fails first: "Setujui PO" and "Minta Koreksi" render only when `po.viewer_can_decide` is true, even for a user with the approve key; then `bun run --cwd apps/web test:ui src/test/purchase/po` passes; web typecheck | TB1 |
| TB7 | fe | api-client | `apps/web/src/features/rbac/role/permission-selection.ts`, `apps/web/src/features/rbac/role/use.permission-editor.ts`, `apps/web/src/test/rbac/permission-selection.test.ts`, `use.permission-editor.test.tsx` | `frontend-api-client`, `frontend-testing` | FQ01, FT05 | tests fail first: `applyScopeLevel(selected, scope, level)` (AC1, AC2), `scopeLevelOf(selected, scope)` returns "Kustom" (AC3), `selectWithPrerequisites` adds and reports keys (AC4), `clearWithDependents` returns the dependents to confirm and the cleared set (AC5); the hook exposes them; then `bun run --cwd apps/web test:logic src/test/rbac` passes | TB2 |
| TB8 | fe | ui | `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx`, `permission-level-control.tsx`, `permissions-dialog.tsx`, `apps/web/src/test/rbac/permission-scope-panel.test.tsx`, `permissions-dialog.test.tsx` | `frontend-ui`, `frontend-forms`, `frontend-testing` | FU01, FU05, FU08, FF08, FQ02 | UI test fails first: the level control per scope sets the keys; "Ditambahkan otomatis: …" lists auto-added keys; an auto-added key the actor does not hold shows as blocked ("Tidak bisa didelegasikan") and the save button stays enabled so the backend decides (BR5); clearing a needed key opens a confirm that lists the dependents and clears them on confirm; the backend refusal of a non-delegable key is the existing test in `apps/api/src/test/rbac/role.route.test.ts` (AB1, no new BE test); then `bun run --cwd apps/web test:ui src/test/rbac` passes; web typecheck | TB7 |
| TB9 | docs | docs | `docs/modules/purchase/`, `docs/modules/rbac/` (status `implemented`), `docs/App/purchase/PRD.md` and `business-flow.md` (one cross-link line each, issue #110 scope), `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, `docs/prd/README.md`, this plan's ledger | `module-documentation` | – | `bun run --cwd apps/api postman:validate`; links resolve; runs before the last CODE review | TB5, TB6, TB8 |

Notes:
- N7: Lock order of a PO decision (approve, request correction), in this order in one transaction: (1) `takeSharedLock(tx, DIVISION_TREE)` as the first statement (a Division move takes the exclusive form, `division.service.ts:177`; decisions do not block each other); (2) PO row `FOR UPDATE` (`lockPurchaseOrder`, existing); (3) read the latest `PENDING` approval under the PO lock: submit and resubmit also lock the PO row, so the submitter read here is current; (4) `lockDecisionParties`: `SELECT … FROM accounts WHERE lower(email) IN (approver, submitter) ORDER BY id FOR SHARE`, then their Positions `ORDER BY id FOR SHARE`; (5) read the Division rows for the ancestor walk. The existing permission, status, version, and SoD checks stay between (2) and (4). `src/lib/rbac/locks.ts` gains `takeSharedLock`. The submitter email comes from the latest `PENDING` approval. A missing submitter account means no eligible approver except a system account (BR4).
- N8: Inbox filter (D09): resolve the actor once (Role, Position, Division); load the Division rows once and compute the actor Division plus its descendants (`descendantIds`); query the eligible submitter accounts once (`rank > actor rank` and Division in that set, or any Division when the actor Position is cross-division); then filter PO with `approvals.some.submitted_by IN (...)` case-insensitive. A system actor skips the filter.
- N9: The PO detail flag reuses `canDecide` with unlocked reads (display only); the decision path (TB4) is the authority.

### §B Ownership

| Track | Owner | May write | Must not write |
|---|---|---|---|
| contract | claude:claude-opus-5-5 | `packages/shared/src/purchase/po/po.schema*`, `packages/shared/src/rbac/permission-levels*`, `packages/shared/src/rbac/permission-dependencies*` | `apps/` |
| be | claude:claude-opus-5-5 | `apps/api/src/lib/rbac/approval-hierarchy.ts`, `apps/api/src/lib/rbac/locks.ts`, `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/test/rbac/`, `apps/api/src/test/purchase/po/` | `apps/web/`, `packages/` |
| fe | claude:claude-opus-5-5 | `apps/web/src/features/purchase/po/components/po-detail.tsx`, `apps/web/src/features/rbac/role/`, `apps/web/src/test/purchase/po/`, `apps/web/src/test/rbac/` | `apps/api/`, `packages/` |
| docs | claude:claude-opus-5-5 | `docs/modules/`, `docs/App/purchase/`, `docs/prd/README.md`, Postman, `docs/reviews/`, this plan | `apps/*/src/`, `packages/` |

Gates after TB9: the Part A `## Gates` order applies to the §B diff (`c5f2818a..HEAD`).

## Ownership

Inline run: one session writes every path, in `Depends` order. No parallel tracks.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-fable-5-1 | `feature/open-issues-batch-2` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/`, `packages/shared/src/rbac/division/`, `packages/shared/src/inventory/document-attachment/` | `apps/web/`, `apps/api/src/` |
| be | claude:claude-fable-5-1 | `feature/open-issues-batch-2` | `apps/api/src/modules/application/rbac/division/`, `apps/api/src/modules/application/inventory/fg/stock/reject/`, `apps/api/src/queues/`, `apps/api/src/config/`, `apps/api/src/worker.ts`, `apps/api/src/test/`, `apps/api/.env.example` | `apps/web/`, `packages/` |
| fe | claude:claude-fable-5-1 | `feature/open-issues-batch-2` | `apps/web/src/router.tsx`, `apps/web/src/components/`, `apps/web/src/app/(application)/route.tsx`, `apps/web/src/features/rbac/division/`, `apps/web/src/features/inventory/{rm,fg}/stock/components/`, `apps/web/src/test/` | `apps/api/`, `packages/` |
| docs | claude:claude-fable-5-1 | `feature/open-issues-batch-2` | `apps/api/docs/`, `docs/modules/`, `docs/reviews/`, `README.md`, this plan | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: 1 (Full execution), user, 2026-10-26 14:27; plan approved at `4b59b99c` (PLAN r8 APPROVED)
- Transport: inline
- Orchestrator: none
- Doc author: claude:claude-fable-5-1 (this session)
- Doc reviewer: codex:gpt-6-luna (effort medium)
- Main executor (contract + be + fe): claude:claude-fable-5-1 (this session)
- Parallel executors: none
- Code reviewer: codex:gpt-6-luna (effort medium)
- Review cap: until APPROVED (user 2026-10-26 13:52, overrides the flow §7 cap of 5)
- Finish: push + PR
- GitHub tracking: yes (existing issues #141, #114, #135, #136, #110, #111 are the track
  record; one milestone, no duplicate track issues; see `## GitHub`)
- Team mode: solo
- Contract SHA: n/a (inline, contract tasks run in `Depends` order)
- Fork SHA: n/a
- Base commit: `a1d94e57` (main); plan approved at `4b59b99c`
- Environment: `apps/api/.env` → db.prisma.io `postgres` (dev); `.env.test` → local
  `flamboyan_test`, `REDIS_DB` from `.env.test`; API 3000, Vite 3001; one runner

## GitHub

- Milestone: #5 `open-issues-batch-2`
- Issues: #141 (T1, T2), DataTable bug (T3, no issue), #114 (T4–T7), #135 (T8, T9),
  #136 (T10–T12), #110 and #111 (§B)
- Branch cleanup: auto-delete after merge (pattern of PR #167–#170)

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| review-PLAN-r1 | – | codex:gpt-6-luna | e75c2f0a → 5b1721e6 | `codex exec -s read-only -m gpt-6-luna` | REVISE, 2 medium | `docs/reviews/2026-10-26-open-issues-batch-2-plan-r1.md`; F1 and F2 accepted and fixed in N2 |
| review-PLAN-r2 | – | codex:gpt-6-luna | 5b1721e6 → 4cdc76e7 | `codex exec -s read-only -m gpt-6-luna` | REVISE, 2 medium 1 low | `docs/reviews/2026-10-26-open-issues-batch-2-plan-r2.md`; F1 backfill prefix, F2 purge service, F3 rule id; all accepted |
| review-PLAN-r3 | – | codex:gpt-6-luna | 4cdc76e7 → b075b15c | `codex exec -s read-only -m gpt-6-luna` | REVISE, 1 medium | `docs/reviews/2026-10-26-open-issues-batch-2-plan-r3.md`; F1 accepted as a `## Gates` section (gates stay out of the task table) |
| review-PLAN-r4 | – | codex:gpt-6-luna | b075b15c → 27dea15a | `codex exec -s read-only -m gpt-6-luna` | REVISE, 1 medium | `docs/reviews/2026-10-26-open-issues-batch-2-plan-r4.md`; F1 accepted: T5 tests `visibility=all` authorization |
| review-PLAN-r5 | – | codex:gpt-6-luna | 27dea15a → 0a6eb10a | `codex exec -s read-only -m gpt-6-luna` | REVISE, 0 medium 1 low | `docs/reviews/2026-10-26-open-issues-batch-2-plan-r5.md`; F1 accepted: T12 verifies `attempts` and `backoff` |
| review-PLAN-r6 | – | codex:gpt-6-luna | 0a6eb10a → 1f5a7b54 | `codex exec -s read-only -m gpt-6-luna` | REVISE, 1 medium | `docs/reviews/2026-10-26-open-issues-batch-2-plan-r6.md`; F1 accepted: processor throws on partial failure |
| review-PLAN-r7 | – | codex:gpt-6-luna | 1f5a7b54 → 4b59b99c | `codex exec -s read-only -m gpt-6-luna` | REVISE, 0 medium 1 low | `docs/reviews/2026-10-26-open-issues-batch-2-plan-r7.md`; F1 accepted: `purge.queue.test.ts` listed |
| review-PLAN-r8 | – | codex:gpt-6-luna | 4b59b99c | `codex exec -s read-only -m gpt-6-luna` | APPROVED, 0 open | `docs/reviews/2026-10-26-open-issues-batch-2-plan-r8.md` |
| verify | baseline | claude:claude-opus-5-5 | 0d2ba98f | `bun run --cwd apps/web gate` | 0 | conventions 0 error 1 warn, arch 9 pass, logic 1793 pass; session model switched from claude-fable-5-1 to claude-opus-5-5 at execution start (same family, reviewer stays codex) |
| task | T1 | claude:claude-opus-5-5 | 0d2ba98f → 48d55271 | `bun run test:ui src/test/components/route-pending.test.tsx` (RED: module missing → 3 pass); `bun run typecheck` | 0 | no lesson; GitHub tick n/a: #141 body has no `- [ ] T#` checklist (existing issue) |
| task | T2 | claude:claude-opus-5-5 | 48d55271 → 5c951d33 | `bun run test:ui src/features/inventory` (RED: 2 fail on heading "Gagal Memuat Halaman" → 33 pass); `bun run typecheck` | 0 | no lesson |
| task | T3 | claude:claude-opus-5-5 | 5c951d33 → 48fd8425 | `bun run test:ui src/test/components/table` (RED: tfoot not sticky → 27 pass); `bun run typecheck`; `bun run check:arch` 9 pass | 0 | visual evidence pending: browser run needs the user's yes (FQ06), asked at the Part A gates; no lesson |
| task | T4 | claude:claude-opus-5-5 | 48fd8425 → 5fccc1f2 | `cd packages/shared && bun test src/rbac/division` (RED 3 fail → 10 pass); `bun run --cwd packages/shared gate` 926 pass; web and API typecheck exit 0 | 0 | incident: first GREEN made `visibility` required in `QueryDivisionDTO` (`z.infer` of `.default()`), web and API typecheck failed; fixed with `.default("active").optional()` like `page`/`take`; no lesson (one-step fix caught by the planned typecheck) |
| task | T5 | claude:claude-opus-5-5 | 5fccc1f2 → 9f20c6e6 | `NODE_ENV=test bun test --serial src/test/rbac/division.service.test.ts src/test/rbac/division.route.test.ts` (RED 3 fail → 27 pass); API typecheck exit 0; `check:conventions` 0 error | 0 | no lesson |
| task | T6 | claude:claude-opus-5-5 | 9f20c6e6 → b319c57d | `bun run --cwd apps/web test:logic src/test/rbac` (RED 4 fail → 100 pass); web typecheck exit 0 | 0 | `useHiddenDivisions(canManage)` gates with `skipToken` (FD10); no lesson |
| task | T7 | claude:claude-opus-5-5 | b319c57d → 949761cd | `bun run --cwd apps/web test:ui src/test/rbac` (RED: module missing → 9 pass); web typecheck exit 0; `check:conventions` 0 error 1 warn (baseline) | 0 | `canManage` from `rbacAccess().canManageDivision` (same key as `<Can>`); no lesson |
| task | T8 | claude:claude-opus-5-5 | 949761cd → a3bad3b0 | `prisma migrate diff` test DB → schema (no `DROP`); migration written from the diff plus CHECK and backfill (`--create-only` not used: `.env` points at the remote dev DB); backfill probe on `flamboyan_test` in a rolled-back transaction → RJF 202609=4, RJF 202610=8, RJR 202610=3, `LEGACY-1` ignored; `migrate deploy` + `status` on `_test`; `prisma validate`, `generate`; `test:migration` 153 pass; `check:parity --strict` 0 | 0 | dev DB (`apps/api/.env`, db.prisma.io) not migrated: outward action, asked at the gate; no lesson |
| task | T9 | claude:claude-opus-5-5 | a3bad3b0 → 16403abe | `NODE_ENV=test bun test --serial src/test/inventory/fg/stock/reject` (RED 4 fail → 31 pass); with `src/test/inventory/stock-condition` 54 pass; API typecheck 0; `check:conventions` 0 | 0 | incident: arrow hooks `() => prisma.x.deleteMany()` never ran (Bun does not call `then` on a returned Prisma thenable), sequence leaked across tests → lesson L050, guard line in `backend-testing` Style (T06); `test/setup.ts` resets `stock_document_sequences` |
| task | T10 | claude:claude-opus-5-5 | 16403abe → 1918f51a | `bun test src/inventory/document-attachment` (RED: export missing → 8 pass); `prisma migrate diff` (ADD COLUMN + CREATE INDEX, no `DROP`); `migrate deploy` + `status` on `_test`; `validate`; `generate`; `test:migration` 153 pass; shared gate 927 pass | 0 | dev DB not migrated (asked at the gate); no lesson |
| task | T9 fix | claude:claude-opus-5-5 | 1918f51a → 81f8290d | RED: refused create/reverse used numbers (`Received: RJF-…-00004`); GREEN: read-only pre-checks (FG, location without lock, balance in effect, reversible state and version) before `nextDocumentNumber`; reject + stock-condition tests 54 pass; API typecheck 0; conventions 0 | 0 | source: automated commit security review (plugin), medium "non-transactional counter burned by rejected requests", accepted; residual gap only on a race or a replay inside the posting transaction; recorded for `backend-security-review`; no lesson (design gap of N2, now covered by a test) |
| task | T11 | claude:claude-opus-5-5 | 81f8290d → 52f66181 | `bun test src/test/inventory/fg/stock/reject` (RED: 90 rows still accepted → 3 new pass); with stock-condition 57 pass; API typecheck 0; conventions 0 | 0 | N3 confirmed: tombstone download already 404 (test added); no lesson |
| task | T12 | claude:claude-opus-5-5 | 52f66181 → 831869ad | `NODE_ENV=test bun test --serial src/test/inventory/fg/stock/reject` (RED: module missing → 42 pass, purge 8); API typecheck 0; `check:conventions` 0; `check:arch` 22 pass | 0 | plan deviation: `purge.processor.ts` → `purge.worker.ts` and `purge.processor.test.ts` → `purge.worker.test.ts`, because arch N1 allows only `worker` or `queue` under `src/modules` (`naming.arch.test.ts:10`); env `STOCK_ATTACHMENT_RETENTION_DAYS` (default 30) in `env.ts` and `.env.example`; no lesson |
| task | T13 | claude:claude-opus-5-5 | 831869ad → f1a59af7 | `bun run --cwd apps/api postman:validate` ✓ (diff 7+/1-, ASCII escapes kept); division README `visibility`; reject README §5 sequence, deploy order, purge job, §6 two new codes, §7 tests; `DATABASE.md` model, CHECK, index, deploy risk | 0 | no root README env table exists; `STOCK_ATTACHMENT_RETENTION_DAYS` documented in `apps/api/.env.example` and reject README; no lesson |
| security | be + contract | claude:claude-opus-5-5 | 6f86c77b | backend-security-review | PASS, 1 medium fixed | `docs/reviews/2026-10-26-open-issues-batch-2-be-security.md`; medium = sequence burn (automated commit review), fixed 81f8290d |
| security | fe | claude:claude-opus-5-5 | 6f86c77b | frontend-security-review; `bun run check:security` PASS (63 files, 2 scopes) | PASS, 0 | `docs/reviews/2026-10-26-open-issues-batch-2-fe-security.md` |
| review-CODE-r1 | be | codex:gpt-6-luna | 8afdc6b4 → de85e4ef | `codex exec -s read-only -m gpt-6-luna` slice be (28 files) | REVISE, 1 medium | `docs/reviews/2026-10-26-open-issues-batch-2-code-branch-r1-be.md`; F1 retention < 1 accepted, fixed de85e4ef |
| review-CODE-r1 | fe | codex:gpt-6-luna | 8afdc6b4 | slice fe (21 files) | BLOCKED, 0 findings | `…-code-branch-r1-fe.md`; T3 visual evidence missing; browser run approved by the user, waits for E2E credentials |
| review-CODE-r1 | docs | codex:gpt-6-luna | 8afdc6b4 → de85e4ef | slice docs (14 files) | APPROVED, 3 low | `…-code-branch-r1-docs.md`; F1–F3 fixed de85e4ef |
| review-CODE-r2 | be + docs | codex:gpt-6-luna | de85e4ef | fix diff `8afdc6b4..de85e4ef` | APPROVED, 0 | `docs/reviews/2026-10-26-open-issues-batch-2-code-branch-r2.md` |
| cleanup | dev DB | claude:claude-opus-5-5 | de85e4ef | `bunx prisma migrate deploy` on `apps/api/.env` (db.prisma.io), user approved 2026-10-26 | 0 | 2 migrations applied; `migrate status` up to date |
| verify | browser | claude:claude-opus-5-5 | 6acec192 | – | skipped | Browser verification: skipped — user decision 2026-10-26 15:41 ("skip browser check"); T3 and #141 evidence is the Vitest suites only |
| review-CODE-r2 | fe | codex:gpt-6-luna | 952d9142 | slice fe | REVISE, 1 medium | `…-code-branch-r2-fe.md`; F1 `calc()` spacing rejected with Tailwind 4.3.3 compiler output |
| review-CODE-r3 | fe | codex:gpt-6-luna | 8c4b8f30 | slice fe | APPROVED, 0 | `…-code-branch-r3-fe.md`; Part A CODE gate closed (be r2, docs r2, fe r3) |
| review-DESIGN-r1 | T14 | codex:gpt-6-luna | 11f281eb → 297e92a9 | `docs/modules/purchase/`, `docs/modules/rbac/` | REVISE, 3 medium 3 low | `…-design-r1.md`; all accepted |
| review-DESIGN-r2 | T14 | codex:gpt-6-luna | 47baccfc | same | APPROVED, 0 | `…-design-r2.md` |
| task | T14 | claude:claude-opus-5-5 | 6acec192 → c5f2818a | `feature-design`: 2 question batches, module docs, board `.design-board/rbac.html` | 0 | user approved the Part B design and BR4 on 2026-10-26 15:53; no lesson |
| review-PLAN-B-r1 | §B | codex:gpt-6-luna | 7e06a8b3 → ba6feebe | `codex exec -s read-only -m gpt-6-luna` | REVISE, 3 medium | `docs/reviews/2026-10-26-open-issues-batch-2-planB-r1.md`; all accepted |
| review-PLAN-B-r2 | §B | codex:gpt-6-luna | ba6feebe → 926804e5 | `codex exec -s read-only -m gpt-6-luna` | REVISE, 2 medium | `docs/reviews/2026-10-26-open-issues-batch-2-planB-r2.md`; both accepted |
| review-PLAN-B-r3 | §B | codex:gpt-6-luna | 926804e5 | `codex exec -s read-only -m gpt-6-luna` | APPROVED, 0 | `docs/reviews/2026-10-26-open-issues-batch-2-planB-r3.md`; mode 1 carries over |
| task | TB1 | claude:claude-opus-5-5 | a139eedb → 38aee7d2 | `bun test src/purchase/po/po.schema.test.ts` (RED 3 fail → 85 pass); shared gate 930 pass; web and API typecheck exit 0 | 0 | no lesson |
| task | TB2 | claude:claude-opus-5-5 | 38aee7d2 → c270e606 | `bun test src/rbac/permission-levels.test.ts src/rbac/permission-dependencies.test.ts` (RED: modules missing → 9 pass); shared gate 939 pass | 0 | maps written once by a scratch generator in `/tmp/open-issues-batch-2/` (not committed), literal per key; 6 level overrides with reasons; 5 forecast configuration keys and the 6 keys without a sibling read key have no read prerequisite; no lesson |
| task | TB3 | claude:claude-opus-5-5 | c270e606 → 4e977525 | `NODE_ENV=test bun test --serial src/test/rbac/approval-hierarchy.test.ts` (RED: module missing → 11 pass); lock test mutation check (FOR SHARE removed → 1 fail, restored); `src/test/rbac` 108 pass; API typecheck 0; conventions 0; arch 22 pass | 0 | incidents fixed in the same task: test fixture created two Roles for one Division × Position pair (unique key) → upsert; `import type { Prisma }` hid `Prisma.join` at runtime → value import; no lesson (one-step fixes caught by the RED run) |
| task | TB4 | claude:claude-opus-5-5 | 4e977525 → 27ba0f2f | `NODE_ENV=test bun test --serial src/test/purchase/po/po.approval-hierarchy.test.ts` (RED 8 fail → 8 pass, incl. routes); mutation checks: shared `DIVISION_TREE` removed → BR7 race fails, account `FOR SHARE` removed → AB3 race fails; full `src/test/purchase` 537 pass; `src/test/rbac` + `src/test/forecast/rm` 516 pass; API typecheck 0; conventions 0; arch 22 pass | 0 | incident: 133 legacy purchase tests failed because their approver emails had no account (BR4 refuses an unknown approver); fix: `test/setup.ts` seeds those emails (`LEGACY_PO_APPROVER_EMAILS`) with the system Role, the hierarchy is tested with ranked accounts in the new file; new test file `po.approval-hierarchy.test.ts` replaces the planned edits of `po.approval.test.ts` / `po.correction.test.ts` / `po.routes.test.ts` (plan deviation, same coverage); lesson L051 |
| task | TB5 | claude:claude-opus-5-5 | 27ba0f2f → c42b04ae | inbox and detail flag tests in `po.approval-hierarchy.test.ts` (RED with TB4 code: 2 fail → 10 pass); `src/test/purchase/po` all pass; API typecheck 0; conventions 0 | 0 | inbox resolves eligible submitters once (`eligibleSubmitterEmails`, 3 queries) and filters with `IN` (D09); detail flag uses the same rule with unlocked reads (N9); no lesson |
| task | TB6 | claude:claude-opus-5-5 | c42b04ae → 3ede1558 | `bun run --cwd apps/web test:ui src/test/purchase/po` (RED 2 fail → 286 pass); web typecheck 0; conventions 0 error | 0 | plan deviation: tests added to the existing `po-detail.test.tsx` (its harness already mocks the services and permissions) instead of a new `po-detail-approval.test.tsx`; the client creator/submitter check and the unused `useAuthQuery` import were removed (made unused by this change); no lesson |
| task | TB7 | claude:claude-opus-5-5 | 3ede1558 → debcc61a | `bun run --cwd apps/web test:logic src/test/rbac` (RED: 7 selection + 5 hook fail → 112 pass); web typecheck 0; conventions 0 error | 0 | prerequisites and dependents are followed transitively; no lesson |
| task | TB8 | claude:claude-opus-5-5 | debcc61a → 1fb3f9ca | `bun run --cwd apps/web test:ui src/test/rbac` (RED 4 fail → 13 pass); `test:logic src/test/rbac` 112 pass; web typecheck 0; conventions 0 error 1 warn (baseline); arch 9 pass | 0 | the confirm dialog sits beside the editor dialog (a nested Radix dialog hid its title from the role query); the test finds it by its title text; no lesson |
| task | TB9 | claude:claude-opus-5-5 | 1fb3f9ca → 74893c9a | `bun run --cwd apps/api postman:validate` ✓ (3 PO items added: approvals inbox, approve, request correction; detail item notes `viewer_can_decide`); module docs status `implemented`; one cross-link line in `docs/App/purchase/PRD.md` and `business-flow.md`; PRD rows link the module folders | 0 | no lesson |
| task | TB5 fix | claude:claude-opus-5-5 | 74893c9a → 2378ec40 | `bun test src/test/rbac/approval-hierarchy.test.ts src/test/purchase/po/po.approval-hierarchy.test.ts` 22 pass (new no-lock test); `src/test/purchase/po` all pass; API typecheck 0 | 0 | source: own §B security review: the detail flag took FOR SHARE row locks inside a GET transaction, against N9; `lockDecisionParties(..., { lock: false })` now reads without locks; no lesson (caught by the gate) |
| security | §B be + contract | claude:claude-opus-5-5 | 62540be5 | backend-security-review; `src/test/purchase` + `src/test/rbac` 646 pass | PASS, 1 low fixed | `docs/reviews/2026-10-26-open-issues-batch-2-partB-be-security.md` |
| security | §B fe | claude:claude-opus-5-5 | 62540be5 | frontend-security-review; `bun run check:security` PASS (110 files, 2 scopes) | PASS, 0 | `docs/reviews/2026-10-26-open-issues-batch-2-partB-fe-security.md` |
| review-CODE-B-r1 | §B be | codex:gpt-6-luna | 0c90807f → ae674a76 | slice be (13 files) | REVISE, 1 medium | `docs/reviews/2026-10-26-open-issues-batch-2-codeB-r1-be.md`; F1 stale token system claim, accepted |
| review-CODE-B-r1 | §B fe + docs | codex:gpt-6-luna | 0c90807f → ae674a76 | slice fedocs (29 files) | REVISE, 1 medium | `…-codeB-r1-fedocs.md`; F1 bulk changes skipped prerequisites, accepted |
| review-CODE-B-r2 | §B | codex:gpt-6-luna | ae674a76 | fix diff `0c90807f..ae674a76` | APPROVED, 0 | `docs/reviews/2026-10-26-open-issues-batch-2-codeB-r2.md`; §B CODE gate closed |
| verify | backend | claude:claude-opus-5-5 | 45b9fd0d | `backend-verify` (SEED_TARGET_DB=flamboyan_test) + `--only migration-test` + `--only parity,web,security` | 0 after rerun | bun, prisma, migrate (dev + test), conventions 0, arch 22, typecheck, shared 939, API `bun test` 4067 pass 1 fail, migration-test ✅, parity 0/0, web typecheck ✅, check:security PASS (113 files); the one fail was arch N1 timing out at 150 s while the web gate, UI suite, and build ran at the same time; N1 alone: 3 pass in 33 s (memory note on N1 under parallel load; no code cause) |
| verify | frontend | claude:claude-opus-5-5 | 45b9fd0d | `bun run --cwd apps/web gate`, `test:ui`, `build`, route tree, `verify-greps --include-ui` | 0 | conventions 0 error 1 warn (baseline), arch 9, typecheck, logic 1811, UI 1192, build ✅, route tree clean, greps 0 hit on 758 added lines; bun audit skipped (no dependency change); browser skipped (user decision) |
| cleanup | lessons | claude:claude-opus-5-5 | 3fc2536e → 104f2309 | renumber L040/L041 → L050/L051 | 0 | PR #171 already used L040–L049; `lessons.ts check` ok |
| merge | main (#171) | claude:claude-opus-5-5 | 104f2309 → 63e6881d | `git merge origin/main` (ec96ebe5, contains PR #171) | 0 | conflicts: `reject.service.ts` (reverse: `assertReversible` + #171 managed-outlet check; new unlocked managed-outlet pre-check before the number; test added and mutation-checked) and `docs/lessons/README.md` (L040–L049 from #171, L050–L051 here) |
| review-CODE-merge-r1 | merge | codex:gpt-6-luna | 63e6881d | merge resolution diffs | APPROVED, 0 | `docs/reviews/2026-10-26-open-issues-batch-2-merge-main-r1.md` |
| cleanup | dev DB | claude:claude-opus-5-5 | 63e6881d | `bunx prisma migrate deploy` on `apps/api/.env` (db.prisma.io), user approved 2026-10-26 17:52 | 0 | applied the two #171 migrations `20261026022551`, `20261026041607`; `migrate status` up to date |
| verify | merge | claude:claude-opus-5-5 | 63e6881d | `backend-verify --skip prisma,migrate` then `--only prisma,migrate,migration-test`, then `apps/web gate`, `test:ui`, `build`, `verify-greps --include-ui` (sequential) | 0 | conventions, arch 22, typecheck, shared 958, API `bun test` 4172 pass 0 fail, parity, web typecheck, check:security ✅; prisma, migrate (dev + test), migration-test ✅; web conventions 0 error 1 warn, arch 9, logic 1822, UI 1198, build ✅, greps 0 hit; Fold due: 15 active lessons (fold on its own `docs/` branch) |
