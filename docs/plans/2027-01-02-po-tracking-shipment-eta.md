# Plan: PO Tracking lists — ETA per shipment, PO ETA as days

Branch: `feature/po-tracking-shipment-eta` · Tier: Standard · Module docs: [shipment-eta-list](../modules/purchase/shipment-eta-list/README.md)
([ui](../modules/purchase/shipment-eta-list/ui.md), [api](../modules/purchase/shipment-eta-list/api.md))

## Change brief

- **What.** The PO Tracking list and `Riwayat` replace their single ETA column with `ETA 1`, `ETA 2`, `ETA 3`: the ETA and
  arrival of each shipment in entry order, the PO ETA of the quantity not shipped in the first empty column, and
  `+n lainnya` to the PO Delivery detail after 3 shipments (BR1–BR4). PO Delivery rows show `Kirim n dari N` (BR5).
  `Ubah ETA` takes `Lead time (hari)` from the PO date; the server computes the date (BR7–BR9).
- **Why.** Purchasing follows split shipments as the workbook does (`ETA SHIP 1/2/3`); the lists show one date today, and
  `Riwayat` always shows `-`. The user wants every ETA input as days (user 2027-01-02).
- **Codebase findings.** [README → Codebase findings](../modules/purchase/shipment-eta-list/README.md#codebase-findings).
  Schema fits: no migration. Inspected `PurchaseTrackingShipment` (`created_at`, index `(po_id, created_at DESC, id DESC)`)
  and `PurchaseTrackingPoEta`.
- **Non-goals.** Shipment ETA input (already ship date + days), PO amend `Expected Shipping Date`, cards, indicators, sort,
  ETA history content, export, workbook link.

## Per position

Hand-off order: SA → ARC → BE / FE → ARC (records) → QA (`docs/team.md` → Hand-offs).

| Position | Holder | Tasks | Done when | Hand-off to |
|---|---|---|---|---|
| SA | mikaeladityan.99 | T1–T3 | Ready stop, `ui.md` requirements, SA hand-off note | ARC (mikaeladityan.99) |
| ARC | mikaeladityan.99 | T4–T7, T19–T21 | Start bundle approved, contract lock SHA; records: old request schema removed, docs `implemented`, PRD `qa`, Postman | BE, FE (mikaeladityan.99); after T21: QA |
| BE | mikaeladityan.99 | T8–T12 | `be` tasks in the ledger, affected API tests and API typecheck green, security evidence, track merged | ARC (records) |
| FE | mikaeladityan.99 | T13–T18 | `fe` tasks in the ledger, feature test folder and web typecheck green, security evidence, track merged | ARC (records) |
| QA | mikaeladityan.99 | T22–T25 | CODE branch review `APPROVED`, QA report PASS, no open high or medium finding, sign-off | User (end stop) |

The full gates (`backend-verify`, `frontend-verify`) run once on the final commit in `branch-finish` §2.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|---|
| T1 | docs | SA | discovery | `docs/modules/purchase/shipment-eta-list/README.md`, `docs/modules/purchase/shipment-eta-list/ui.md`, `docs/prd/README.md` | `feature-discovery`, `feature-design`, `module-documentation` | – | Ready stop recorded (7197e3f86); design commit 9284d3303 | – |
| T2 | docs | SA | self-review | – | `feature-design` | – | Ledger row `self-review SA`, copied from the SA hand-off note | T1 |
| T3 | docs | SA | hand-off | – | none (hand-off) | – | SA hand-off note in the README, next ARC. SA stops | T2 |
| T4 | docs | ARC | self-review | – | `feature-plan` | – | Ledger row `self-review ARC`: plan checklist and `references/plan-checks.md` | T3 |
| T5 | docs | ARC | docs | `docs/plans/2027-01-02-po-tracking-shipment-eta.md`, `docs/prd/README.md`, `docs/modules/purchase/shipment-eta-list/` | `feature-plan` | – | Approval commit `docs(plan): PO tracking shipment ETA approved`: PRD row `planned`, `Next: ARC`, plan links in the module docs | T4 |
| T6 | contract | ARC | shared contract | `packages/shared/src/purchase/tracking/tracking.schema.ts`, `packages/shared/src/purchase/tracking/tracking.schema.test.ts` | `backend-endpoint`, `backend-testing` | H06, G01, G03, G12 | see N1. `bun test packages/shared/src/purchase/tracking` (new cases fail first); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` (0 errors: the lock is additive) | T5 |
| T7 | contract | ARC | hand-off | – | none (hand-off) | – | Contract SHA in the ledger = Fork SHA; PRD row `contract-locked`, `Next: BE, FE`; next BE and FE (mikaeladityan.99). ARC stops until T18 | T6 |
| T8 | be | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking-shipment-order.shared.ts` (new), `apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts`, `apps/api/src/modules/application/purchase/tracking/tracking.service.ts`, `apps/api/src/test/purchase/tracking/tracking.shipment-etas.test.ts` (new), `apps/api/src/test/purchase/tracking/tracking-monitor.shared.test.ts` | `backend-endpoint`, `backend-database`, `backend-testing` | D04, D09, S01, S05, H06, T01, T05 | see N2. `bun run --cwd apps/api test src/test/purchase/tracking/tracking.shipment-etas.test.ts src/test/purchase/tracking/tracking-monitor.shared.test.ts src/test/purchase/tracking/tracking.open-list.test.ts` (AC1–AC5, AC7, AC11, AC12 fail first); `bun run --cwd apps/api typecheck` | T7 |
| T9 | be | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts`, `apps/api/src/test/purchase/tracking/tracking.deliveries.test.ts` | `backend-endpoint`, `backend-testing` | D09, S05, H06, T01 | see N2. `bun run --cwd apps/api test src/test/purchase/tracking/tracking.deliveries.test.ts` (AC10 on both tabs and with a search fails first); `bun run --cwd apps/api typecheck` | T8 |
| T10 | be | BE | endpoint | `apps/api/src/modules/application/purchase/tracking/tracking.route.ts`, `apps/api/src/modules/application/purchase/tracking/tracking.service.ts`, `apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts`, `apps/api/src/modules/application/purchase/tracking/tracking-eta-history.shared.ts`, `apps/api/src/test/purchase/tracking/` (every test that sends `PUT /:poSlug/eta`) | `backend-endpoint`, `backend-testing` | E02, E03, H06, S11, D12, D14, T01, T04 | see N3. `bun run --cwd apps/api test src/test/purchase/tracking` (AC13–AC18 fail first, plus the legacy key case of N3); `bun run --cwd apps/api typecheck` | T9 |
| T11 | be | BE | self-review | – | `backend-security-review` | – | Affected tests and API typecheck green; evidence `docs/reviews/2027-01-02-po-tracking-shipment-eta-be-security.md`; ledger row `self-review BE` | T10 |
| T12 | be | BE | hand-off | – | none (hand-off) | – | Merge `feature/po-tracking-shipment-eta-be` into the branch; next ARC (records). BE stops | T11 |
| T13 | fe | FE | api-client | `apps/web/src/features/purchase/tracking/tracking-shipment-eta.ts` (new), `apps/web/src/test/purchase/tracking/tracking-shipment-eta.test.ts` (new) | `frontend-api-client`, `frontend-testing` | FA01, FA10, FT02 | see N4. `bun run --cwd apps/web test:logic src/test/purchase/tracking` (slot cases for AC1, AC3–AC6, AC8, AC9 fail first); `bun run --cwd apps/web typecheck` | T7 |
| T14 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-shipment-eta-cell.tsx` (new), `apps/web/src/features/purchase/tracking/components/tracking-open-list.tsx`, `apps/web/src/features/purchase/tracking/components/tracking-history-list.tsx`, `apps/web/src/test/purchase/tracking/tracking-open-list.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-history-list.test.tsx`, `apps/web/src/test/purchase/tracking/fixtures.ts` | `frontend-design`, `frontend-ui`, `frontend-testing` | FU01, FU05, FU08, FT05, DS-G02, DS-G03, DS-N01 | see N4. `bun run --cwd apps/web test:ui src/test/purchase/tracking` (headers `ETA 1`–`ETA 3`, AC1–AC9 fail first: AC2 asserts `ETA 1` 05/01/2027 and `ETA 2` 21/12/2026 from a row whose shipment 2 has the earlier ETA; AC5 asserts that no cell shows `Belum dikirim` when `unshipped_eta` is null); `bun run --cwd apps/web typecheck`; visual: both tabs on desktop and at 390 px | T13 |
| T15 | fe | FE | ui | `apps/web/src/features/purchase/tracking/components/tracking-delivery-list.tsx`, `apps/web/src/test/purchase/tracking/tracking-delivery-list.test.tsx` | `frontend-ui`, `frontend-testing` | FU01, FU08 | AC10 case fails first; `bun run --cwd apps/web test:ui src/test/purchase/tracking`; `bun run --cwd apps/web typecheck`; visual: PO Delivery desktop and 390 px | T13 |
| T16 | fe | FE | form | `apps/web/src/features/purchase/tracking/tracking-eta-form.schema.ts`, `apps/web/src/features/purchase/tracking/components/tracking-eta-sheet.tsx`, `apps/web/src/features/purchase/tracking/tracking.service.ts`, `apps/web/src/features/purchase/tracking/use.tracking.ts`, `apps/web/src/test/purchase/tracking/tracking-eta-form.test.ts`, `apps/web/src/test/purchase/tracking/tracking-eta-sheet.test.tsx`, `apps/web/src/test/purchase/tracking/tracking-detail.test.tsx`, `apps/web/src/test/purchase/tracking/use.tracking.test.tsx`, `apps/web/src/test/purchase/tracking/tracking.service.test.ts` | `frontend-forms`, `frontend-api-client`, `frontend-testing` | FF01, FF02, FF03, FF05, FA01, FA10, FU08 | see N5. `bun run --cwd apps/web test:logic src/test/purchase/tracking`; `bun run --cwd apps/web test:ui src/test/purchase/tracking` (AC13–AC17 UI cases fail first); `bun run --cwd apps/web typecheck`; visual: `Ubah ETA` panel | T13 |
| T17 | fe | FE | self-review | – | `frontend-security-review` | – | Feature test folder and web typecheck green; evidence `docs/reviews/2027-01-02-po-tracking-shipment-eta-fe-security.md`; ledger row `self-review FE`; each `ui.md` `Elements` row and permission line checked against the components (L230) | T14, T15, T16 |
| T18 | fe | FE | hand-off | – | none (hand-off) | – | Merge `feature/po-tracking-shipment-eta-fe` into the branch; next ARC. FE stops | T17 |
| T19 | contract | ARC | shared contract | `packages/shared/src/purchase/tracking/tracking.schema.ts`, `packages/shared/src/purchase/tracking/tracking.schema.test.ts` | `backend-endpoint` | G01, H06 | see N1 (removal). `rg -n "RequestPurchaseTrackingPoEtaSchema\b" apps packages` prints nothing, and `rg -n "RequestPurchaseTrackingPoEtaDaysSchema" apps packages` finds the route (positive control); `bun run --cwd packages/shared gate`; `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web` | T12, T18 |
| T20 | docs | ARC | docs | `docs/modules/purchase/shipment-eta-list/`, `docs/modules/purchase/tracking-simplify/README.md`, `docs/modules/purchase/tracking-simplify/ui.md`, `docs/modules/purchase/shipment-arrival/ui.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json` | `module-documentation` | – | Items `implemented` with the plan link; tracking-simplify change notes `implemented`; PRD row `qa`, `Next: QA`; Postman `PUT /:poSlug/eta` body uses `lead_time_days`; `bun run --cwd apps/api postman:validate` | T19 |
| T21 | docs | ARC | hand-off | – | none (hand-off) | – | Records commit; next QA (mikaeladityan.99). ARC stops | T20 |
| T22 | qa | QA | black box | `docs/qa/2027-01-02-po-tracking-shipment-eta.md` → Black box | `frontend-testing` | – | One BB case per AC1–AC18 on a clone of the development database with sample POs (1, 2, 3, and 8 shipments; not shipped; history; no PO ETA), desktop and 390 px; before and after screenshots outside the repo for the PR | T21 |
| T23 | qa | QA | white box | `docs/qa/2027-01-02-po-tracking-shipment-eta.md` → White box, Security review | `backend-security-review`, `frontend-security-review`, `backend-code-review`, `frontend-code-review` | – | One WB row per BR1–BR9 with `path:line` and its test; both security evidence files PASS; CODE branch review `APPROVED` | T21 |
| T24 | qa | QA | self-review | – | none (QA checklist: docs/qa/README.md) | – | Ledger row `self-review QA`; QA final review round `APPROVED` | T22, T23 |
| T25 | qa | QA | hand-off | `docs/qa/2027-01-02-po-tracking-shipment-eta.md` → Sign-off | none (hand-off) | – | QA sign-off, then `branch-finish`, PR to staging, CI, merge per `POLICY.md` → Manual merge rule | T24 |

Notes:
- N1 (T6, T19): the lock is additive for `apps/api` (L212, L446). T6 adds, all optional: on
  `ResponsePurchaseTrackingRowSchema` `shipment_etas` (max 3 of `{ no, eta_date, arrived_on }`), `shipment_count`,
  `unshipped_eta` (`{ eta_date } | null`); on `ResponsePurchaseTrackingDeliverySchema` `shipment_no`, `shipment_count`; on
  `ResponsePurchaseTrackingEtaSchema` `po_eta_lead_days` (int ≥ 0, nullable). It adds the transitional request
  `RequestPurchaseTrackingPoEtaDaysSchema` (strict: `idempotency_key`, `expected_version`, `lead_time_days` int 0–365 with the
  api.md messages, optional `reason`) and its DTO, and keeps `RequestPurchaseTrackingPoEtaSchema` (date) unchanged. T10 and
  T16 switch to the days schema. T19 removes the date schema, its DTO, and its tests.
- N2 (T8, T9): `tracking.service.ts:386-395` builds the list rows; `:614-625` builds the detail row with the same
  `toMonitorRow` (the detail ignores the new fields; T8 fills them there too for one shape). New
  `loadShipmentOrder(db, poIds, firstN?)` runs one tagged-template statement with `ROW_NUMBER() OVER (PARTITION BY po_id
  ORDER BY created_at, id)` and `COUNT(*) OVER (PARTITION BY po_id)` over `po_id = ANY(poIds)` (api.md → Reads). The monitor
  statement (`tracking-monitor.shared.ts:161-197`) adds `has_unshipped = is_open AND unshipped_qty > 0` and `po_eta_date` to
  the page row; `toMonitorRow` (`:464`) maps `unshipped_eta`. T9: `listDeliveries` (`tracking.service.ts:527-594`) calls the
  helper for the distinct PO ids of the page, without `firstN`, and maps `shipment_no` and `shipment_count` by shipment id.
  Both reads stay in the existing `readSnapshot`.
- N3 (T10): the route (`tracking.route.ts:128`) validates with `RequestPurchaseTrackingPoEtaDaysSchema`.
  `runRevisePoEta` (`tracking.service.ts:1903-1923`) computes `next = po.po_date + lead_time_days` days, hashes
  `lead_time_days` instead of `eta_date`, keeps the same-ETA and reason checks with the path `lead_time_days`, and drops the
  "before the PO date" check. Both ETA block builders add `po_eta_lead_days`: `buildEtaBlock`
  (`tracking-monitor.shared.ts:431`, caller `tracking.service.ts:631`) and `buildPoEtaBlock`
  (`tracking-eta-history.shared.ts:131`, the revise result). Each needs the PO date; pass it in from the caller. Add the legacy key case: a stored `PO_ETA_SET` row whose hash
  covers `eta_date`, then the same key with `lead_time_days` → 409 `IDEMPOTENCY_CONFLICT` and no ETA change (api.md →
  Changed request). Grep the
  tests that send the route (`rg -n -e "/eta" apps/api/src/test/purchase/tracking`) and move each body to `lead_time_days`.
- N4 (T13, T14): one pure helper `shipmentEtaSlots(row)` returns three slots (`SHIPMENT` with ETA and arrival, `UNSHIPPED`
  with the PO ETA, or `EMPTY`) plus the `ETA 3` extras (`Belum dikirim <date>`, `+n lainnya`), by the cell rules of
  `ui.md`. It only places backend values; no date math (FA10). `tracking-shipment-eta-cell.tsx` renders one slot; the open
  and history lists replace `latest_eta` and `eta` with `eta_1`–`eta_3`; each card shows the same values. A row without
  the new fields (old response) shows `-`.
- N5 (T16): the form field is `lead_time_days` (FF03: the wire name), a number input that converts to an integer before
  the request. Defaults from `eta.po_eta_lead_days`. The preview date `ETA PO baru` is the PO date plus the days, shown
  only; the server value replaces it after the save. Update `ETA_UNCHANGED_MESSAGE` to check days against
  `po_eta_lead_days`. Also update the `ETA Terbaru` comment at `use.tracking.ts:384` (L572). Keep the idempotency key lifecycle of the sheet (`useCommandAttemptSlot`).

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | ARC (this session as orchestrator, executor claude:sonnet-5-6) | `../ERP-FLAMBOYAN-po-shipment-eta`, `feature/po-tracking-shipment-eta` | `packages/shared/src/purchase/tracking/` | `apps/` |
| be | claude:sonnet-5-6 (BE holder mikaeladityan.99) | `../ERP-FLAMBOYAN-po-shipment-eta-be`, `feature/po-tracking-shipment-eta-be` | `apps/api/src/modules/application/purchase/tracking/`, `apps/api/src/test/purchase/tracking/`, `docs/reviews/2027-01-02-po-tracking-shipment-eta-be-security.md` | `packages/`, `apps/web/`, `docs/modules/`, the plan |
| fe | claude:sonnet-5-6 (FE holder mikaeladityan.99) | `../ERP-FLAMBOYAN-po-shipment-eta-fe`, `feature/po-tracking-shipment-eta-fe` | `apps/web/src/features/purchase/tracking/`, `apps/web/src/test/purchase/tracking/`, `docs/reviews/2027-01-02-po-tracking-shipment-eta-fe-security.md` | `packages/`, `apps/api/`, `docs/modules/`, the plan |
| docs | plan owner (ARC, this session) | `feature/po-tracking-shipment-eta` | `docs/modules/purchase/shipment-eta-list/`, `docs/modules/purchase/tracking-simplify/README.md`, `docs/modules/purchase/tracking-simplify/ui.md`, `docs/modules/purchase/shipment-arrival/ui.md`, `docs/prd/README.md`, `apps/api/docs/postman/erp-flamboyan.postman_collection.json`, the plan | `apps/*/src/` |
| qa | QA holder (this session) | `feature/po-tracking-shipment-eta`, after the records commit | `docs/qa/2027-01-02-po-tracking-shipment-eta.md`, its review records in `docs/reviews/`, the plan's ledger | `apps/`, `packages/`, `docs/modules/` |

## Execution Context

- Execution mode: 1 (Full execution) — start bundle approved by the user 2027-01-02 (docs, plan, mode 1, executors Sonnet)
- Transport: orca
- Orchestrator: claude:opus-5-5 (this session)
- Doc author: claude:opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna high (Orca), one combined DESIGN+PLAN review
- Main executor: claude:sonnet-5-6 (Orca) for the contract tasks T6 and T19
- Parallel executors: `be = claude:sonnet-5-6 (Orca); fe = claude:sonnet-5-6 (Orca)`
- Per-position fields: `SA executor = claude:opus-5-5; Contract executor = claude:sonnet-5-6 (Orca); be run shape = one Orca worker per launch, worktree per track; fe run shape = one Orca worker, worktree per track; Code reviewer (branch) = codex:gpt-6-luna high (Orca); QA final reviewer = codex:gpt-6-luna high (Orca)`
- Code reviewer: codex:gpt-6-luna high (Orca)
- Review cap: 5
- Finish: push + PR to staging + CI + merge per `POLICY.md` → Manual merge rule (roster "Sama seperti job PO", user 2027-01-02)
- GitHub tracking: no
- Team mode: team
- Positions: `SA=mikaeladityan.99; ARC=mikaeladityan.99; BE=mikaeladityan.99; FE=mikaeladityan.99; QA=mikaeladityan.99`
- QA report: `docs/qa/2027-01-02-po-tracking-shipment-eta.md` (README QA scope: black box AC1–AC18; white box BR1–BR9)
- Contract SHA: 34dd3e04c
- Fork SHA: 34dd3e04c (= Contract SHA)
- Base commit: 4852d367f (origin/staging)
- Environment per track: be — dev DB `flamboyan_pse_be` (REDIS_DB 12), test DB `flamboyan_pse_be_test` (REDIS_DB 10), scoped API test runs only; fe — no database, web suites only

## Ledger

| Step | Who | Commit / result | Notes |
|---|---|---|---|
| self-review SA | SA (claude:opus-5-5) | 7197e3f86, 9284d3303 | Part A PASS (README Ready → SA hand-off note); 1 ASSUMPTION (A1) |
| self-review ARC | ARC (claude:opus-5-5) | 4db2f580b | Part B and the plan checklist PASS; plan-checks greps: `ETA Terbaru` prose (tracking-simplify ui.md, shipment-arrival ui.md → T20; `use.tracking.ts:384` → T16), no `/eta` caller outside the tracking tests, `latest_eta_date` readers stay (BR6) |
| PLAN review r1 | codex:gpt-6-luna high (Orca ctx_625989f3ef40) | REVISE at 4db2f580b | F1 medium (UI cases AC2, AC5) accepted → T14 Verification; F2 medium (legacy stored replay) accepted in part: a legacy key returns 409 before the parse (`tracking.service.ts:765`), so api.md states that and T10 tests it instead of a parse case. [docs/reviews/2027-01-02-po-tracking-shipment-eta-plan-r1.md](../reviews/2027-01-02-po-tracking-shipment-eta-plan-r1.md). no lesson: plan coverage slips found by review |
| PLAN review r2 | codex:gpt-6-luna high (Orca ctx_5a4ab6ce6c25) | APPROVED at 0ee0967fe | delta only; no finding. [record](../reviews/2027-01-02-po-tracking-shipment-eta-plan-r2.md) |
| start bundle | user | approved 2027-01-02 | design + plan, mode 1, executors claude:sonnet-5-6 (Orca) for contract, be, fe |
| T6 contract | claude:sonnet-5-6 (Orca ctx_15e39190ccc8) | 34779a080 → 34dd3e04c | RED 154/6 then 160/0; shared gate 3671/0; api+web typecheck 0 errors with NODE_OPTIONS 8192 (first run OOM exit 137, L067 known; no lesson). Orchestrator rerun: shared tracking 160/0 |
| T7 hand-off ARC | ARC (claude:opus-5-5) | this commit | Contract SHA 34dd3e04c = Fork SHA; PRD `contract-locked`, Next: BE, FE |
| T8 be | claude:sonnet-5-6 (Orca ctx_ddda195bf2b6) | 34dd3e04c → eb431f6bf | RED 14 fail then GREEN; tracking folder 628/0; API typecheck 0 |
| T9 be | claude:sonnet-5-6 (Orca ctx_ddda195bf2b6) | eb431f6bf → b4a30f134 | RED 5 fail then GREEN; checkpoint before T10 (L215). Orchestrator rerun: shipment-etas + deliveries 33/0 |
| T13 fe | claude:sonnet-5-6 (Orca ctx_155ba39beabe) | 34dd3e04c → 78c76f979 | RED module missing; GREEN logic 491; typecheck 0 |
| T14 fe | claude:sonnet-5-6 (Orca ctx_155ba39beabe) | 78c76f979 → d40903157 | RED 23; GREEN ui 668; visual pending (T22) |
| T15 fe | claude:sonnet-5-6 (Orca ctx_155ba39beabe) | d40903157 → 72636a4b6 | RED 3; GREEN ui 672; visual pending (T22) |
| T16 fe | claude:sonnet-5-6 (Orca ctx_155ba39beabe) | 72636a4b6 → 7b7732892 | RED logic 13, ui 22; GREEN logic 499, ui 677; also changed tracking-detail.tsx and tracking-eta-section.tsx (the sheet needs the PO date), tracking-list.test.tsx (old single ETA); same track folder, accepted |
| self-review FE | FE (claude:sonnet-5-6; orchestrator check) | 7ea3d9a40, fc5d88453 | frontend-security-review PASS, no finding; check:security PASS (32 files); web gate 0 (8371 passed); L230 Elements check in the evidence file. Orchestrator rerun: test:ui tracking 677/0 |
| T10 be | claude:sonnet-5-6 (Orca ctx_7d196a870a49) | b4a30f134 → 246a65a1e | RED 30 fail; GREEN tracking 636/0; typecheck 0; conventions 0 errors; arch 130 pass |
| T10 fix | claude:sonnet-5-6 (Orca ctx_63272955ed02) | 246a65a1e → 142e7d44c, c2431c1fa | The worker had added a 400 guard for `eta_date` to meet AC18. AC18 was wrong: the module answers 422 for a body (L292, repeat, no new lesson). Orchestrator corrected AC18 and api.md (9b4cedbd5); worker removed the guard, AC18 test 422. po_eta_lead_days null before the PO date accepted and documented. Tracking 636/0; typecheck 0 |
| self-review BE | BE (claude:sonnet-5-6; orchestrator check) | ce47d2716, c2431c1fa | backend-security-review PASS, no finding (evidence docs/reviews/2027-01-02-po-tracking-shipment-eta-be-security.md). Orchestrator rerun: po-eta + shipment-etas + deliveries 58/0; read the 25 po-eta cases (AC13–AC18, BR9, legacy key 409, parallel key) |
| T19 contract | claude:sonnet-5-6 (Orca ctx_8b2153607a80) | 8e76550eb → 1e28a3bac | Date request schema and DTO removed; reason bounds, AB3, version 1.5 cases moved to the days block. shared gate 3669/0; typecheck api+web 0 errors. Orchestrator rerun: rg old name exit 1 (no hit); shared tracking 158/0 |
| T20 docs | claude:opus-5-5 (orchestrator, ARC) | 9b4cedbd5, 17e594d15 | AC18 corrected to 422 (see T10 fix); module docs implemented; tracking-simplify README/ui.md and shipment-arrival ui.md follow ETA 1–3 and lead time; PRD row qa, Next: QA; Postman PUT /:poSlug/eta body lead_time_days, list and deliveries descriptions; postman:validate exit 0 |
| T21 hand-off | ARC → QA (mikaeladityan.99) | 17e594d15 | Records done; next O7 baseline and CODE branch review, then QA T22–T25 |
| O7 baseline backend | claude:opus-5-5 (orchestrator) | f09a5fae0 | backend-verify: bun, prisma, migrate, conventions, arch, typecheck, shared all green; API suite 15633 pass, 1 fail: forecast `recommendation-cross-track.approve-races` M74-4 (P2028 transaction timeout 5000 ms under full-suite load; file not touched by this branch). Isolated rerun 8/0 twice. Pre-existing flake, reported as a risk; no lesson (same class as #1258) |
| O7 baseline frontend | claude:opus-5-5 (orchestrator) | f09a5fae0 | web gate 0 (8371 passed, 6 skipped); test:ui 8189/0; verify-greps no hit; check:parity --strict 0 error 0 warn; check:security PASS (49 changed files, 2 security scope(s)) |
| CODE r1 | codex:gpt-6-luna high (Orca, 2 slices) | f09a5fae0 | BE slice REVISE (F1 medium, rejected: focus text wrong, api.md:17 and ui.md:41 bind `{ eta_date: null }`); FE slice APPROVED; docs/reviews/2027-01-02-po-tracking-shipment-eta-code-branch-r1.md; no lesson (orchestrator wording slip) |
| CODE r2 | codex:gpt-6-luna high (Orca) | f09a5fae0 | APPROVED (F1 rejection confirmed); docs/reviews/2027-01-02-po-tracking-shipment-eta-code-branch-r2.md |
| O7 evidence | claude:sonnet-5-6 (Orca ctx_cc5ea891df70, ctx_00a8cef8223a) | 7a9ec9c27, 2048bfb28 | Re-review lines record the integration scan; BE Scope covers 142e7d44c. Merged 7099bc9ca, 2134f4731; rerun check:security PASS (49 changed files, 2 security scope(s)) |
| T22 black box | QA (mikaeladityan.99; Haiku browser pass + orchestrator) | 552c37406 | 23 BB cases PASS on clone flamboyan_pse_qa (API :3393, web :3394 after, :3395 before), desktop and 390 px; before and after pairs in ~/Desktop/po-tracking-shipment-eta-pr/ (outside repo); Batal close rerun by orchestrator |
| T23 white box | QA (mikaeladityan.99) | 552c37406 | 11 WB rows BR1–BR9 PASS with path:line and tests; both evidence files PASS; CODE r2 APPROVED. Q1 low (forecast flake, outside change) open for the user decision |
| QA final r1 | codex:gpt-6-luna high (Orca ctx_01dc55dbc523) | 326fbeea8 | REVISE: F1 medium (WB titles truncated), F2 medium (API evidence only "curl run"); both accepted and fixed in the report; docs/reviews/2027-01-02-po-tracking-shipment-eta-qa-final-r1.md; no new lesson (report wording slip, docs/qa/README.md already states the rule) |
| QA final r2 | codex:gpt-6-luna high (Orca ctx_f5744e80dd8d) | a7b300163 | APPROVED (F1, F2 closed); docs/reviews/2027-01-02-po-tracking-shipment-eta-qa-final-r2.md |
| self-review QA | QA (mikaeladityan.99) | a7b300163 | docs/qa/README.md checklist: 23 BB rows cover AC1–AC18, 11 WB rows cover BR1–BR9 with full test titles; evidence saved; no secret in evidence; QA final r2 APPROVED |
| final verify | claude:opus-5-5 (orchestrator) | a7b300163 | O7 baseline reused (later commits docs only). Full API suite rerun: 15633 pass, 1 fail forecast `sales-analytics.report` row cap (63 s); alone 23/0 twice. Both forecast flakes outside this change (QA Q1); CI ci-ok decides. branch-finish §1 checks ok (protected branch, commit-msg, plan-gate, golden, positions, lessons; Fold due: 151 active lessons) |
| T25 hand-off | QA (mikaeladityan.99) | a7b300163 | QA sign-off; next branch-finish: push, PR to staging, ci-ok, merge (user: "lanjut sampai PR dan merge staging") |
