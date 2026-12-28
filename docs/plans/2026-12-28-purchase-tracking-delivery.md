# Plan: PO Tracking simplify (PU4)

Date: 2026-12-28 · Branch: `feature/purchase-tracking-delivery` (flow §2.0, from `staging`) · Tier: Full
Modules: [purchase/tracking-simplify](../modules/purchase/tracking-simplify/README.md)

## Change brief

- What changes: PO Tracking gets a per-PO first tab `PO Terbuka` with seven cards, a derived tracking status (7 values),
  separate indicators, and a server `next_action` ([README](../modules/purchase/tracking-simplify/README.md) BR1–BR6,
  BR24). A new table keeps the first ETA; Purchasing revises the PO ETA with a reason, and one ETA history lists all
  ETA changes (BR7, BR8, BR19–BR23). Every shipment save needs a Packing List; the SJ fields leave the shipment form
  (BR10, BR11). The shipment reference is the BL number and is searchable on the PO list (BR13). The list and the
  detail show the delivery and QC quantities (BR14, BR15). QC data stays read only (BR16).
- Why: Purchasing changes pages to find what is late, on the way, and accepted by QC (README → Problem and impact).
- Design inputs: [ui.md](../modules/purchase/tracking-simplify/ui.md), [api.md](../modules/purchase/tracking-simplify/api.md),
  [data.md](../modules/purchase/tracking-simplify/data.md), [flow.md](../modules/purchase/tracking-simplify/flow.md).
  DESIGN review closed `APPROVED` at r2 (`58d9598c3e`, record `0cc16dbd5e`). The plan base is `0cc16dbd5e`.
- Neighbor deltas (README line 8): [tracking](../modules/purchase/tracking/README.md), [shipment-arrival](../modules/purchase/shipment-arrival/README.md).
  This plan replaces their `planned (plan pending)` markers with `planned (docs/plans/2026-12-28-purchase-tracking-delivery.md)`.
- Execution shape (user speed rules 2026-12-15 and 2026-12-24): one contract lock (T4). Then the fe-basis step (T9, T10)
  on `<branch>`, and three be tracks in parallel worktrees from the contract SHA: be-eta, be-monitor, be-shipment. After
  the fe-basis step, two fe tracks fork from its SHA: fe-list and fe-detail. ARC merges the five tracks in a fixed order
  (T23). One joint QA group at the end (T31–T34).
- Cross-slice facts (wave 1; PU1 `feature/purchase-draft-po-core` and PU5 `feature/purchase-payment` run in parallel):
  - Source and Priority (BR5): until PU1 merges, `source` = the existing `PurchaseOrderSource` and `priority` = null. No
    task depends on unmerged PU1 code. A follow-up after the PU1 merge reads the PU1 field (N3).
  - Files that other slices also change: `apps/api/prisma/schema.prisma` (T4: one new model, one back-relation on
    `PurchaseOrder`, one index line on `PurchaseTrackingShipment`), `approval.service.ts` and `amend.service.ts` (T12:
    one import and one helper call each, isolated hunks; PU1 changes the submit and approve gate). PU4 does not change
    `apps/web/src/components/layout/sidebar.config.ts` (BR24 keeps both menus). Merge order with PU1 and PU5: N4.
- Non-goals: QC inspection and `Terima Fisik` rules; the PO status rule; supplier claim and the REJECT follow-up
  decision; payment (PU5); the Source and Priority derivation (PU1); PO revision and split after `ORDERED` (PU3);
  shipment cancel or delete; tracking export (README → Scope).
- Contract: the lock is additive for `apps/api` (a new table, optional response fields, new constants, new request and
  response schemas). Two H06 exceptions ship in one release with the web: the target value `PO_ETA` in the change-list
  response, and the tab membership of `GET /` (api.md → Contract compatibility). No new permission key.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs). One holder holds every position
(Mikael); each boundary still gets its self-review and hand-off row.

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | Mikael | T1–T3 | Ready stop passed (2026-12-27); SA self-review copied as the `self-review SA` ledger row | ARC (Mikael) |
| ARC | Mikael | T4–T8, T23, T29–T30 | Start bundle approved, `self-review ARC` row, contract SHA with the `packages/shared` gate green and the app type checks clean except the listed caller; production dump counts recorded; tracks merged in order; records: module docs `implemented`, PRD row `qa`, Postman | BE (Mikael), FE (Mikael); after T29: QA (Mikael) |
| BE | Mikael | T11–T17, T24–T26 | be tasks in the ledger, affected tests and the API type check green, security evidence per track, track CODE review `APPROVED`, integration test green | ARC (Mikael) for records |
| FE | Mikael | T9–T10, T18–T22, T27–T28 | fe tasks in the ledger, affected tests and the web type check green, security evidence per track, track CODE review `APPROVED` | ARC (Mikael) for records |
| QA | Mikael | T31–T34 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gate (`backend-verify`, `frontend-verify`) runs once on the final commit in `branch-finish` §2, in the QA
holder's session (flow §1 principle 8). It is not a task.

## Tracks

| Track | Position | Executor | Tasks | Starts after | Branch |
|---|---|---|---|---|---|
| contract | ARC | claude:sonnet | T4 | T6 (start bundle) | `feature/purchase-tracking-delivery` |
| fe-basis | FE | claude:sonnet | T9, T10 | T8 (contract SHA) | `feature/purchase-tracking-delivery` (no worktree; disjoint from the be worktrees) |
| be-eta | BE | claude:sonnet | T11, T12, T13 | T8 | `feature/purchase-tracking-delivery-be-eta` |
| be-monitor | BE | claude:sonnet | T14, T15 | T8 | `feature/purchase-tracking-delivery-be-monitor` |
| be-shipment | BE | claude:sonnet | T16, T17 | T8 | `feature/purchase-tracking-delivery-be-shipment` |
| fe-list | FE | claude:sonnet | T18, T19 | T10 (fe-basis SHA) | `feature/purchase-tracking-delivery-fe-list` |
| fe-detail | FE | claude:sonnet | T20, T21, T22 | T10 | `feature/purchase-tracking-delivery-fe-detail` |

Parallel shape: after T8, be-eta, be-monitor, be-shipment, and fe-basis run at the same time. After T10, fe-list and
fe-detail run at the same time. No be track depends on another be track. No fe track depends on a be track: the web
uses only the `@erp/shared` DTOs and `apiFetch` paths. T23 merges all five; T24 proves the cross-track cases.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/tracking-simplify/README.md` (BR1–BR24, AC1–AC35, AB1–AB7), `docs/modules/purchase/tracking-simplify/ui.md` | `feature-discovery`, `module-documentation` | – | Ready stop recorded 2026-12-27 (done before this plan, commit `f54a3ea0a9`) | – |
| T2 | docs | SA | self-review | – | `feature-discovery` | – | Ledger row `self-review SA`, copied from README → Self-review Part A: every BR has an AC (RO1 closed BR5, BR12, BR17), every AC has a negative or boundary case, every screen element names its source | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | Hand-off note: commit `0cc16dbd5e` (design APPROVED r2), self-review, next ARC (Mikael). SA stops | T2 |
| T4 | contract | ARC | migration, shared contract | `apps/api/prisma/schema.prisma` (model `PurchaseTrackingPoEta`, back-relation on `PurchaseOrder`, the trigram index line on `PurchaseTrackingShipment`), `apps/api/prisma/migrations/<ts>_tracking_po_eta/migration.sql` (N1), `packages/shared/src/purchase/tracking/tracking.schema.ts`, `packages/shared/src/purchase/tracking/tracking.schema.test.ts` (exact list at `:730` gets `PO_ETA`), `packages/shared/src/purchase/tracking/tracking-eta.ts` (new: `isPoEtaRevisable`), `packages/shared/src/purchase/tracking/tracking-eta.test.ts` (new) | `backend-database`, `backend-module` | D01, D11, D13, H01, H06, H07, S10, S22 | One contract-lock commit (L111). Two phases (`orchestrator` O4): the executor edits `schema.prisma`; the orchestrator runs `bunx prisma migrate dev --create-only` on the track dev database; the executor adds the hand-written SQL of data.md → Migration shape steps 1–6 (N1); the SQL is reviewed: no `DROP` except the target CHECK drop-and-add, the current CHECK read from `pg_constraint` and the current function body read with `pg_get_functiondef` first (L211, L261). Then from `apps/api`: `env DATABASE_URL=<track dev db> bunx prisma migrate deploy`; `env DATABASE_URL=<track dev db> bunx prisma migrate status`; `bunx prisma generate`; `env DATABASE_URL=<track test db> bunx prisma migrate deploy`. Then `cd packages/shared && bun test src/purchase/tracking` (fails first: the new constants, the strict PUT body refuses `tracking_status`, `initial_eta_date`, and any count key (AB3), the reason rule, the query refusals of a `tracking_status` outside its tab, each response with and without the new optional fields (old payload still parses; parsed output keeps each new field), `isPoEtaRevisable` for `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`, unshipped 0 and above 0); `bun run --cwd packages/shared gate`; `bun run check:parity`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`: API green; web errors only at `apps/web/src/features/purchase/tracking/tracking-change.ts:12` (`TITLES` lacks `PO_ETA`, L115), which T9 fixes. No path under `apps/api/src/` (flow §6.2). The migration test is BE work (T11) | T6 |
| T5 | contract | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC` before the start bundle: plan checklist, `plan-checks.md` greps, every endpoint has a consumer. Runs before T4 | T3 |
| T6 | docs | ARC | approval | `docs/plans/2026-12-28-purchase-tracking-delivery.md` (Execution Context: mode, Base commit), `docs/modules/purchase/tracking-simplify/README.md` (status line), `## GitHub` block | none (approval) | – | Start bundle: the user approves design and plan in one message and picks the execution mode. `bun scripts/base-branch.ts --fetch --require`; `bun run check:workflow`. With GitHub tracking `yes`, `github-tracking` fills `## GitHub` (milestone, one issue per position phase and per track) | T5 |
| T7 | contract | ARC | deploy check (read only) | `/tmp/purchase-revision/PU4/prod-counts.md` (scratch, never in the repo); ledger row | `backend-database` | D13, production DB rule | Executor: the orchestrator. On a fresh production `pg_dump` restored to a local `_rehearsal` database, never on production itself: counts before the migration (POs per status with a non-null ETA = expected backfill rows; POs with an ETA-changing `AMENDED` row; ordered POs with a null ETA; shipment incomings in `AWAITING_RECEIPT` without an active `PACKING_LIST` = `Missing PL` rows at release (BR11); shipments with a reference; the longest reference). Then `bunx prisma migrate deploy` on that clone, and the counts again: `purchase_tracking_po_etas` rows = expected backfill rows; a second deploy adds nothing; `pg_get_functiondef('qc_arrival_delivery_note_document_check'::regproc)` holds the new branch; the three constraint triggers still exist; the widened CHECK accepts `PO_ETA`. Runs before T29; a mismatch stops the branch | T4 |
| T8 | contract | ARC | hand-off | – | none (hand-off) | – | Hand-off message: contract SHA, the listed web caller of T4 (`tracking-change.ts:12`), next BE (Mikael) for be-eta, be-monitor, be-shipment and FE (Mikael) for fe-basis. ARC stops until T23 | T4, T5 |
| T9 | fe-basis | FE | api-client | `apps/web/src/features/purchase/tracking/tracking.service.ts` (`list` with the new query keys; new `etaHistory`, `revisePoEta`), `tracking.queries.ts` (the open-tab feed key and options, the ETA history options, invalidation after `revisePoEta`), `use.tracking.ts` (new `useTrackingOpenFeed`, `useTrackingEtaHistory`, `useFormTrackingPoEta`), `tracking.labels.ts` (status, indicator, next action, ETA history kind and source labels; ui.md wording), `tracking-change.ts` (`TITLES` and field label for `PO_ETA`), `components/tracking-status-pills.tsx` (new: status pill and indicator badges, callers in T18 and T20); tests `apps/web/src/test/purchase/tracking/tracking.service.test.ts`, `tracking.queries.test.ts`, `use.tracking.test.tsx`, `tracking-change.test.ts` | `frontend-api-client`, `frontend-testing` | FA02, FA04, FD01, FD02, FT02, FQ01, FQ03 | First fe task: it fixes the T4 type caller. `bun run --cwd apps/web typecheck` (green after the fix); `bun run --cwd apps/web test:logic src/test/purchase/tracking` (fails first: exact `apiFetch` call lists for the three service calls, the PUT body with `idempotency_key` and `expected_version`, the replay keeps the key, the query keys, a `PO_ETA` change row described with old and new ETA) | T8 |
| T10 | fe-basis | FE | route, search | `apps/web/src/features/purchase/tracking/tracking-search.ts` (`TRACKING_LIST_TABS` = `open`, `production`, `history`; no `tab` and `tab=active` open `open`; card filter `tracking_status` and `indicator` in the URL), `apps/web/src/app/(application)/purchase/tracking/index.tsx` (loader preloads the open tab), `tracking.queries.ts` (`loadTrackingRoute` only); tests `tracking-search.test.ts`, `use.tracking-list-search.test.tsx`, `tracking-routes.test.ts`, `tracking-loader-guard.test.ts` | `frontend-route`, `frontend-testing` | FA01, FQ01, FQ04 | `bun run --cwd apps/web test:logic src/test/purchase/tracking` (fails first: a URL without `tab` parses to `open`, `tab=active` to `open`, `tracking_status=COMPLETED` on `open` is dropped, `indicator=OVERDUE` kept); `bun run --cwd apps/web typecheck`. The fe-basis SHA (this commit) is the fork point of fe-list and fe-detail | T9 |
| T11 | be-eta | BE | migration test | `apps/api/src/test/migration/tracking-po-eta.migration.test.ts` (new), `apps/api/src/test/migration/purchase-tracking.test.ts` (target case `:210-211` gains `PO_ETA`), `apps/api/src/test/migration/qc-delivery-note-names.migration.test.ts` (read; edit only if its function assertion at `:80` breaks), `/tmp/purchase-revision/PU4/mutation/T11/` (scratch copies) | `backend-database`, `backend-testing` | D13, T02 | Cases of data.md → Migration test: a PO without an `AMENDED` row, a PO with an ETA-changing `AMENDED` row (AC28), a PO with a null ETA (no row), a draft PO (no row), one backfill case per eligible status of data.md → Migration shape step 2 (`ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`, PR-S2-F1): each PO gets exactly one row, with `initial_eta_date` = the `before` ETA of its oldest ETA-changing `AMENDED` row (else that row's `after` ETA, else the PO `expected_delivery_date`) and `eta_date` = the current `expected_delivery_date` (so `initial_eta_date` = `eta_date` = `expected_delivery_date` for a PO without such a row), a second run (no new row), the frozen trigger refuses an `initial_eta_date` change (AB1), the version CHECK, the widened target CHECK, the new function branch (a Packing List delete on a shipment incoming in `AWAITING_RECEIPT` with no other active Packing List is refused; a legacy SJ-only incoming stays updatable). The test is written after the SQL, so each tested constraint and the backfill status predicate (each eligible status removed in turn from the `WHERE` of step 2) get a mutation check on a scratch copy of the migration (each removed in turn: RED, then GREEN), recorded in the be-eta ledger. `bun run --cwd apps/api test:migration` | T8 |
| T12 | be-eta | BE | service (internal helper) | `apps/api/src/modules/application/purchase/internal/purchase-order-eta.shared.ts` (new), `apps/api/src/modules/application/purchase/po/approval/approval.service.ts` (one import, one call after the `APPROVED` change row at `:94`), `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` (one import, one call when `etaChanged` and the new ETA is not null, in the amend transaction after the PO update), tests `apps/api/src/test/purchase/po/po.approval.test.ts` (new cases), `apps/api/src/test/purchase/po/amend/` (new test file `amend.eta-row.test.ts`) | `backend-database`, `backend-testing` | A01, A02, A04, D01, D14 | Writers of data.md → Writers of the ETA row. Approval inserts `ON CONFLICT (po_id) DO NOTHING`; amend upserts and bumps `version` (BR21); null ETA writes nothing. `bun run --cwd apps/api test src/test/purchase/po/po.approval.test.ts src/test/purchase/po/amend/amend.eta-row.test.ts` (fails first: ETA row after approve with ETA; no row without ETA; amend ETA change sets `eta_date`, keeps `initial_eta_date`, `version + 1`; amend to null writes nothing; AC26 row part); `bun run --cwd apps/api typecheck` | T11 |
| T13 | be-eta | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (owned functions only, N2: new region `PO ETA` with `runRevisePoEta` and the exports `revisePoEta`, `listEtaHistory`, placed after `setRemark`), `apps/api/src/modules/application/purchase/tracking/tracking-eta-history.shared.ts` (new: the `UNION ALL` read), `tracking.controller.ts` (two handlers), `tracking.route.ts` (`GET /:poSlug/eta-history`, `PUT /:poSlug/eta`, `validate` and `requirePerm` before each), `tracking.schema.ts` (re-exports); tests `apps/api/src/test/purchase/tracking/tracking.po-eta.test.ts` (new), `tracking.eta-history.test.ts` (new), `tracking.rpc.types.test.ts` (new routes), `tracking.routes.limits.test.ts` (PUT body limit case) | `backend-endpoint`, `backend-auth`, `backend-testing` | A01, A04, A05, D09, D10, D14, S01, S02, S05, S11, S13 | PUT runs in `executeCommand` (PO row lock, replay before the state checks, `expected_version`), uses `isPoEtaRevisable`, writes the ETA row and one change row (target `PO_ETA`), never `expected_delivery_date` (BR20); the controller calls `logActivity`. `bun run --cwd apps/api test src/test/purchase/tracking/tracking.po-eta.test.ts src/test/purchase/tracking/tracking.eta-history.test.ts src/test/purchase/tracking/tracking.rpc.types.test.ts src/test/purchase/tracking/tracking.routes.limits.test.ts` (fails first: 401, 403 without the write key, 404 out of scope (AB4), AC11, AC13, AC25 and AB7 (`expected_delivery_date` unchanged), AC27 (three cases), AC24 (shipment revision row from a shipment save with a Packing List file), AC26 (history row from an amend), AC28 (history INITIAL), replay 200 `replayed: true` and parallel double submit one effect (AB2), `IDEMPOTENCY_CONFLICT`, `STALE_VERSION`, 422 same date and date before the PO date, history paging and order); `bun run --cwd apps/api typecheck` | T12 |
| T14 | be-monitor | BE | service, endpoint read | `apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts` (new: one SQL statement with CTEs for tracking status, indicators, latest ETA, `next_action`, filters, cards, window), `tracking.service.ts` (owned functions only, N2: `list` and the list row mapper it alone calls); tests `apps/api/src/test/purchase/tracking/tracking-monitor.shared.test.ts` (new), `tracking.open-list.test.ts` (new), and the tab callers (L174): `tracking.read.test.ts`, `tracking.read.snapshot.test.ts`, `tracking.routes.test.ts`, `tracking.item-lines.test.ts`, `tracking.quantity-flag.test.ts` (only the assertions that a `RECEIVED` PO is in `history`) | `backend-endpoint`, `backend-database`, `backend-testing` | D09, D10, S01, S05, S10, S22 | `bun run --cwd apps/api test src/test/purchase/tracking/tracking-monitor.shared.test.ts src/test/purchase/tracking/tracking.open-list.test.ts` (fails first: AC1, AC3 row, AC4, AC5, AC6, AC7, AC8 counts and card filter, AC9 rows and counts, AC10 and AC12 (dates as parameters), AC18 `MISSING_PACKING_LIST`, AC19 reference search, AC22, AC23, AC29; `ON_SCHEDULE` never with `OVERDUE` or `UPCOMING_ETA`; `source` = PO source and `priority` null (N3); query 400 for a `tracking_status` outside its tab; one SQL statement for rows and cards); then `bun run --cwd apps/api test src/test/purchase/tracking/` (the updated tab callers green); `bun run --cwd apps/api typecheck` | T8 |
| T15 | be-monitor | BE | service, endpoint read | `tracking.service.ts` (owned functions only, N2: `detail` and the detail builder it alone calls), `tracking-monitor.shared.ts` (QC quantities per item and unit, the `eta` block with `can_revise` from `isPoEtaRevisable` and the write key, `pending_reject_followup_count`); tests `apps/api/src/test/purchase/tracking/tracking.detail-qc.test.ts` (new) | `backend-endpoint`, `backend-testing` | D09, S01, S05, S10 | `bun run --cwd apps/api test src/test/purchase/tracking/tracking.detail-qc.test.ts` (fails first: AC2, AC3 detail, AC9 404, AC12 `initial_delay_days`, AC21 (row counts and versions of lots, decisions, follow-ups, coverage equal before and after list and detail reads), `qc.hold_qty` HOLD-decided only, `can_revise` false without the write key and when unshipped is 0, `pending_reject_followup_count` (BR17)); `bun run --cwd apps/api typecheck` | T14 |
| T16 | be-shipment | BE | service | `tracking.service.ts` (owned functions only, N2: the region `Shipment save with documents` (`:1189` to the end of `runUpdateShipment`), `assertDocumentFields`, `listShipments`, `getShipment`, and the shipment mapper they call: `missing_packing_list`), tests `apps/api/src/test/purchase/tracking/tracking.shipment-packing-list.test.ts` (new), `tracking.shipping.fixture.ts` (every shipment save attaches a Packing List), the SJ-only callers (L121): `tracking.shipment-documents.test.ts`, `tracking.shipment-documents.files.test.ts`, `tracking.shipment-days.test.ts`, `tracking.ship-date.test.ts`, `tracking.routes.test.ts` (shipment cases only), `tracking.routes.limits.test.ts` (shipment cases only), `apps/api/src/test/qc/incoming/incoming.shipment-sync.test.ts` | `backend-endpoint`, `backend-testing` | A04, S06, S13, S22 | Count active Packing List files (stored + new) before any file is stored; 0 before `Terima Fisik` → 422 at `documents`; SJ fields stay accepted (D4). `bun run --cwd apps/api test src/test/purchase/tracking/tracking.shipment-packing-list.test.ts` (fails first: AC15, AC16, AC18 save refused, AC32 Lokal, AC14 and AB5 (409 after `Terima Fisik`, ETA and documents unchanged), AC17 (a PL-only shipment still needs SJ at `Terima Fisik`), AC20 (reference change journal row), AC31 (`GET /deliveries` search by reference), AC33 (the stored Packing List file opens), AB6 (wrong type refused before storage), `missing_packing_list` on a legacy SJ-only shipment); then `bun run --cwd apps/api test src/test/purchase/tracking/ src/test/qc/incoming/incoming.shipment-sync.test.ts`; `bun run --cwd apps/api typecheck` | T8 |
| T17 | be-shipment | BE | service (QC code) | `apps/api/src/modules/application/qc/attachment/attachment.service.ts` (the delete count at `:339-342` only), tests `apps/api/src/test/qc/attachment/attachment.service.test.ts` (new cases), `apps/api/src/test/qc/attachment/attachment.routes.test.ts` (new case) | `backend-endpoint`, `backend-testing` | A04, D13, S13 | `bun run --cwd apps/api test src/test/qc/attachment/` (fails first: delete of the last active Packing List of a shipment incoming in `AWAITING_RECEIPT` → 422, nothing deleted; with a second Packing List → 200; a non-shipment incoming keeps the present rule; the DB branch of T4 is the floor: a direct SQL delete is refused); `bun run --cwd apps/api typecheck` | T16 |
| T18 | fe-list | FE | UI | `apps/web/src/features/purchase/tracking/components/tracking-list.tsx` (tabs `PO Terbuka`, `Produksi`, `Riwayat`), `components/tracking-open-list.tsx` (new: infinite table, AC35 headers), `components/tracking-open-cards.tsx` (new: seven cards as filters), `components/tracking-next-action.tsx` (new: one button per `next_action`); tests `apps/web/src/test/purchase/tracking/tracking-list.test.tsx`, `tracking-open-list.test.tsx` (new), `use.tracking-table-state.test.tsx` (mock gains the new hooks, L509) | `frontend-design`, `frontend-ui`, `frontend-testing` | FU01, FU02, FU04, FQ02, DS-F01, DS-F02, DS-G01, DS-G04, DS-G06, DS-W02 | `bun run --cwd apps/web test:ui src/test/purchase/tracking/tracking-open-list.test.tsx src/test/purchase/tracking/tracking-list.test.tsx` (fails first: AC30 tab order and next page on scroll, AC35 header order, AC8 card click sets the filter and the Selesai card opens `Riwayat` with `COMPLETED`, empty texts per case, `Prioritas` shows `-` for null); `bun run --cwd apps/web typecheck` | T10 |
| T19 | fe-list | FE | UI | `components/tracking-history-list.tsx` (column `Status Tracking`, filter `Selesai` and `Dibatalkan`), `components/tracking-delivery-list.tsx` (header and search label `No. Referensi / BL`); tests `apps/web/src/test/purchase/tracking/tracking-delivery-list.test.tsx`, `tracking-history-list.test.tsx` (new) | `frontend-ui`, `frontend-testing` | FU01, FQ02, DS-G01, DS-W02 | `bun run --cwd apps/web test:ui src/test/purchase/tracking/tracking-delivery-list.test.tsx src/test/purchase/tracking/tracking-history-list.test.tsx` (fails first: AC31 and AC35 header `No. Referensi / BL`, Riwayat filter values); `bun run --cwd apps/web typecheck` | T18 |
| T20 | fe-detail | FE | UI, form | `components/tracking-detail.tsx` (header status pill and indicators; the two new sections), `components/tracking-eta-section.tsx` (new), `components/tracking-eta-sheet.tsx` (new: `Ubah ETA` side panel, DS-M07 uncertain outcome with `Kirim Ulang` and the first key), `components/tracking-eta-history.tsx` (new), `tracking-eta-form.schema.ts` (new: form-only `.extend()` of the shared request and its converter); tests `apps/web/src/test/purchase/tracking/tracking-eta-sheet.test.tsx` (new), `tracking-eta-form.test.ts` (new), `tracking-detail.test.tsx` (mock gains the new hooks, L509) | `frontend-design`, `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF02, FF03, FF04, FU04, FQ01, FQ02, FQ04, DS-F04, DS-M01, DS-M07, DS-O01, DS-W01 | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-eta-form.test.ts` and `bun run --cwd apps/web test:ui src/test/purchase/tracking/tracking-eta-sheet.test.tsx src/test/purchase/tracking/tracking-detail.test.tsx` (fail first: AC13 reason error at the field, 422 mapped to the field, `Ubah ETA` hidden when `can_revise` is false (AC27) and without the write key, uncertain outcome keeps the key on `Kirim Ulang`, AC11 history rows with revision numbers, AC12 `Selisih dari ETA Awal`); `bun run --cwd apps/web typecheck` | T10 |
| T21 | fe-detail | FE | UI | `components/tracking-delivery-qc-section.tsx` (new: section `Pengiriman dan QC`, per item and per unit quantities, REJECT follow-up `Alert` with `Buka PO`), `components/tracking-detail.tsx` (section mount only); tests `apps/web/src/test/purchase/tracking/tracking-delivery-qc-section.test.tsx` (new) | `frontend-ui`, `frontend-testing` | FU01, FU04, FQ02, DS-O04, DS-O05 | `bun run --cwd apps/web test:ui src/test/purchase/tracking/tracking-delivery-qc-section.test.tsx` (fails first: AC2 and AC3 values, AC34 `Alert` and the link to `/purchase/po/$slug`); `bun run --cwd apps/web typecheck` | T20 |
| T22 | fe-detail | FE | UI, form | `tracking-form.schema.ts` (shipment form: Packing List only, min 1 active Packing List before `Terima Fisik`, no SJ fields in the request), `components/tracking-shipment-form-body.tsx`, `components/tracking-shipment-documents.tsx` (no `Jenis`; legacy SJ files read only), `components/tracking-shipment-card.tsx` (Packing List `Lihat` and `Unduh`, pill `PL Belum Ada`, label `No. Referensi / BL`), `components/tracking-shipment-sheet.tsx` (only if the form body props change); tests `apps/web/src/test/purchase/tracking/tracking-form.test.ts`, `tracking-shipment-sheet.test.tsx`, `tracking-shipment-documents.test.tsx`, `tracking-shipment-display.test.tsx`, `tracking-shipments-section.test.tsx` | `frontend-forms`, `frontend-ui`, `frontend-testing` | FF01, FF02, FU01, FQ01, FQ02, DS-O01, DS-W01 | `bun run --cwd apps/web test:logic src/test/purchase/tracking/tracking-form.test.ts` and `bun run --cwd apps/web test:ui src/test/purchase/tracking/tracking-shipment-sheet.test.tsx src/test/purchase/tracking/tracking-shipment-documents.test.tsx src/test/purchase/tracking/tracking-shipment-display.test.tsx src/test/purchase/tracking/tracking-shipments-section.test.tsx` (fail first: AC16 error `Unggah minimal 1 file Packing List.` at `documents`, the request carries no `sj_files`, `delivery_note_number`, `delivery_note_date` (D4), AC33 `Lihat` and `Unduh`, `PL Belum Ada` on a legacy shipment, the hint on `Catatan`); `bun run --cwd apps/web typecheck` | T21 |
| T23 | merge | ARC | integration | the five track branches into `feature/purchase-tracking-delivery` | none (merge) | – | Merge order (N2): be-eta, be-monitor, be-shipment, fe-list, fe-detail, each a merge commit. After each merge: `bun run --cwd apps/api typecheck` and `bun run --cwd apps/web typecheck`. After the last: `bun run --cwd apps/api test src/test/purchase/tracking/ src/test/purchase/po/ src/test/qc/attachment/ src/test/qc/incoming/incoming.shipment-sync.test.ts`; `bun run --cwd apps/api test:migration`; `bun run --cwd apps/web test:logic src/test/purchase/tracking`; `bun run --cwd apps/web test:ui src/test/purchase/tracking`; `bun scripts/check-parity.ts --strict`. Migration timestamp check (N1) | T13, T15, T17, T19, T22 |
| T24 | integration | BE | integration test | `apps/api/src/test/purchase/tracking/tracking.pu4-integration.test.ts` (new) | `backend-testing` | T02, D14 | Cross-track cases on the merged branch: PUT ETA then list `OVERDUE` and cards (AC11 → AC12); `can_revise` of the detail equals the PUT outcome for each BR22 state (AC27); a shipment save with a Packing List then its ETA change shows in the history and moves the latest ETA (AC24 → AC12); a legacy SJ-only shipment shows `MISSING_PACKING_LIST` until a save adds a Packing List (AC18). `bun run --cwd apps/api test src/test/purchase/tracking/tracking.pu4-integration.test.ts`; the behavior exists after T23, so each case gets a mutation check instead of a first red run: one owned hunk reverted in a scratch copy under `/tmp/purchase-revision/PU4/mutation/T24/` → RED, restored → GREEN, both in the ledger; `bun run --cwd apps/api typecheck` | T23 |
| T25 | be | BE | self-review | – | `backend-security-review`, `backend-code-review` | – | Per be track: affected tests and `bun run --cwd apps/api typecheck` green; security evidence file `docs/reviews/2026-12-28-purchase-tracking-delivery-<track>-security.md`; track CODE review `APPROVED` (reviewer codex, cap 5). Ledger row `self-review BE` with the security checklist. No full gate here | T24 |
| T26 | be | BE | hand-off | – | none (hand-off) | – | Hand-off message: merged SHA of T23 and T24, next ARC (Mikael) for records. BE stops | T25 |
| T27 | fe | FE | self-review | – | `frontend-security-review`, `frontend-code-review` | – | Per fe track and fe-basis: affected tests and `bun run --cwd apps/web typecheck` green; security evidence file `docs/reviews/2026-12-28-purchase-tracking-delivery-<track>-security.md`; track CODE review `APPROVED`. Ledger row `self-review FE` with the security checklist. No full gate here | T23 |
| T28 | fe | FE | hand-off | – | none (hand-off) | – | Hand-off message: merged SHA of T23, next ARC (Mikael) for records. FE stops | T27 |
| T29 | docs | ARC | records | `docs/modules/purchase/tracking-simplify/` (status `implemented`), the neighbor deltas in `docs/modules/purchase/tracking/` and `docs/modules/purchase/shipment-arrival/` (`implemented`), `docs/prd/README.md` (row status `qa`), `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (the two new endpoints) | `module-documentation` | – | Links resolve; statuses `implemented`; `bun run --cwd apps/api postman:validate`; committed before the CODE branch review | T7, T26, T28 |
| T30 | docs | ARC | hand-off | – | none (hand-off) | – | Hand-off message: records commit, next QA (Mikael). ARC stops | T29 |
| T31 | qa | QA | black box | `docs/qa/<YYYY-MM-DD>-purchase-tracking-delivery.md` → Black box | `frontend-testing`, `backend-testing` | – | Per `docs/qa/README.md` → Black box testing: one BB case per AC (AC1–AC35) with negative, boundary, and permission cases; live browser run on a Haiku subagent in a visible split pane, screenshots checked by the QA session; every row PASS | T30 |
| T32 | qa | QA | white box | `docs/qa/<YYYY-MM-DD>-purchase-tracking-delivery.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | Per `docs/qa/README.md` → White box testing: one WB row per BR (BR1–BR24) and per abuse case (AB1–AB7) with `path:line` and its test (AC and BR coverage below); security evidence files PASS; CODE branch review `APPROVED` | T30 |
| T33 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`: every AC has a BB case, every BR has a WB row, every finding has a status; QA final review round `APPROVED` (`.agents/prompt-review.md` → Team mode) | T31, T32 |
| T34 | qa | QA | hand-off | `docs/qa/<YYYY-MM-DD>-purchase-tracking-delivery.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish` (push, draft PR to `staging`, CI check), end stop to the user. QA stops | T33 |

T4 is the contract lock: one task and one commit for the migration, the constants, and the shared schemas (L111).

Notes (only decisions a skill template cannot show):

- N1 Migration. Folder `<ts>_tracking_po_eta`. The timestamp is later than the newest folder on `origin/staging` at T4
  start; at plan time that is `20261230000100_recommendation_approval` (checked 2026-12-28). Proposal:
  `20261231040000`. One migration, `migrate deploy` only, data-preserving (the production DB is never reset): it
  creates `purchase_tracking_po_etas` (PK, FK `RESTRICT`, CHECK `purchase_tracking_po_etas_version_check`, trigger
  `purchase_tracking_po_etas_initial_frozen`); backfills with `INSERT ... SELECT ... ON CONFLICT (po_id) DO NOTHING`;
  widens the CHECK `purchase_tracking_changes_target_valid` to add `PO_ETA` (current set:
  `20261214130000_tracking_production_batches/migration.sql:76`; the operation CHECK at `:78` stays); replaces the
  body of `qc_arrival_delivery_note_document_check` with `CREATE OR REPLACE` (the three constraint triggers at
  `20261221100200_qc_delivery_note_names/migration.sql:128-152` stay); adds the partial GIN index
  `purchase_tracking_shipments_reference_trgm_idx`. At T23, when `origin/staging` holds a migration with a later
  timestamp, ARC renames this folder to a later timestamp before any shared deploy, and runs T7 again on the renamed
  folder. Deploy checks (data.md, T7): backfill row count, second run adds nothing, function body, triggers present,
  widened CHECK, index created.
- N2 `tracking.service.ts` is shared at function level. be-eta adds a new region after `setRemark` (`:1835`) and does
  not edit any existing function. be-monitor edits `list` (`:350`), `detail` (`:583`), and the private builders that only
  they call. be-shipment edits the region `Shipment save with documents` (`:1189`), `listShipments` (`:592`), `getShipment`
  (`:611`), and the shipment mapper they call. A helper that two tracks need stays unchanged; the track adds its own new
  function instead. Merge order: be-eta, be-monitor, be-shipment (the smallest hunk first; be-shipment last because its
  fixture change makes all shipment saves carry a Packing List). Only be-eta edits `tracking.controller.ts` and
  `tracking.route.ts`.
- N3 Source and Priority (BR5): until PU1 merges, `source` = `PurchaseOrderSource` and `priority` = null; the web shows
  `-`. After PU1 merges into `staging`, a follow-up task on this branch (or the next merge of `origin/staging`) maps the
  PU1 field. Decided (user, start bundle 2026-12-28): the slice that merges into `staging` second rebases and adds the
  mapping on its own branch before its PR is ready. No separate follow-up branch.
- N4 Cross-slice merge order: the slice that merges into `staging` second merges `origin/staging` into its branch first.
  `approval.service.ts`: keep the PU1 gate change and the PU4 helper call, both. `amend.service.ts`: same. `schema.prisma`:
  keep both models. A conflict outside these hunks stops the merge.
- N5 Every new backend test that saves a shipment attaches a Packing List file, so it passes before and after T16.
- N6 PO detail link (`apps/web/src/features/purchase/po/components/po-tracking-link.tsx`, test
  `apps/web/src/test/purchase/po/components/po-detail.test.tsx:320-336`): it sends `tab: "history"` for a `RECEIVED` or
  `CANCELLED` PO as the back target of the tracking detail. The detail opens by slug, so it keeps working. Assumption:
  no change in PU4 (ui.md does not change the PO detail). QA T31 checks the link. Accepted (user, start bundle 2026-12-28).
- N7 Reviews: each track's CODE review runs on its branch before T23 (codex gpt-6-luna effort high, `codex exec -s
  read-only`, `CODEX_HOME=~/.codex`, parallel slices, cap 5). The security review runs in the building session.

## AC and BR coverage

| AC | Test (task) | QA black box |
|---|---|---|
| AC1 | `tracking.open-list.test.ts` (T14) | yes |
| AC2 | `tracking.detail-qc.test.ts` (T15); `tracking-delivery-qc-section.test.tsx` (T21) | yes |
| AC3 | T15 detail; T14 row `PENDING_QC`; T21 | yes |
| AC4 | T14 | yes |
| AC5 | T14 | yes |
| AC6 | T14 | yes |
| AC7 | T14 | yes |
| AC8 | T14 counts; `tracking-open-list.test.tsx` (T18) | yes |
| AC9 | T14 rows and counts; T15 404 | yes |
| AC10 | `tracking-monitor.shared.test.ts` (T14) | yes |
| AC11 | `tracking.po-eta.test.ts` (T13); T24; T20 | yes |
| AC12 | T14 service; T15 `initial_delay_days`; T24 | yes |
| AC13 | T13; T20 | yes |
| AC14 | `tracking.shipment-packing-list.test.ts` (T16) | yes |
| AC15 | T16 | yes |
| AC16 | T16; T22 | yes |
| AC17 | T16 (receive still needs SJ) | yes (existing `Terima Fisik` dialog) |
| AC18 | T14 indicator; T16 save refused; T24 | yes |
| AC19 | T14 | yes |
| AC20 | T16 | yes |
| AC21 | T15 | yes |
| AC22 | T14 | yes |
| AC23 | T14 | yes |
| AC24 | T13; T24 | yes |
| AC25 | T13 | yes (PO detail and print) |
| AC26 | T12 row; T13 history | yes |
| AC27 | T13; T24; T20 (hidden action) | yes |
| AC28 | `tracking-po-eta.migration.test.ts` (T11); T13 | yes |
| AC29 | T14 | yes |
| AC30 | T18 | yes |
| AC31 | T16 search; T19 header | yes |
| AC32 | T16 | yes |
| AC33 | T16 file read; T22 | yes |
| AC34 | T21 | yes |
| AC35 | T18; T19 | yes |

| BR | White-box row source (task) |
|---|---|
| BR1 | tab membership in `tracking-monitor.shared.ts` (T14) |
| BR2 | status `CASE` (T14) |
| BR3 | `COMPLETED` condition (T14) |
| BR4 | cards in the same statement (T14); card filters (T10, T18) |
| BR5 | row fields (T14); headers (T18) |
| BR6 | indicators (T14) |
| BR7 | table, frozen trigger (T4, T11); writers (T12); `eta` block (T15) |
| BR8 | strict request and reason rule (T4); PUT and history (T13) |
| BR9 | shipment lock after `Terima Fisik` (T16, existing) |
| BR10 | save rule (T16); form (T22) |
| BR11 | function branch (T4, T11); save rule (T16); QC delete (T17) |
| BR12 | file preview and download (T16 read, T22) |
| BR13 | trigram index (T4); search (T14, T16); labels (T19, T22) |
| BR14 | quantities (T14, T15) |
| BR15 | QC quantities (T15) |
| BR16 | read only (T15, AC21) |
| BR17 | follow-up count (T15); `Alert` (T21) |
| BR18 | journal row `PO_ETA` (T13); shipment journal (T16) |
| BR19 | backfill (T4, T11); approval writer (T12) |
| BR20 | PUT never writes `expected_delivery_date` (T13) |
| BR21 | amend writer (T12); history (T13) |
| BR22 | `isPoEtaRevisable` (T4); PUT (T13); `can_revise` (T15) |
| BR23 | latest ETA (T14) |
| BR24 | tabs (T10, T18) |

Abuse cases: AB1 (T11, T13), AB2 (T13), AB3 (T4), AB4 (T13, T14, T15), AB5 (T16), AB6 (T16), AB7 (T13). QA T32 gives
each a WB row.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC holder (executor claude:sonnet) | `feature/purchase-tracking-delivery` | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/<ts>_tracking_po_eta/`, `packages/shared/src/purchase/tracking/` (no route, flow §6.2). ARC keeps these after the lock | `apps/web/`, `apps/api/src/` |
| fe-basis | FE holder (executor claude:sonnet) | `feature/purchase-tracking-delivery`, after T8 and before the fe fork | `apps/web/src/features/purchase/tracking/tracking.service.ts`, `tracking.queries.ts`, `use.tracking.ts`, `tracking.labels.ts`, `tracking-change.ts`, `tracking-search.ts`, `components/tracking-status-pills.tsx`, `apps/web/src/app/(application)/purchase/tracking/index.tsx`; tests `apps/web/src/test/purchase/tracking/` files of T9 and T10 | `apps/api/`, `packages/`, every other `components/` file |
| be-eta | BE holder (executor claude:sonnet) | `../ERP-FLAMBOYAN-pu4-tracking-be-eta`, `feature/purchase-tracking-delivery-be-eta` | `apps/api/src/modules/application/purchase/internal/purchase-order-eta.shared.ts`, `apps/api/src/modules/application/purchase/po/approval/approval.service.ts` (one hunk, N4), `apps/api/src/modules/application/purchase/po/amend/amend.service.ts` (one hunk, N4), `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (new region only, N2), `tracking-eta-history.shared.ts`, `tracking.controller.ts`, `tracking.route.ts`, `tracking.schema.ts`; tests: `apps/api/src/test/migration/tracking-po-eta.migration.test.ts`, `apps/api/src/test/migration/purchase-tracking.test.ts`, `apps/api/src/test/purchase/po/po.approval.test.ts`, `apps/api/src/test/purchase/po/amend/amend.eta-row.test.ts`, `apps/api/src/test/purchase/tracking/tracking.po-eta.test.ts`, `tracking.eta-history.test.ts`, `tracking.rpc.types.test.ts`, `tracking.routes.limits.test.ts` (new PUT case only); the evidence file `docs/reviews/2026-12-28-purchase-tracking-delivery-be-eta-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, the functions of N2 owned by other tracks |
| be-monitor | BE holder (executor claude:sonnet) | `../ERP-FLAMBOYAN-pu4-tracking-be-monitor`, `feature/purchase-tracking-delivery-be-monitor` | `apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts`, `tracking.service.ts` (`list`, `detail`, and their own builders, N2); tests: `apps/api/src/test/purchase/tracking/tracking-monitor.shared.test.ts`, `tracking.open-list.test.ts`, `tracking.detail-qc.test.ts`, the tab assertions in `tracking.read.test.ts`, `tracking.read.snapshot.test.ts`, `tracking.routes.test.ts`, `tracking.item-lines.test.ts`, `tracking.quantity-flag.test.ts`; the evidence file `docs/reviews/2026-12-28-purchase-tracking-delivery-be-monitor-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `tracking.controller.ts`, `tracking.route.ts`, the shipment cases of `tracking.routes.test.ts` |
| be-shipment | BE holder (executor claude:sonnet) | `../ERP-FLAMBOYAN-pu4-tracking-be-shipment`, `feature/purchase-tracking-delivery-be-shipment` | `tracking.service.ts` (the shipment region, `listShipments`, `getShipment`, the shipment mapper, N2), `apps/api/src/modules/application/qc/attachment/attachment.service.ts` (delete count only); tests: `apps/api/src/test/purchase/tracking/tracking.shipment-packing-list.test.ts`, `tracking.shipping.fixture.ts`, `tracking.shipment-documents.test.ts`, `tracking.shipment-documents.files.test.ts`, `tracking.shipment-days.test.ts`, `tracking.ship-date.test.ts`, the shipment cases of `tracking.routes.test.ts` and `tracking.routes.limits.test.ts`, `apps/api/src/test/qc/incoming/incoming.shipment-sync.test.ts`, `apps/api/src/test/qc/attachment/attachment.service.test.ts`, `attachment.routes.test.ts`; the evidence file `docs/reviews/2026-12-28-purchase-tracking-delivery-be-shipment-security.md` | `apps/web/`, `packages/`, `apps/api/prisma/`, `tracking.controller.ts`, `tracking.route.ts`, the tab assertions of `tracking.routes.test.ts` |
| fe-list | FE holder (executor claude:sonnet) | `../ERP-FLAMBOYAN-pu4-tracking-fe-list`, `feature/purchase-tracking-delivery-fe-list` | `apps/web/src/features/purchase/tracking/components/tracking-list.tsx`, `tracking-open-list.tsx`, `tracking-open-cards.tsx`, `tracking-next-action.tsx`, `tracking-history-list.tsx`, `tracking-delivery-list.tsx`; tests `tracking-list.test.tsx`, `tracking-open-list.test.tsx`, `tracking-history-list.test.tsx`, `tracking-delivery-list.test.tsx`, `use.tracking-table-state.test.tsx`; the evidence file `docs/reviews/2026-12-28-purchase-tracking-delivery-fe-list-security.md` | `apps/api/`, `packages/`, the fe-basis files, the fe-detail files |
| fe-detail | FE holder (executor claude:sonnet) | `../ERP-FLAMBOYAN-pu4-tracking-fe-detail`, `feature/purchase-tracking-delivery-fe-detail` | `components/tracking-detail.tsx`, `tracking-eta-section.tsx`, `tracking-eta-sheet.tsx`, `tracking-eta-history.tsx`, `tracking-delivery-qc-section.tsx`, `tracking-shipment-form-body.tsx`, `tracking-shipment-documents.tsx`, `tracking-shipment-card.tsx`, `tracking-shipment-sheet.tsx`, `apps/web/src/features/purchase/tracking/tracking-form.schema.ts`, `tracking-eta-form.schema.ts`; tests of T20–T22; the evidence file `docs/reviews/2026-12-28-purchase-tracking-delivery-fe-detail-security.md` | `apps/api/`, `packages/`, the fe-basis files, the fe-list files |
| docs | ARC (plan owner; orchestrator session) | `feature/purchase-tracking-delivery`, after the merges | `docs/modules/purchase/tracking-simplify/`, the PU4 sections of `docs/modules/purchase/tracking/` and `docs/modules/purchase/shipment-arrival/`, `docs/prd/README.md`, the Postman collection, the plan's ledger | `apps/*/src/`, `packages/` |
| qa | QA holder | `feature/purchase-tracking-delivery`, after the records commit | `docs/qa/<YYYY-MM-DD>-purchase-tracking-delivery.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

The ownership rows were grepped against each other (L228): `tracking.service.ts`, `tracking.routes.test.ts`, and
`tracking.routes.limits.test.ts` appear in more than one row, each with function-level or case-level ownership (N2).

## Execution Context

- Tier: `Full`
- Execution mode: `1` (Full execution; user, start bundle 2026-12-28)
- Transport: `orca` (Orca 1.4.322, Orca chat session)
- Orchestrator: `claude:opus` (the user's session)
- Doc author: `claude:opus`
- Doc reviewer: `codex:gpt-6-luna` effort high (cli `codex exec -s read-only`, `CODEX_HOME=~/.codex`)
- Main executor (contract): `claude:sonnet` (ARC)
- Parallel executors: `be-eta = claude:sonnet; be-monitor = claude:sonnet; be-shipment = claude:sonnet; fe-basis = claude:sonnet; fe-list = claude:sonnet; fe-detail = claude:sonnet` (one per track)
- Per-position fields: `SA executor = claude:opus; Contract executor = claude:sonnet; be run shape = three parallel worktrees (be-eta, be-monitor, be-shipment), one task per launch (L215); fe run shape = fe-basis on <branch>, then two parallel worktrees (fe-list, fe-detail); Code reviewer (branch) = codex:gpt-6-luna effort high; QA final reviewer = codex:gpt-6-luna effort high`
- Code reviewer: `codex:gpt-6-luna` effort high
- QA final reviewer: `codex:gpt-6-luna` effort high
- Live browser QA: `claude:haiku` (subagent, visible split pane)
- Review cap: `5` (Full)
- Finish: push + draft PR to `staging` + CI check
- GitHub tracking: `yes`
- Team mode: `team`
- Positions: `SA=Mikael; ARC=Mikael; BE=Mikael; FE=Mikael; QA=Mikael` (one holder, mikaeladityan.99@gmail.com)
- QA report: `docs/qa/<YYYY-MM-DD>-purchase-tracking-delivery.md` (date at QA start)
- Contract SHA: `2c9e8040fb` (T4, 2026-12-28)
- Fork SHA (be tracks start here = Contract SHA; fe tracks start at the fe-basis SHA of T10): be = the records commit on top of `2c9e8040fb` (docs only; see the `fan-out` ledger row); fe = `PENDING` (T10)
- Base commit: `6649d73614` (`origin/staging`, merge base of the branch; start bundle 2026-12-28)
- Environment per track (orchestrator O3, 2026-12-28; local Postgres on localhost:5432; one Redis server per slot,
  `--save '' --appendonly no`; dev `REDIS_DB` 15, test 14; the full parallel suite uses the shared test Redis 6380 with its lock):

| Track | Worktree | Development database | Test database | Redis port | API port | Vite port |
|---|---|---|---|---|---|---|
| contract, then integration and QA | `<branch>` (`../ERP-FLAMBOYAN-pu4-tracking`) | `flamboyan_pu4trk` | `flamboyan_pu4trk_test` | 6420 | 3140 | 3141 |
| be-eta | `<branch>-be-eta` | `flamboyan_pu4trk_eta` | `flamboyan_pu4trk_eta_test` | 6422 | – | – |
| be-monitor | `<branch>-be-monitor` | `flamboyan_pu4trk_mon` | `flamboyan_pu4trk_mon_test` | 6424 | – | – |
| be-shipment | `<branch>-be-shipment` | `flamboyan_pu4trk_ship` | `flamboyan_pu4trk_ship_test` | 6426 | – | – |
| fe-basis, fe-list, fe-detail | `<branch>` (fe-basis), `<branch>-fe-list`, `<branch>-fe-detail` | – (web logic and UI suites only) | – | – | – | – |
- Roster source: user 2026-12-27 (wave 1 roster); user 2026-12-27 reviewer effort change medium → high

## GitHub

Only when `GitHub tracking: yes`. Filled by `github-tracking` after the approval (T6).

- Milestone: #94
- Phase issues: SA #1111 (closed at the SA hand-off), ARC #1112, BE #1113, FE #1114, QA #1115
- Issues: contract #1116, fe-basis #1117, be-eta #1118, be-monitor #1119, be-shipment #1120, fe-list #1121, fe-detail #1122,
  docs #1123 (T1–T3, T6, T23–T30), qa #1124 (T31–T34)
- Branch cleanup: ask after merge (`POLICY.md`, auto-delete off); the question lists the track branches
  (`<branch>-be-eta`, `-be-monitor`, `-be-shipment`, `-fe-list`, `-fe-detail`) and, on its own line, `<branch>`

## Ledger

Format and writer: `docs/ai-development-flow.md` §7. Each track branch keeps its own ledger table (L479); ARC copies
the track rows into the main table at T23.

### Main (`feature/purchase-tracking-delivery`)

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| self-review SA | – | claude:opus | `f54a3ea0a9` → `0cc16dbd5e` | README → Self-review Part A (design, 2026-12-27) | – | Every user answer in the docs (Q1–Q8, R1, R2, D1–D5, RO1); no invented rule or term; each AC testable; every BR has an AC (BR5 → AC35, BR12 → AC33, BR17 → AC34); every screen has Screen flow and Elements with data sources; Screen design decisions before Elements (L326); BR5 and BR13 UI columns tested by AC35 (L525) |
| self-review ARC | T5 | claude:opus | `0cc16dbd5e` → this plan commit | `plan-checks.md` greps (L148, L115, L174, L121, L509, L167, L228, L568) | – | Contract lock first with the two-app typecheck; no `apps/api/src/` path in the lock; no new permission key; migration two phases, timestamp rule, data-preserving, widened CHECK and deploy checks named (N1, T7); every task has Owner, Layer, Files, REQUIRED SKILL, Rules, Verification, Depends; ownership per track with function-level rules (N2); every AC mapped to a test or a QA BB case and every BR to a WB row (AC and BR coverage); grep hits with owner rows: `tracking.schema.test.ts:730` (T4), `tracking-change.ts:12` (T9), `purchase-tracking.test.ts:210` (T11), the tab callers (T14), the SJ-only shipment callers (T16), the `use.tracking` mocks (T18, T20), `po-detail.test.tsx:320-336` (N6, assumption); `expected_delivery_date` writers after `ORDERED`: only amend (T12) |
| review-DESIGN | – | codex:gpt-6-luna high | `373f930217` → `58d9598c3e` | `codex exec -s read-only` r1 (3 slices) + r2 delta | 0 | APPROVED r2; records `45db658768`, `0cc16dbd5e` |
| review-PLAN | – | codex:gpt-6-luna high | `e883dbf7ae` → `65697069bc` | `codex exec -s read-only` r1 (2 slices) + r2 delta | 0 | r1 REVISE (S2-F1 backfill per status, fixed `65697069bc`); APPROVED r2; records `5747c576c6`, `6502fa6329` |
| approval | T6 | claude:opus (orchestrator) | `9c105931be` → this commit | start bundle (user 2026-12-28); `bun scripts/base-branch.ts --fetch --require`; `bun run check:workflow` | 0 | Design and plan approved, mode 1, N6 accepted, N3 decided (second merger maps); Base commit `6649d73614` |
| readiness | – | claude:sonnet (Orca probe, dispatch ctx_ff107b97238e) | `6649d73614` → `697e2c0e2a` (throwaway branch, removed) | file, `bun --version`, `git status`, `pg_isready`, `redis-cli ping`, two commits | 0 | O3 smoke pass 2026-12-28 (Orca 1.4.322, sonnet effort medium); slots created: 8 databases, Redis 6420–6426 |
| launch | T4 phase A | claude:sonnet (Orca dispatch ctx_cb68ad461bea) | `9f088bde68` → – | schema.prisma only | 0 | contract lock phase A (O4); checkpoint |
| migrate diff | T4 | claude:opus (orchestrator) | – | `prisma migrate diff --from-config-datasource --to-schema` on `flamboyan_pu4trk` → `20261231040000_tracking_po_eta` | 0 | generated SQL held 5 drift `DROP INDEX` (hand-written partial indexes); phase B removed them |
| contract | T4 | claude:sonnet (Orca dispatches ctx_c88fe3dd5a1a, ctx_c8aaeae430e5) | `91deec01b1` → `2c9e8040fb` | migrate deploy/status (dev, test), generate, `test:migration`, shared tests and gate, `check:parity`, two-app typecheck | 0 (after one fix) | test:migration 1536 pass; shared 152 pass; API green; web error only `tracking-change.ts:12` (T9). First function branch failed 42703; SQL fixed; the two disposable slot DBs were dropped and recreated by the orchestrator. Deviation (orchestrator decision): one line `PO_ETA: ["SET", "UPDATE"]` in `tracking.shared.ts` `OPERATIONS_OF_TARGET` (exhaustive map; data.md → Records) so the be tracks start green. Orchestrator check: `_prisma_migrations.checksum` = `shasum -a 256` (`8830683b…`) on both DBs; only DROP is the target CHECK drop-and-add; backfill matches data.md step 2 |
| hand-off | T8 | claude:opus (orchestrator, ARC) | `2c9e8040fb` | contract SHA to BE (be-eta, be-monitor, be-shipment) and FE (fe-basis); listed web caller `tracking-change.ts:12` (T9) | – | T7 (production dump rehearsal) runs later, before T29 |

### be-eta

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### be-monitor

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### be-shipment

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### fe-list

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

### fe-detail

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| launch | T9, T10 | claude:sonnet (Orca dispatch ctx_ee89ac6df057) | `d293fa81dc` → `4e5fca2f52` | web gate (7831 logic), `test:ui src/test/purchase/tracking` (536), verify-greps | 0 | T9 `3d534ab556`, T10 `4e5fca2f52` = fe-basis SHA. Five old test cases rewritten for the new default tab `open` (T10 text changes the default; each has an updated case, the Produksi case kept). Orchestrator rerun: `test:logic src/test/purchase/tracking` 465 pass. Left to fe-list: `useTrackingTableState` default tab |
| launch | T18 | claude:sonnet (Orca dispatch ctx_7afc6077b6de) | `4e5fca2f52` → – | fe-list from the fe-basis SHA | – | approved deviation: one default line in `use.tracking.ts` (fe-basis file) |
| launch | T20 | claude:sonnet (Orca dispatch ctx_8afb508cccbd) | `4e5fca2f52` → – | fe-detail from the fe-basis SHA | – | – |
| task | T18 | claude:sonnet (Orca dispatch ctx_7afc6077b6de) | `4e5fca2f52` → `ebe9b26ef0` | test:ui 59, logic 7831, typecheck, conventions, verify-greps, parity | 0 | Tab `PO Terbuka` (seven cards, 16-column infinite list, next action); approved deviation: `use.tracking.ts` default tab `open`. Two tests renamed for the new default (T10/T18 text), Produksi case kept. Arch FL1 timed out at 60 s under host load 50, passed at 400 s. Orchestrator rerun: T18 UI 59 pass |
| task | T20 | claude:sonnet (Orca dispatch ctx_8afb508cccbd) | `4e5fca2f52` → `2dcef76ea9` | test:logic 10, test:ui 124, typecheck, gate (second run; first FL1 timeout under load), parity | 0 | ETA section, `Ubah ETA` panel, ETA history; header pill and badges. No test removed. Orchestrator rerun: T20 UI 124 pass. Worker ended without worker_done; continuation T21 sent |
| task | T19 + security | claude:sonnet (Orca dispatch ctx_574271f9980c) | `ebe9b26ef0` → `f1d92f2dd3` | gate (arch 13, logic 7831, typecheck), test:ui 49, verify-greps, parity | 0 | T19 `56aae0158d` (Status Tracking column, Selesai/Dibatalkan filter, No. Referensi / BL); evidence `f1d92f2dd3` PASS with one low (next-action button has no target permission check) → fix batch with the CODE review. Orchestrator rerun: 49 pass |
| task | T21 | claude:sonnet (Orca dispatch ctx_8afb508cccbd) | `2dcef76ea9` → `7d6c37574f` | gate, test:ui 132, typecheck, verify-greps, parity | 0 | Section `Pengiriman dan QC` with REJECT follow-up Alert. Orchestrator rerun: 107 pass |
| task | T16 | claude:sonnet (Orca dispatch ctx_3a306d942b40) | `d293fa81dc` → `6a2c7ac240` | packing-list test RED 10 → 16 pass; tracking folder 528 pass / 4 fail (3 load timeouts pass on rerun, 1 AC20 list-tab case owned by be-monitor T14) | 0 | Packing List required on every shipment save (BR10). SJ-only callers moved to a Packing List; one old case (either file type is enough) removed because BR10 changes it. Worker ended without worker_done |
| task | T14 | claude:sonnet (Orca dispatch ctx_c1d040a27213) | `d293fa81dc` → `66b673fd07` | API gate, typecheck, parity; tracking folder 539 pass | 0 | One monitor SQL statement (status, latest ETA, indicators, next_action, cards). Old test edits follow BR1 (RECEIVED stays on the first tab) and the api.md 400 rules. Rule break: one heredoc append (content checked). Orchestrator rerun: `tracking-monitor.shared.test.ts` 9 pass |
| launch | T15, T17, T22 | claude:sonnet (Orca dispatches be-monitor ctx_bf52d56c5126, be-shipment follow-up of ctx_3a306d942b40, fe-detail ctx_c210c4fc60e1) | – | continuations; T17 and T22 with security rows | – | – |
| review-CODE | r1 fe-list | codex:gpt-6-luna high | `f1d92f2dd3` | two slices, diff `4e5fca2f52..f1d92f2dd3` (13 files) | APPROVED, 0 high/medium (1 low) | `docs/reviews/2026-12-28-purchase-tracking-delivery-code-fe-list-r1.md`; low fix dispatch ctx_a811502433ca, no new round |
| task | T12 | claude:sonnet (Orca dispatch ctx_73c7ee7b4c05) | `35ba5d9d78` → `7951f3d921` | 25 tests, gate, parity | 0 | `purchase-order-eta.shared.ts`, one hunk each in approval and amend. Blocker: the ETA FK is RESTRICT and test cleanups never delete ETA rows (`amend.discount`, `po.approval-hierarchy` fail in cleanup) |
| deviation | T12 | claude:opus (orchestrator, ARC) | `7951f3d921` | ownership decision | – | FK stays RESTRICT (audit data). be-eta may add one `purchaseTrackingPoEta.deleteMany` in `setup.ts` and before each `purchaseOrderChange.deleteMany` in `apps/api/src/test` (38 files; none overlaps be-monitor or be-shipment). Plan gap: the L148/L115 grep missed RESTRICT children in cleanups. Dispatch ctx_65f0bd1762b2; lesson candidate |
| task | T22 + security | claude:sonnet (Orca dispatch ctx_c210c4fc60e1) | `7d6c37574f` → `20b939615a` | gate, test:ui 588, typecheck, verify-greps, parity | 0 | T22 `7a94e54f25` Packing List only form and card; old SJ-field tests rewritten per ui.md AC15 and D4 (each has a PU4 replacement; AC95 now asserts no field). Evidence PASS, no findings |
| review-CODE | r1 fe-detail | codex:gpt-6-luna high | `20b939615a` | three slices, diff `4e5fca2f52..20b939615a` (23 files) | APPROVED, 0 high/medium (1 low: OWASP rows) | `docs/reviews/2026-12-28-purchase-tracking-delivery-code-fe-detail-r1.md`; low fix ctx_801d7ce50c4c, no new round |
| fix | fe-detail low | claude:sonnet (Orca dispatch ctx_801d7ce50c4c) | `20b939615a` → `71e300c130` | docs only | 0 | Full OWASP report block in the fe-detail evidence, one Status: PASS. Track fe-detail settled (CODE r1 APPROVED + low fixed) |
| fix | fe-list low | claude:sonnet (Orca dispatch ctx_a811502433ca) | `f1d92f2dd3` → `92116c1389` | test:ui tracking 576, verify-greps, typecheck, logic 7831, arch 13/13 at 400 s | 0 | Next action hidden without the destination read key (`41b43dfb94`, new test 8 pass; orchestrator rerun 8 pass); evidence updated, Status PASS. Track fe-list settled |
| fix | be-eta cleanup (T12 follow-up, approved deviation) | claude:sonnet (Orca dispatch ctx_65f0bd1762b2) | `7951f3d921` → `b1cfdc915d` | amend.discount 5, po.approval-hierarchy 8, gate exit 0 | 0 | One `purchaseTrackingPoEta.deleteMany` before each `purchaseOrderChange.deleteMany` in setup.ts and 36 test files (41 lines, only those lines). The ETA FK stays RESTRICT. T13 dispatched |
| task | T15 | claude:sonnet (Orca dispatch ctx_bf52d56c5126) | `66b673fd07` → `b9dfe4f302` | worker run blocked by the Postgres crash recovery (outcome failed) | 0 | Detail QC quantities, ETA block, follow-up count. Orchestrator rerun after recovery: tracking.detail-qc 10 pass, tracking.routes 40 pass (AC20 green); no test removed. Accepted. T25 dispatched |
| docs | AC12 text | orchestrator (ARC) | `db7a018803` | – | – | AC12 said 10 days late against the first ETA; api.md `initial_delay_days` (latest − first) and ui.md give 8 for the same example. README aligned to the locked contract; no code change |
| task | T17 + T25 (be-shipment) | claude:sonnet (Orca dispatch ctx_3a306d942b40) | `6a2c7ac240` → `cb91b102b5` | attachment folder 74, typecheck 0, parity 0, arch 131 (gate cut at tsc by the 30 min limit; tsc alone exit 0) | 2 nit | `e592976dfa`: last active Packing List on a shipment incoming before receipt answers 422. Out of the ownership list: qc-item.fixture.ts (documentFor removed in one call) and tracking.shared.ts (T16); no overlap with be-eta or be-monitor. Evidence Status PASS. CODE r1 launched |
| review-CODE | r1 be-shipment | codex:gpt-6-luna high | `cb91b102b5` | one slice, diff `d293fa81dc..cb91b102b5` (16 files) | APPROVED, 0 findings | `docs/reviews/2026-12-28-purchase-tracking-delivery-code-be-shipment-r1.md`. Track be-shipment settled, next ARC (T23 merge) |
| task | T25 (be-monitor) | claude:sonnet (Orca dispatch ctx_f3544ae3d553) | `b9dfe4f302` → `1ea81a5a6f` | gate, typecheck, parity, detail-qc 10, other 7 track files 154 | 0 (1 accepted observation: cards scan the scoped set, BR4/D1) | Evidence Status PASS. CODE r1 launched (2 slices) |
| review-CODE | r1 be-monitor | codex:gpt-6-luna high | `1ea81a5a6f` | two slices, diff `d293fa81dc..1ea81a5a6f` (10 files); s2 refused once, rerun | REVISE: 1 medium (QC aggregations include lots of cancelled incomings) | `docs/reviews/2026-12-28-purchase-tracking-delivery-code-be-monitor-r1.md`; fix dispatched to ctx_f3544ae3d553 |
| task | T25 (be-eta) | claude:sonnet (Orca dispatch ctx_4b496561f84a) | `21ef101cad` → `442496db53` | typecheck, conventions, parity, check:security PASS (base d293fa81dc); no DB test (shared-Postgres pause) | 1 low rejected (eta_date has no upper bound: locked contract, data quality only; orchestrator agrees) | Full evidence form. T13 accepted earlier: orchestrator rerun po-eta + eta-history 27 pass; supplier-material-currency migration failures were a leftover trigger in flamboyan_pu4trk_eta_test after the Postgres crash, repaired by re-applying the guard migration (18/18 pass) |
| fix | be-monitor CODE r1 F1 | claude:sonnet (Orca dispatch ctx_3e9b30139cfd) | `1ea81a5a6f` → `e4b3b15e18` | detail-qc 12 (2 new, RED first), 7 other track files 154, typecheck, check:security PASS | 0 | qc_facts and loadQcByItem skip cancelled incomings; one statement and one grouped query kept. Orchestrator rerun detail-qc 12 pass; no test removed. Delta r2 launched |
| review-CODE | r2 be-monitor (delta) | codex:gpt-6-luna high | `e4b3b15e18` | delta `1ea81a5a6f..e4b3b15e18` | APPROVED, 0 findings | `docs/reviews/2026-12-28-purchase-tracking-delivery-code-be-monitor-r2.md`. Track be-monitor settled, next ARC (T23 merge) |
| review-CODE | r1 be-eta | codex:gpt-6-luna high | `21ef101cad` | slices 1, 2, 4 (slice 3 no verdict three times: cut inputs, then refusal; replaced by a narrow test-quality slice 4 after a mechanical check of the cleanup-only files) | APPROVED, 0 findings | `docs/reviews/2026-12-28-purchase-tracking-delivery-code-be-eta-r1.md`. Track be-eta settled; all five PU4 tracks settled, next ARC (T23 merge) |
| merge | T23 | orchestrator (ARC) | `623ec957a7` → `1f658e56dd` | api + web typecheck green once after the five merges; migrate status up to date on both feature DBs | 1 conflict (imports only) | be-eta 442496db53, be-monitor e4b3b15e18 (import block of tracking.service.ts: both sides kept, one isPoEtaRevisable import), be-shipment cb91b102b5, fe-list 92116c1389, fe-detail 71e300c130. Note for the branch review: two ETA block builders exist (buildPoEtaBlock in tracking-eta-history.shared.ts for PUT, buildEtaBlock in tracking-monitor.shared.ts for the detail); T24 AC27 checks that can_revise agrees |
| task | T24 | claude:sonnet (Orca dispatch ctx_7f851575764c) | `00f0c8c0be` → `962b6a79c7` | integration test 9 pass (4 production mutations RED then restored), gate, parity | 0 | Cross-track cases AC11→AC12, AC27 (detail can_revise equals the PUT outcome per BR22 state), AC24→AC12, AC18. Orchestrator rerun 9 pass; worktree clean (mutations restored). T25–T28 were done per track (security + CODE APPROVED). Next: T29 records, O7 baseline |
| docs | T29 records | claude:sonnet (Orca dispatch ctx_9b094e0d6b4e) | `fe721e21c6` → `13bedcabba` | postman:validate (orchestrator rerun exit 0), links resolve, diff only T29 paths | 0 | Statuses implemented (tracking-simplify, tracking and shipment-arrival deltas), AB1–AB7 implemented, two Postman items (PUT eta, GET eta-history), PRD PU4 row qa. Old shipment-arrival permission rows 152–154 stay planned (not PU4). T30: next QA |
| review-CODE | r1 whole branch | codex:gpt-6-luna high | `39134b1e6f` | diff `dd81b1b4e2..39134b1e6f` (158 files; 39 production files in 4 slices; s1 and s3 gave no verdict and were replaced by narrow cross-track slices s1b, s3b) | APPROVED (1 low) | `docs/reviews/2026-12-28-purchase-tracking-delivery-code-branch-r1.md` |
| fix | branch review low | claude:sonnet (Orca dispatch ctx_8e1955cdafb4) | `39134b1e6f` → `cbf85fbf62` | tracking-detail 103 pass (2 new, RED first), web gate | 0 | All-shipped ETA message only for a tracking writer. Worker ended without worker_done; stopped after the check. Orchestrator added the missing Findings line to the fe-list evidence; check:security PASS (158 files, 2 scopes) |
| rehearsal | T7 | claude:opus-5-5 (orchestrator, ARC) | `cbf85fbf62` code | fresh read-only `pg_dump -Fc` of production mandalika, flamboyan, performance (2026-12-28 05:20, server `268bfcd03`) → clones restored as the Prisma user; 17 renamed QC folders reconciled by checksum on the clone only (L657); `migrate deploy` twice; `migrate status` | 0 | all three: deploy exit 0, second deploy adds nothing, status up to date. Expected backfill = rows after: mandalika 20 = 20, flamboyan 0 = 0, performance 13 = 13 (all `system:migration`); ETA-changing AMENDED POs 1/0/0; ordered POs with a null ETA 77/0/70; `Missing PL` at release 0/0/0; shipments with a reference 30/0/0, longest 15. CHECK holds `PO_ETA`; `qc_arrival_delivery_note_document_check` holds the shipment branch; the three constraint triggers exist (renamed by `20261221100200`). A first attempt failed only because the clone was restored as the OS user (sequence owner mismatch in `20261230000100`); not a production risk. Numbers: `/tmp/purchase-revision/PU4/prod-counts.md` |
| hand-off | T30 | claude:opus-5-5 (orchestrator, ARC) | `f71fe1f77a` | records `13bedcabba`, T7 rehearsal `5ed5a90e34`, staging merged `f71fe1f77a` | 0 | ARC stops. Next: QA (Mikael, same holder): T31 black box, T32 white box, T33 QA final review, T34 sign-off and branch-finish. Open items: none |
| fix | QA Q1, Q2 (low) | claude:sonnet (Orca dispatch ctx_cd015315d36b) | `aae070a26d` → `8a29cad05c`, `4e346008bb`, merged `289a369ced` | tracking.shipment-packing-list 17 pass (orchestrator rerun 17 pass), RED by a changed message, API typecheck, check:security 0 | 0 | Q1: AC17 route test asserts the SJ number and date at Terima Fisik (pre-existing gap since final-decision BR24). Q2: fe-basis security evidence, 0 findings, PASS |
| verify | O7 baseline (QA Q3) | claude:opus-5-5 (orchestrator, QA) | `289a369ced` | logs `/tmp/purchase-revision/PU4/o7/`: check:bun, api gate, shared gate, test:migration, parity strict, web gate, web build, check:security all exit 0; API suite serial 14514 pass, 32 fail; web test:ui 4 fail (`incoming-receive-focus`, `penyerahan-ready`: both files alone 46 pass, host load 28) | 32 API fail = 13 real + 19 hook timeouts under load | real failures: old tests that save a shipment arrival without a Packing List (BR10) or delete the last one (BR11) → fix dispatch; L673 |
| fix | O7 baseline tests | claude:sonnet (Orca dispatch ctx_9ca2784384db, worktree `pu4-tracking-o7fix`) | `289a369ced` → `d63b7caad7`, `0743bf235c`, `ea03dc9dc2`, `c875f8e378` | test-only: internal-SJ fixture saves a Packing List then removes it for the legacy case; AC32 arrival built as a pre-PU4 legacy shipment; AC24 sends a Packing List; AC11 expects 422 `QC_ARRIVAL_DOCUMENT_REQUIRED` (BR11, `attachment.service.ts:348`); orchestrator rerun of the 4 files 111 pass, 0 fail; no test removed | 0 | accepted |
| merge | O7 fix | orchestrator (QA) | `321433c8de` | `git merge --no-ff feature/purchase-tracking-delivery-o7fix` | 0 | then the 11 timeout files alone (qc/issue ×3, sampling-standard ×4, recipe.report, incoming special-test, supplier-batch, arrival): 287 pass, 0 fail (`rerun2.log`); Q3 closed |
| review-CODE | O7 fix delta | codex:gpt-6-luna high (Orca review worktree) | `321433c8de` | diff `289a369ced..321433c8de` (4 test files); record `docs/reviews/2026-12-28-purchase-tracking-delivery-code-o7fix-r1.md` | APPROVED (0) | - |
| qa | T31 browser run | claude:haiku (subagent, Orca split pane `e9daeffb`) | `4b506c7937` code on clone `flamboyan_rh_mandalika_pu4` | web :3161, API :3160 from this worktree; clone of the 2026-12-28 production dump of mandalika migrated to the head; 141 ORDERED/PARTIALLY_RECEIVED/RECEIVED POs, their QC incoming rows, and their lots mapped to QA items on the clone only (FK triggers off in that transaction); 11 steps, screenshots `.design-board/qa/purchase-tracking-delivery/`; no file upload (real storage) | Q4, Q5 (low) | not defects: category radio order and default category (shared component, unchanged), Catatan required on a RECEIVED PO (BR12), received 0 before the lots were mapped (clone artifact) |
| fix | QA Q4, Q5 (low) | claude:sonnet (Orca dispatch ctx_34658cb0afe0, worktree `pu4-tracking-o7fix`, branch `feature/purchase-tracking-delivery-qafix2`) | `4b506c7937` → `932ab26ac4`, `c2b7bb26fd`, merged `1af41612f5` | Q5 "ETA baru wajib diisi"; Q4 label `No. Referensi / BL`, its hint, `Packing List *` with "(min. 1 file)", RECEIVED_NOTE; additive props on `InputForm` (description) and `ArrivalFileAreaField` (required, titleNote); orchestrator rerun test:ui tracking + qc/incoming 1999 pass, test:logic tracking 480 pass, scan PASS; Q5 test written first but not run RED before the code (rule break; the old test asserted only a truthy issue, the new one the exact message); the drop zone exists, so ui.md was corrected (`e049095a97`) | 0 | accepted; CODE delta launched |
| review-CODE | QA Q4, Q5 delta | codex:gpt-6-luna high (Orca review worktree) | `1af41612f5` | diff `4b506c7937..1af41612f5`; record `docs/reviews/2026-12-28-purchase-tracking-delivery-code-qafix2-r1.md` | APPROVED (0) | - |
| merge | staging | orchestrator (QA) | `ac438cc58c` | `git merge --no-ff origin/staging` (`6624961c43`, #1168); no conflict; no new migration or lesson on staging; final verify started (`/tmp/purchase-revision/PU4/final/`) | 0 | - |
| verify | final | orchestrator (QA), `/tmp/purchase-revision/o7-verify.sh` | `ac438cc58c` | check:bun 0; API gate 0 (131 pass); shared gate 0 (3492 pass); API suite serial 0 (14782 pass, 0 fail, 2031 s); test:migration 0 (1559 pass); parity --strict 0; web gate 0 (7855 pass); test:ui 0 (7434 pass); web build 0; check:security 0 (`PASS (169 changed files, 2 security scope(s))`) | 0 | no lesson |
| qa | report | orchestrator (QA) | report commit | `docs/qa/2026-12-28-purchase-tracking-delivery.md`: head `ac438cc58c`, Result PASS (87 of 87 rows), Q1–Q5 fixed, sign-off; QA final review round next | PASS | - |
| self-review BE | T25 | claude:opus-5-5 (BE holder Mikael, orchestrator) | be-eta `442496db53`, be-monitor `e4b3b15e18`, be-shipment `cb91b102b5` | per track: affected tests and API type check green (track `task` rows above); evidence files `docs/reviews/2026-12-28-purchase-tracking-delivery-be-{eta,monitor,shipment}-security.md`, each `Status: PASS`, 0 high or medium open; be-eta F1 low rejected with evidence; be-shipment 2 nits proposed only | 0 | BE self-review done; CODE r1 per track APPROVED (be-monitor r2) |
| self-review FE | T27 | claude:opus-5-5 (FE holder Mikael, orchestrator) | fe-list `4556603704`, fe-detail `cbf85fbf62`, fe-basis `4e346008bb` | per track: affected tests and web type check green (track rows above); evidence files `docs/reviews/2026-12-28-purchase-tracking-delivery-fe-{list,detail,basis}-security.md`, each `Status: PASS`, 0 high or medium open; fe-list FS01 low fixed in `41b43dfb94` | 0 | FE self-review done; CODE r1 per track APPROVED |
| self-review QA | T33 | claude:opus-5-5 (QA holder Mikael, orchestrator) | `38e262c66f` | QA report `docs/qa/2026-12-28-purchase-tracking-delivery.md`: 66 README ids (35 AC, 7 AB, 24 BR) checked by script, each named in the report; 53 BB rows and 34 WB rows, all PASS; Q1–Q5 (low) fixed with a status; no secret in the evidence | 0 | next: QA final review round |
| review-QA | QA final r1 | codex:gpt-6-luna high (Orca review worktree, 3 slices) | `52fda104d7` | record `docs/reviews/2026-12-28-purchase-tracking-delivery-qa-final-r1.md` | REVISE (1 medium, 1 low) | s1-F1 accepted (Q7), s2-F1 accepted (Q6); no lesson: QA evidence gaps, fixed in the report and a test |
| fix | QA Q7 (medium) | claude:sonnet (Orca dispatch ctx_f8f94db0ae29, worktree `pu4-tracking-o7fix`, branch `feature/purchase-tracking-delivery-qafix3`) | `52fda104d7` → `9c1f14d608`, merged `70bd6bb374` | new AC6 REPLACE case in `tracking.open-list.test.ts` (RED with 499, GREEN 500); open-list 29 pass, `po.reject-followup` 40 pass, tsc 0; orchestrator rerun open-list 29 pass 0 fail; no test removed; production code unchanged, so the final verify of `ac438cc58c` stands for every other scope | 0 | - |
| review-CODE | QA Q7 delta | codex:gpt-6-luna high (Orca review worktree) | `9c1f14d608` | diff `52fda104d7..9c1f14d608`; record `docs/reviews/2026-12-28-purchase-tracking-delivery-code-qafix3-r1.md` | APPROVED (0) | - |
| qa | report r2 | orchestrator (QA) | report commit | BB6 cites the REPLACE case; BB25 cites the API read of the revised clone PO `POI20261105001` (expected_delivery_date 2026-11-05, PO ETA 2026-12-31) and says the print dialog was not opened; Q6, Q7 added; 71 `tracking.open-list.test.ts` citations shifted by script and checked line by line | PASS | QA final review r2 next |
| review-QA | QA final r2 (delta) | codex:gpt-6-luna high (Orca review worktree) | `511f73c47a` | record `docs/reviews/2026-12-28-purchase-tracking-delivery-qa-final-r2.md` | APPROVED (0) | - |
| self-review QA | T33 (update) | claude:opus-5-5 (QA holder Mikael, orchestrator) | `511f73c47a` | QA final review APPROVED in round 2; every finding (Q1–Q7) has a status | 0 | T33 done; next T34 branch-finish |
| merge | staging after PR #1171 + lesson renumber | claude:opus-5-5 (orchestrator) | `c1dc3aac68` → `844a646d0f` | `git merge --no-ff origin/staging` (`003b9b506e`: CI workflow shards and docs only); staging took L669 first, so this branch renames L669 → L673 (`L673-required-document-breaks-old-fixtures.md`; README row; citations in the plan ledger and the QA report Q3); PU1 takes L674; `lessons.ts check` ok; `check:workflow` 0 error | 0 | L118, L280 |
| review-CODE | staging merge and lesson renumber | codex:gpt-6-luna high (Orca review worktree) | `8bdd1097dd` | record `docs/reviews/2026-12-28-purchase-tracking-delivery-code-renumber-r1.md` | APPROVED (0) | - |
