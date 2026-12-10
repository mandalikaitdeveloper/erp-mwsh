# QA: po-arrival-document-open-po

Date: 2026-12-10 · Branch: `bugfix/po-arrival-document-open-po` · Plan: [2026-12-10-po-arrival-document-open-po](../plans/2026-12-10-po-arrival-document-open-po.md)
Modules: [qc/arrival-document](../modules/qc/arrival-document/README.md) (parts A and B)
Head commit: `1be46d2c3` (code), final verify on it · Team mode: team · QA holder: mikaeladityan
Result: PASS · Sign-off: mikaeladityan (QA), 2026-12-10

## Environment

- API: `localhost:3000` (branch code) · Web: `localhost:3001` (after) and `localhost:3002` (before, commit 42f599151, screenshots only)
- Database: `flamboyan_po_arrival_qa`, a clone of the development database; never production. Object storage: local MinIO
  (`127.0.0.1:9100`, bucket `erp-qa`); the remote bucket of the development `.env` was not used.
- Accounts per role: one system-position account of the clone (role `developer`); password set in the clone only, never
  written here.
- Tools: Orca embedded browser (subagent runs on claude-haiku, checked by the orchestrator), `psql` on the clone for the
  ledger evidence, automated route, service, and UI tests (named by AC).
- Evidence folder (not in the repository): `.design-board/qa/po-arrival-document-open-po/` (`live-qa-report.md`,
  `live-qa-report-b.md`, `shots/`, `shots-b/`).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1, AC5 | main | Tandai Tiba with one Packing List, SJ number and date empty | Arrival saved, toast "PO Tracking" with the QC code | Toast "Laut (SEA) ditandai tiba. Dokumen QC QCI-202612-00001 dibuat." | PASS | live run 2 step 9b, `shots/ac1-saved.png` |
| BB2 | AC3 | negative | Tandai Tiba without any file | Field error "Lampirkan minimal 1 file Surat Jalan atau Packing List", nothing saved | As expected | PASS | live step 8, `shots/ac3-no-file.png` |
| BB3 | AC2, AC4 | main, negative | Arrival with one SJ file; a file in an unknown part | Saved with one SJ file; 422, no arrival | As expected | PASS | `tracking.arrival-files.test.ts` (AC2), `tracking.routes.test.ts` (AC4) |
| BB4 | AC5 | main | QC Incoming list and detail of that code | SJ shows "-" and the hint "Diisi gudang saat Terima Fisik" | "SJ - · -" and the hint | PASS | live step 10b, `shots/ac5-list.png`, `shots/ac5-detail.png` |
| BB5 | AC6 | main | Tandai Tiba of a shipment with reference and ship date | Prefilled, not required; no ship date → SJ date empty | As expected | PASS | `tracking-arrival-form.test.ts` (AC6, fix a) |
| BB6 | AC8 | negative | Terima Fisik with SJ data and no SJ file | Error "File Surat Jalan wajib diunggah", status unchanged | As expected | PASS | live step 12b, `shots/ac8-no-sj-file.png` |
| BB7 | AC7 | main | Terima Fisik with SJ-01, date, SJ PDF | QUANTITY_CHECK; SJ-01, date, SJ and Packing List files | As expected | PASS | live step 13b, `shots/ac7-received.png` |
| BB8 | AC9, AC10, AC11, AC12, AC21 | negative, permission | Receive: empty SJ number; SJ date after the receive date; stored SJ; receive-only actor; legacy arrival | 422; STOCK_DATE_INVALID; 201 without a new file; succeeds; succeeds | As expected | PASS | `incoming.receive.test.ts`, `incoming.routes.test.ts` (named cases) |
| BB9 | AC13, AC14 | negative | Delete the only Packing List before the receive; delete SJ when a PL stays | Refused with the rule text; allowed | As expected | PASS | live step 11b `shots/ac13-delete-guard.png`; `attachment.service.test.ts` |
| BB10 | AC15–AC18, AC28 | main | RM Recommendation with 60 received and not counted (old flow) | Open 40, Di QC 60, Recommendation 50; monthly 40; member cover 100 | As expected | PASS | `rm-open-po.received.test.ts`, `anchor-group.qc.test.ts` |
| BB11 | AC19 | regression | PO detail, Tracking, QC of the old flow | Open 100, Dalam QC 60 unchanged | As expected | PASS | `incoming.coverage.test.ts` |
| BB12 | AC20, AC27 | main | Discontinue material view and loss check with Di QC | Di QC column; Recommendation 50; loss 50/0 and 0/28 | As expected (live tab had no Discontinue data) | PASS | `discontinue.service.test.ts`, `material.service.test.ts`, UI `material-tab.test.tsx`, `loss-dialog.test.tsx` |
| BB13 | AC22, AC23 | main | Menu, page heading, section navigation, PO detail link | "PO Tracking"; "Lihat PO Tracking"; browser title contains "PO Tracking" | Menu, heading, navigation, link pass; browser title fixed after Q2 | PASS | live steps 2, 3, 5; `shots/ac22-*.png`, `shots/ac23-po-detail.png` |
| BB14 | AC24 | negative | POST /api/app/qc/incoming | 409 ARRIVAL_VIA_TRACKING naming "PO Tracking (Tandai Tiba)" | As expected | PASS | `incoming.routes.test.ts` (AC24) |
| BB15 | AC25, AC26 | visual | Scroll the PO Tracking detail and the PO detail under the sticky header | The header stays on top; no table head over it | As expected; warehouse transfer: no data in the clone | PASS (transfer page not run: no data; the same `DataTable` box) | `shots/ac25b-scroll-*.png`, `shots/ac26b-po-scroll-*.png` |
| BB16 | AC29 | main | Tandai Tiba part B | "Gudang tujuan *", RM warehouses only | As expected | PASS | live part B B2, `shots-b/b2-tandai-tiba.png` |
| BB17 | AC30, AC31 | main, negative | RM destination; a Kertas Tester row to FG; FG for a non-KT item | Saved with destinations; 422 on the item | RM path live; KT and negative by tests | PASS | live B3 `shots-b/b3-arrived.png`; `tracking.arrival.test.ts` (AC30, AC31), UI (AC30, AC31) |
| BB18 | AC32 | main | Terima Fisik part B | Tujuan per row prefilled; note "Barang langsung masuk stok gudang tujuan saat diterima." | As expected | PASS | live B4 `shots-b/b4-received.png`; `incoming.direct-receive.test.ts` (AC32) |
| BB19 | AC33 | main | Receive 10 on a DIRECT incoming | GOOD +10 at the destination, nothing on the QC warehouse; PO Open −10 at once | Ledger: GOOD IN 10 at Kandangan (1650 → 1660); PO Open 40.000 → 39.990 | PASS | live B5 `shots-b/b5-po-open.png`; `psql` on `stock_movements` (orchestrator); `incoming.direct-receive.test.ts` (AC33) |
| BB20 | AC34–AC37, AC40 | main, negative | Count, REJECT, shortage, old flow, Kertas Tester FG | GOOD 58 / Open 42; GOOD 53 REJECT 5; refused STOCK_INSUFFICIENT; old flow intact; FG GOOD 45 REJECT 3 | As expected | PASS | `incoming.direct-qc.test.ts`, `handover.direct-source.test.ts` |
| BB21 | AC38 | main | RM Recommendation after a DIRECT receipt | Stock 110, Open 40, Di QC 0, Recommendation 50 | As expected | PASS | `rm-open-po.direct.test.ts` |
| BB22 | AC39 | visual | PO Tracking object page | Header, KPIs, anchors, compact item table, cards, timeline | As expected; findings Q1 fixed in d92e90e8f | PASS | live B1 `shots-b/b1-*.png`; PR screenshots `shots-b/before-*.png`, `after-*.png` |
| BB23 | permissions | permission | 401/403 on the lookups and the multipart receive | 401 without token; 403 without the keys | As expected | PASS | `tracking.destination-warehouses.test.ts`, QC lookup route tests, `incoming.routes.test.ts` |

## White box

| ID | BR | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `qc/incoming/internal/incoming-arrival-files.shared.ts:41` | zero files vs ≥ 1 SJ or PL | `tracking.arrival-files.test.ts` AC1–AC3 | PASS | |
| WB2 | BR2 | `purchase/tracking/tracking.service.ts:835`; `tracking.schema.ts:235` | SJ data absent, blank, present | `tracking.schema.test.ts`; AC5 | PASS | empty SJ date → null (branch review fix) |
| WB3 | BR3, BR4 | `qc/incoming/incoming.service.ts` receive (SJ number, date, active SJ file) | both sides | `incoming.receive.test.ts` AC7–AC10, AC12 | PASS | |
| WB4 | BR5 | `qc/attachment/attachment.service.ts:265`; trigger I2 | last SJ or PL | `attachment.service.test.ts` AC13, AC14, AB5; migration I2 | PASS | |
| WB5 | BR6, BR7 | `forecast/rm/internal/rm-open-po.shared.ts:18`; `purchase.coverage.shared.ts:78` | COUNT uncounted subtracted; DIRECT not | `rm-open-po.received.test.ts`, `rm-open-po.direct.test.ts` | PASS | |
| WB6 | BR8 | `forecast/discontinue/discontinue.calc.utils.ts:82, 115` | Di QC in recommendation and loss | `discontinue.calc.utils.test.ts` AC20, AC27 | PASS | |
| WB7 | BR9 | receive with stored SJ data and file | legacy arrival | `incoming.receive.test.ts` AC21 | PASS | |
| WB8 | BR10 | web texts, server messages, `components/providers/page-title.tsx` | "PO Tracking" everywhere, browser title | `tracking-menu.test.ts`, `po-detail.test.tsx`, AC24, AC22 title tests | PASS | |
| WB9 | BR11 | `components/ui/table/data.tsx:386` (`isolate`) | stacking context | `data-table-stacking.test.tsx` (BR11 guard) + BB15 | PASS | |
| WB10 | BR12, BR13 | `qc/incoming/internal/incoming-arrival.shared.ts` destination resolution; `qc/internal/destination-warehouse.shared.ts` | RM vs FG; KT pair active | `tracking.arrival.test.ts` AC30, AC31, AB7, A7; `tracking.paired-fg.test.ts` | PASS | |
| WB11 | BR14 | `incoming.service.ts:531` (`resolveReceiveDestinations`, sorted locks, stored kind re-check) | QC change; role or kind changed | `incoming.direct-destination.test.ts`, AC32 | PASS | |
| WB12 | BR15, BR16 | `incoming.service.ts` DIRECT receive posting; coverage of DIRECT | GOOD on destination; Open at receipt | `incoming.direct-receive.test.ts` AC33, AB8 | PASS | |
| WB13 | BR17, BR18 | `qc/internal/direct-stock.shared.ts`; counts, decisions, corrections | count delta, REJECT GOOD → REJECT, follow-up | `incoming.direct-qc.test.ts` AC34, AC35, BR17, BR18 | PASS | |
| WB14 | BR19 | `lib/stock-ledger.ts` (`assertBalance`) through DIRECT postings | shortage refused | AC36, AB9, AC40 | PASS | |
| WB15 | BR20 | every `QC_INCOMING` branch on the coverage rule | old flow unchanged | AC37; old-flow suites green (API 9642 pass) | PASS | |
| WB16 | BR21 | `rm-open-po.shared.ts` + `uncountedReceiptsCte` (COUNT only) | DIRECT not subtracted | `rm-open-po.direct.test.ts` AC38 | PASS | |
| WB17 | BR22 | `purchase/tracking/components/*` object page | header, bar, cards, timeline | `tracking-detail.test.tsx`, `tracking-items-table.test.tsx`, AC39 cases | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-10-po-arrival-document-open-po-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-10-po-arrival-document-open-po-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna`; part A be r2, fe r3, branch r2 APPROVED; part B be r2, fe r1,
branch part B r2 APPROVED (a5732f7e3). Records in `docs/reviews/`.

Final verify on 1be46d2c3: apps/api gate, apps/web gate (logic 4599), web test:ui, web build, check-parity --strict, check:security PASS (201 files, 2 scopes); API tests 9642 pass at 50b39350c, no apps/api source change since (bounded verification).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | live QA part B (B4, B6, B1) | DIRECT lot showed "HOLD"; the receive button read "Terima ke HOLD"; the progress bar counted a DIRECT receipt twice (Diterima and Dalam QC); bar labels overlapped | FE | fixed in d92e90e8f |
| Q2 | medium | BB13 | The browser title of the PO Tracking pages stayed "ERP — Dashboard" (AC22): the root head set a static title and usePageTitle updated only the topbar | FE | fixed in d6cd9a88b (AC22 tests) |
| Q3 | low | live QA part A step 9 | QA setup: the development `.env` points to a remote S3 bucket; QA switched to local MinIO | – | QA environment only; no code change |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: mikaeladityan (QA holder), 2026-12-10. QA final review: `docs/reviews/2026-12-10-po-arrival-document-open-po-qa-final-r1.md` (APPROVED).
