# QA: Purchase receipt flow

Date: 2026-11-22 · Branch: `feature/purchase-order-tracking` · Plan: [2026-11-21-purchase-receipt-flow](../plans/2026-11-21-purchase-receipt-flow.md)
Modules: [purchase/receipt-flow](../modules/purchase/receipt-flow/README.md)
Head commit: `4c1076832` · Team mode: solo · QA holder: Mikael Aditya N (agent: Claude Code opus)
Result: PENDING (user black box sign-off; solo only; every BB and WB row PASS, the live walkthrough findings fixed and retested) · Sign-off: pending

## Environment

- Live walkthrough (2026-11-22): Orca browser on web `:3001` with `VITE_API_URL=http://localhost:3000` (L053) and the API `:3000` on `flamboyan_prf_rehearsal`; sessions developer (QC actions, Tandai Tiba) and staff-purchasing (REJECT follow-up, PO wizard). Screenshots: `.design-board/qa/receipt-flow/shots/01-…31-*.png` (local, gitignored).
- API and web: the automated HTTP route tests (`app.request` on the real Hono app, real Postgres and Redis) and the web component tests. The browser walkthrough in the Orca browser did not run: ports 3000 and 3001 were held by the dev servers of another session (worktree `391`, flow §6.4: one worktree at a time can browse through the Vite proxy), and this session does not stop another session's processes.
- Databases: `flamboyan_prf_contract_test` (O7 baseline, REDIS_DB 15), `flamboyan_prf_be_test` (be track, REDIS_DB 9). Migration rehearsal: `flamboyan_prf_rehearsal`, a copy of the 2026-11-21 E2E database (never production).
- Accounts per role: test tokens per role from the route test fixtures (order-key holder, QC decider, reader without keys, act-as session); no password in this report.
- Tools: `bun test`, Vitest, `prisma migrate deploy`, `psql` counts.

## Black box

Each row names the HTTP-level or component test that runs the case from outside the service code. The live column adds the Orca browser result of 2026-11-22 (screenshot names under `.design-board/qa/receipt-flow/shots/`): BB1 live PASS (02), BB2 (05), BB3 (04), BB4 PO detail Open 1.000 after receipt, BB5 Diterima 580 / Open 420, BB6 (31: 500 refused, room 450), BB7 follow-up waiting, BB8 Diterima 550 / Open 450 (17), BB11 wizard without Gudang Tujuan (18), BB12 QC picked Produksi and saved the draft (24; approval and receive not run live: one QC account, SoD), BB13 RM-only options for a non-tester lot (22), BB15 appended line Rp169 (19), BB19 after the fixes (28, 30), BB20 action hidden for the decider (14) and shown to staff. The user signs the black box at the end stop (solo).

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Record a shipment of 600 with a ship date; open Tracking and PO detail | Dikirim 600; no "Catat Kedatangan" on PO detail | Dikirim from the shipment; the PO detail entry and its dialog are removed | PASS | `tracking.quantities.test.ts` → "after AC5 each read shows Dikirim 600 …"; `po-detail.test.tsx` (lines 534–538) → "offers no arrival entry on the PO detail …"; commit `643a55290` (dead path removed) |
| BB2 | AC2 | main | Tandai Tiba with QC warehouse | one QC incoming, SJ qty 600, COUNT, no destination | 201, one incoming | PASS | `tracking.arrival.test.ts` → "creates the incoming with SJ qty = shipment quantity, no destination, COUNT rule, and sets arrived_on"; "route answers 201 …" |
| BB3 | AC3 | negative | Tandai Tiba without a QC warehouse; with a non-QC warehouse | 422, no incoming | 422, nothing created | PASS | `tracking.arrival.test.ts` → "route refuses a body without qc_warehouse_slug with 422 …", "refuses a warehouse that is not QC_INCOMING …"; `tracking-arrival-dialog.test.tsx` → "refuses a missing QC warehouse at the field …" |
| BB4 | AC4 | main | QC receives 600 of a COUNT incoming | HOLD 600, Open unchanged | HOLD 600, no coverage | PASS | `incoming.coverage.test.ts` → "receiving 600 posts HOLD 600, no supplier coverage, and an unchanged PO status" |
| BB5 | AC5 | main | QC counts 580 | Diterima 580, Open 420 | as expected | PASS | `incoming.coverage.test.ts` → "counting 580 of 600 gives Diterima 580 and Open 420" |
| BB6 | AC6 | boundary | Open 1.000, 600 uncounted; arrive 500, then 400 | 500 refused (422), 400 accepted | as expected | PASS | `incoming.coverage.test.ts` → "an arrival of 500 is refused because only 400 can arrive; 400 is accepted" |
| BB7 | AC7 | main | QC decides 550 GOOD / 30 REJECT | 30 wait for Purchasing; Diterima 580, Open 420 | PENDING follow-up | PASS | `incoming.reject-followup.test.ts` → "550 GOOD and 30 REJECT of 580 counted wait for Purchasing …" |
| BB8 | AC8 | main | Purchasing picks "minta pengganti" | Diterima 550, Open 450 | as expected | PASS | `po.reject-followup.test.ts` → "picking 'minta pengganti' gives Diterima 550, Open 450 …" |
| BB9 | AC9 | main | Purchasing picks "tutup kurang" | Diterima 580, Open 420 | as expected | PASS | `po.reject-followup.test.ts` → "picking 'tutup kurang' leaves Diterima 580 and Open 420 …" |
| BB10 | AC10 | permission | QC user without the order key; no token | 403; 401 | as expected | PASS | `po.reject-followup.test.ts` → "403 without the order key of the PO category", "401 without a token" |
| BB11 | AC11 | main | PO from WO without destination: submit, approve, arrive | no step asks for a destination | as expected | PASS | `po.destination-warehouse.test.ts` → "AC11: a draft saves, submits, and is approved without any destination"; web: `po-editor.test.tsx` → "AC11, BR7: the wizard has no Gudang Tujuan field …" |
| BB12 | AC12 | main | Hand 550 GOOD to RM warehouse "Produksi" (lot stored another destination) | RM GOOD +550 at the picked warehouse | as expected | PASS | `handover.destination.test.ts` → "AC12: QC hands 550 GOOD to an RM warehouse that differs from the stored lot destination" |
| BB13 | AC13 | negative | Non-tester lot to an FG warehouse | 422, no stock move | 422 `HANDOVER_DESTINATION_FG_ITEM` | PASS | `handover.destination.test.ts` → "AC13, AB4: an FG warehouse for a non-tester lot answers 422 …" |
| BB14 | AC14 | negative | Tandai Tiba twice for one shipment | 409, one incoming | as expected | PASS | `tracking.arrival.test.ts` → "a second arrival of the same shipment answers 409 and keeps one incoming" |
| BB15 | AC15 | main | Manual draft, add a second line, pick the RM | master price on the appended line; a typed price stays | as expected | PASS | `po-editor.test.tsx` → "F4, AC15: a line appended with + Tambah Baris gets the master price …", "F4: a price typed on an appended line before its RM is chosen is kept" |
| BB16 | AC17 | main | Pre-release incoming received after the release | Open drops at the receipt (old rule) | as expected | PASS | `incoming.coverage.test.ts` → "receiving 300 drops Open by 300 at the receipt; the count posts only its delta" |
| BB17 | AC18 | boundary | Arrive a shipment without a ship date | ship date = arrival date; Dikirim counts it | as expected | PASS | `tracking.arrival.test.ts` → "shipped_on takes the arrival date and Dikirim counts the shipment" |
| BB18 | AC19 | visual | Open the production dialog | title and labels name the supplier's production | as expected | PASS | `tracking-production-dialog.test.tsx` → "names the supplier's production in the title, the helper line and the stage options" |
| BB19 | AC20 | main | After AC5 open PO detail, Tracking, QC Incoming | each shows 600 / 580 / 580 / 420 | as expected | PASS | `tracking.quantities.test.ts` (AC20); `po-receipt-flow.test.tsx` → "shows Dipesan, Dikirim, Dalam QC, Diterima and Open from item_quantities" |
| BB20 | AC21 | permission | QC decider with the order key picks an outcome | 403; action hidden | as expected | PASS | `po.reject-followup.test.ts` → "403 for the user who made the QC decision …", "viewer_can_follow_up: false for the decider …"; `po-receipt-flow.test.tsx` → "hides the action for the QC decider …" |
| BB21 | AC2, AC3 | state | Tandai Tiba with a failed QC warehouse options read | field error with "Coba lagi" | as expected | PASS | `tracking-arrival-dialog.test.tsx` → "CF1-F1: a failed warehouse options read shows a field error …" |
| BB22 | AC14 | state | Stale or double arrival in the dialog | Alert with "Muat ulang", dialog stays | as expected | PASS | `tracking-arrival-dialog.test.tsx` → "shows a stale or double arrival (409) as an alert with Muat ulang …" |

AC16 (BR11, F1) is out of scope: separate delivery.

## White box

| ID | BR / AB | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, BR2, BR9 | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts` (arrival), `qc/incoming/internal/incoming-arrival.shared.ts` | one transaction; unique `tracking_shipment_id`; PO row lock first | `tracking.arrival.test.ts` (AC1, AC2, AB1 ten parallel arrivals) | PASS | |
| WB2 | BR3, BR4 | `qc/incoming/incoming.service.ts` receive and count by `coverage_rule` | COUNT: no coverage at receive, COUNT-kind correction at count; LEGACY: today's posting | `incoming.coverage.test.ts` (AC4, AC5, AC17) | PASS | the count posts a quantity correction, not a receipt row (data.md) |
| WB3 | BR5 | `purchase/internal/purchase.coverage.shared.ts`, arrival allocation | room = Open − active arrivals − received-uncounted COUNT lots | `incoming.coverage.test.ts` (AC6, receive racing an arrival, both orders) | PASS | |
| WB4 | BR6 | `purchase/internal/reject-followup.shared.ts`, `purchase/po/reject-followup/` | PENDING on REJECT; REPLACE writes REJECT_REPLACE; CLOSE_SHORT none; VOIDED on a decision correction with the reversal | `incoming.reject-followup.test.ts`, `po.reject-followup.test.ts` | PASS | migration `20261122020000_prqc_reject_replace_source` |
| WB5 | BR7, BR8 | `qc/handover/handover.service.ts`, `qc/handover/internal/fg-pair.shared.ts` | QC picks the destination; FG only for paired testers; RM and FG rows locked FOR SHARE | `handover.destination.test.ts` (AC12, AC13, AB4, T07 held unpair) | PASS | |
| WB6 | BR7 | `purchase/po/po.service.ts`, approval gate, candidates | `destination_warehouse_slug` accepted and ignored; gate drops the destination | `po.destination-warehouse.test.ts` | PASS | N5 deprecation |
| WB7 | BR10 | `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx` | per-line user-edit flag, not the placeholder value | `po-editor.test.tsx` (F4 tests) | PASS | |
| WB8 | BR12 | `coverage_rule` LEGACY backfill in `20261121151721_purchase_receipt_flow` | existing incomings LEGACY; old create path 409 | `purchase-receipt-flow.test.ts` (migration), `incoming.routes.test.ts` (ARRIVAL_VIA_TRACKING); rehearsal below | PASS | |
| WB9 | BR13 | arrival sets `shipped_on` when empty | both sides (empty, set; arrival before ship date 422) | `tracking.arrival.test.ts` (AC18 tests) | PASS | |
| WB10 | BR14 | `tracking-production-dialog.tsx` wording | – | `tracking-production-dialog.test.tsx` (AC19) | PASS | |
| WB11 | BR15 | one coverage source for PO detail `item_quantities`, Tracking quantities, QC `po_coverage` | – | `tracking.quantities.test.ts` (AC20) | PASS | PO readers see Dikirim (tracking AC17 exception recorded) |
| WB12 | BR16 | `reject-followup.service.ts` decider check; `viewer_can_follow_up` | decider 403; flag false | `po.reject-followup.test.ts` (AC21) | PASS | act-as refused (`forbidActAs`) |
| WB13 | AB1 | unique shipment link + PO lock | parallel arrivals | `tracking.arrival.test.ts` → "AB1: ten parallel arrivals …" | PASS | |
| WB14 | AB2 | cap under the PO lock | two shipments against one room | `tracking.arrival.test.ts` → "two shipments of 400 against a room of 400 …" | PASS | |
| WB15 | AB3 | conditional update of a PENDING row | parallel outcomes | `po.reject-followup.test.ts` → "one outcome is stored and Open changes once" | PASS | |
| WB16 | AB4 | handover destination rule | FG for non-tester; QC_INCOMING as destination | `handover.destination.test.ts` (AB4 tests) | PASS | |
| WB17 | AB5 | `POST /api/app/qc/incoming` refusal | 409 ARRIVAL_VIA_TRACKING | `incoming.routes.test.ts` | PASS | |

Migration rehearsal (production-style, data-preserving): on `flamboyan_prf_rehearsal` (copy of the E2E database: 5 POs, 1 QC incoming, 1 lot, 1 quantity correction) `prisma migrate deploy` applied the two SSO migrations and the three receipt-flow migrations in order; counts stayed 5/1/1/1, the existing incoming became `LEGACY`, the existing correction `COUNT`, and no destination became null. The two PR #378 migrations were renamed after main's SSO migrations (L138); an environment that already applied them under the old names needs the `_prisma_migrations` name update before deploy (Rollout note in the PR).

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-21-purchase-receipt-flow-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-21-purchase-receipt-flow-fe-security.md` | 0 | PASS |

`bun run check:security` on `c7e160f4c`: PASS (330 changed files, 2 scopes).

CODE review (another model family): Codex CLI `gpt-6-luna` high. Tracks: fe r2 APPROVED (`docs/reviews/2026-11-21-purchase-receipt-flow-code-fe-r2.md`), be r2 APPROVED (`-code-be-r2.md`). Whole branch: r2 APPROVED (`-code-branch-r2.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | baseline 1 | `forecast-group.service.test.ts` "25 groups of 500" hit a statement timeout under host load during the full gate | – | not a defect of this change (lesson L201); green alone and in baseline 2 |
| Q2 | low | QA environment | the first browser walkthrough could not run (ports held by another session) | QA | closed: the live walkthrough ran on 2026-11-22 in the Orca browser (screenshots in `.design-board/qa/receipt-flow/shots/`) |
| Q3 | high | live walkthrough | Shipment create and update still accept `arrived_on` (`tracking.service.ts:588`, `:700`; form field "Tanggal Tiba"): SJ-QA-02 (500) became "Tiba" with no QC incoming, past the arrival room (Open 450) and without a ship date; the row then offers no Tandai Tiba (BR1, BR2, BR5, BR9, BR13) | BE, FE | fixed `9ee0c7b56` (contract, API, tests), `bdb65f46e` (Postman), `1a87281bd` (web form); live retest: create or update with `arrived_on` answers 422, the form has no Tanggal Tiba |
| Q4 | medium | live walkthrough | AC20 on screen: the Tracking items table has no "Dalam QC" column and labels Open "Sisa Penerimaan"; the QC Incoming detail does not render `po_coverage` (the four quantities) | FE | fixed `1a87281bd`; live retest: Tracking, PO detail, QC Incoming each show 600 / 0 / 550 / 450 (screenshots 28, 30) |
| Q5 | low | live walkthrough | The shipment row shows "Tiba" and "Lihat" but not the QC incoming code and link that ui.md names; cause: the shipment reads returned `qc_incoming: null` | BE | fixed `445d06f40`; live retest: "Tiba · QCI-202611-00002" with its link |
| Q6 | low | live walkthrough | The tracking change history prints the raw key `qc_incoming_slug` | FE | fixed `1a87281bd`; live retest: "Dokumen QC: — → QCI-202611-00002" |
| Q7 | low | live walkthrough | The REJECT follow-up row does not show `decided_by` and `decided_at` (ui.md row data) | FE | fixed `1a87281bd`; live retest: "Diputuskan oleh staff-purchasing@… · 22 Nov 2026, 14.04 WIB" |
| Q8 | low | live walkthrough | ui.md names the route `/qc/handover/new`; the editor is the "Draft Penyerahan" dialog on `/qc/handover` | ARC | fixed `6b30b35be` (ui.md names the dialog on `/qc/handover`) |

| Q9 | low | live retest (AC6) | The arrival room error names the PO item slug: "Kuantitas item PO poi-a7936ffb-99d melebihi sisa yang dapat tiba (450)"; the refusal itself is correct | BE, FE | accepted risk; follow-up issue #397 |

CODE review of the fixes: Codex `gpt-6-luna` high, branch round 3 APPROVED (`docs/reviews/2026-11-21-purchase-receipt-flow-code-branch-r3.md`). Full verify on `4c1076832`: api 6746 pass / 0 fail, migration 301 pass, shared 1665, web logic 3411, ui 2337, build, parity, security PASS (337 files).

## Sign-off

- [x] Every BB and WB row is PASS (automated HTTP and component evidence).
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (agent: Claude Code opus), 2026-11-22. Black box sign-off (solo mode): pending (user).
