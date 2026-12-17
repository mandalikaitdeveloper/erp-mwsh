# QA: qc-final-decision

Date: 2026-12-17 · Branch: `feature/qc-receiving-final-decision` · Plan: [2026-12-17-qc-final-decision](../plans/2026-12-17-qc-final-decision.md)
Modules: [qc/final-decision](../modules/qc/final-decision/README.md)
Head commit: `1dee76e69` · Team mode: team · QA holder: kujangga
Result: PENDING (the QA holder signs) · Sign-off: pending

Scope: BR1–BR25, AC1–AC34, AB1–AB11.

## Environment

- API: `localhost:3220` · Web: `localhost:3001` · Database: `flamboyan_qc_final_qa`, a local copy of the QA database of lot-release with 259 old Incoming.
- The browser flow (count, Hold, upload, quality, final decision) and the correction chain ran again on `6c57fd352`.
- The two migrations ran on that copy. Counts, decisions, and stock had the same totals before and after. Each old count reads as a Release.
- File storage: a local fake. No file went to a real bucket.
- Accounts: `qa-system` (all keys), `qa-reader` (read only).
- Tools: headless Chromium with playwright-core 1.64.1, and an API script. Scripts and screenshots: `.design-board/qa/qc-final-decision/` (gitignored).
- Viewports: 1440×900, 1024×768, and 390×844. The page had no horizontal overflow at 390 px.

| Check | Result |
|---|---|
| API gate (conventions, arch, typecheck) | exit 0 |
| full API suite, parallel, on `1dee76e69` | 10502 pass, 0 fail |
| `@erp/shared` gate | exit 0, 2615 pass |
| web gate, on `1dee76e69` | exit 0, 5067 logic tests pass |
| web `test:ui`, on `1dee76e69` | 4518 pass |
| web `build`, on `1dee76e69` | exit 0 |
| `check-parity --strict` | 0 error, 0 warn |
| `test:migration` on PostgreSQL 17, on `1dee76e69` | 662 pass, 1 fail (Q4) |
| `postman:validate` | valid |

## Black box

"Test" in the column Evidence means that the case ran as an automated test only, not in the browser.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | 40 boxes of 25 | 8 boxes and the formula | 8, "Minimal √40 + 1 = 8 box, dibulatkan ke atas" | PASS | `04-count-restored.png` |
| BB2 | AC2 | main | one box with Good 15 of 25 | Good 990, Reject 10 | as expected | PASS | `03-count-filled.png` |
| BB3 | AC3 | negative | a difference without an outcome | no request, an error at the choice | as expected | PASS | `m1-count-no-outcome.png` |
| BB4 | AC4 | main | Cek ulang | no stock moves, "Cek ke-2" | as expected | PASS | `m2-after-recheck.png` |
| BB5 | AC4 | boundary | a fourth Cek ulang | refused | 409 QC_RECHECK_LIMIT | PASS | API script |
| BB6 | AC5 | main | Release of 990 of 1.000 | the lot goes to Cek Kualitas; Laporan Kuantitas shows 10 missing | as expected | PASS | `print-1-Unduh-Laporan-Kuantitas.png` |
| BB7 | AC6 | main | Hold, print the BA, upload the signed file | BAK number, then a count without a choice | as expected | PASS | `m4-after-hold.png`, `m6-after-upload.png` |
| BB8 | AC7 | main | Total Reject 5 of 80 | 80 pcs from 8 boxes, Good 75 | as expected | PASS | `10-quality-ready.png` |
| BB9 | AC8 | main | one line with a photo, one without | saved | 201; the report shows 1 and 0 photos | PASS | `print-1-Unduh-Laporan-Kualitas.png` |
| BB10 | AC9 | negative | lines of 3 and 1 for Total Reject 5 | "Simpan" is off | "Jumlah baris 4 dari 5", off, no request | PASS | `08-quality-mismatch.png` |
| BB11 | AC10 | main | Cek ulang of the quality check | the next check starts empty | "Cek ke-2", empty | PASS | API and browser script |
| BB12 | AC11 | negative | 6 of 50 (Re 6), Release without a reason | refused | "Alasan wajib diisi", no request | PASS | `m7-above-re.png` |
| BB13 | AC11 | main | the same with a reason | saved and printed | as expected | PASS | `print-0-Unduh-Laporan-Kualitas.png` |
| BB14 | AC12 | main | Hold with 9, signed BA, 20 sorted | Good 471, Reject 29 of 500 | as expected after Q1 | PASS | `22-quality-sorted.png` |
| BB15 | AC13 | main | reject the whole lot after a Hold | REJECT of the lot, no transfer | – | PASS | Test |
| BB16 | AC14, AC15 | main | after the Release | Card 1: 985, 10, 5, read-only | as expected | PASS | `12-final-empty.png` |
| BB17 | AC16, AC18 | main | samples QC 5 and Prodev 10 | Total Good 970, Total Reject 30; 970 in Gudang RM, REJECT 5 in Gudang QC, one `Penyerahan` | as expected | PASS | `13-final-filled.png`, stock rows |
| BB18 | AC17 | boundary | a sample of 481 of 471 | refused | "Paling banyak 471 PCS" | PASS | browser script |
| BB19 | AC19, AC20, AC21, AC24 | negative, boundary | archived destination, samples of all Good, REJECT of the PO, surplus | see the AC rows | – | PASS | Test |
| BB20 | AC22 | main | close, reload the page, open again (count; quality with a photo) | the entries are there | as expected | PASS | `04-count-restored.png`, `m7-quality-restored.png` |
| BB21 | AC23 | main | a save, and another account | no entries | – | PASS | Test |
| BB22 | AB1, AB6 | negative | a total in the body of the final decision | 422 | 422 VALIDATION_ERROR | PASS | API script |
| BB23 | AB2 | negative | the same final decision 3 times in parallel | one effect | 201, 200, 200; stock 471 once | PASS | API script |
| BB24 | AB4 | permission | the reader saves a final decision | 403, and no button on the page | as expected | PASS | `25-reader.png` |
| BB25 | – | main | reverse the `Penyerahan` and the sample, then correct the decision, the release, and the count | each step opens the next one; the stock is as before | HOLD 100 again; the lot then went to the end | PASS | API script |
| BB26 | – | main | old lots: 261 details; 4 on HOLD, 1 partly decided, and 4 counted go to the end | all work | as expected | PASS | API script |
| BB27 | AC25 | boundary | an older lot with GOOD 600 and a held rest of 400, rejected without lines, then with 400 lines | 422, then REJECT 400 | – | PASS | Test |
| BB28 | AB8 | negative | a Goods Issue of undecided goods after the Release | refused, no stock moves | – | PASS | Test |
| BB29 | AC26 | main | Terima Fisik with 10 boxes of 200 and 11 of 100 | Jumlah diterima 3.100; HOLD 3.100 in Gudang QC | as expected | PASS | `12-receive-filled.png`, API script |
| BB30 | AC27 | negative | a second item without boxes | an error at that item, no save | as expected; the mark itself ran as a test | PASS | `11b-receive-errors.png`, Test |
| BB31 | AC28 | main | open Cek Kuantitas after BB29 | both lines, 6 boxes to open | as expected | PASS | `14-count-prefilled.png` |
| BB32 | AC29 | boundary | 9 boxes of 200 counted | Hasil hitung 2.900; the Packing List lines stay | as expected | PASS | API script |
| BB33 | AB9 | negative | lines of 3.100 with `received_qty` 3.000 | 422 at `packing_lines` | as expected | PASS | API script |
| BB34 | – | main | all migrations on a local copy of production data (dump of 2026-12-16) | the same totals of PO, Incoming, lots, counts, decisions, and stock | as expected | PASS | SQL counts |
| BB35 | AC1, AC28, AC30 | main | open Cek Kuantitas with 10 boxes of 200 and 11 of 100; add 8 boxes to "Box tidak sesuai", then remove them | no input for the boxes; 6 box, then 8 with its reason, then 6 | as expected | PASS | `24-count.png`, browser script |
| BB36 | AC29 | boundary | "Jumlah box berbeda", then 9 boxes of 200 | the fields open with the Packing List boxes above; Reject 200 | as expected | PASS | `26-differs.png` |
| BB37 | AC32 | main | an arrival with only a Packing List is received | 201; SJ number and date stay empty | as expected | PASS | API script |
| BB38 | AC33 | negative | an arrival with only a Surat Jalan is received, then again with a new Packing List | 400 `QC_PACKING_LIST_REQUIRED` and no stock; then 201, and the SJ number stays | as expected | PASS | API script |
| BB39 | AB10 | negative | 5 of 21 boxes opened, also with a typed reason | 422 | as expected | PASS | API script |
| BB40 | AC28 | main | a received arrival of the production copy: 80 boxes of three sizes; nothing saved in this check | 80 boxes as text, 10 box dibuka | as expected | PASS | `prod-count.png` |
| BB41 | AC31 | main | a lot without box lines | empty fields, filled once | – | PASS | Test |
| BB42 | AB11 | negative | a replay with the same file as another type | 409 | – | PASS | Test |
| BB43 | AC34 | main | the two checks and the menu of a lot before its count | no "Unduh SPK", no empty menu | – | PASS | Test |

## White box

| ID | BR | Code location | Path or branch | Test that proves it | Result |
|---|---|---|---|---|---|
| WB1 | BR1–BR3 | `packages/shared/src/qc/incoming/final-decision-calculation.ts`, `count-calculation.ts` | formula, shortage, surplus | `count-calculation.test.ts`, `incoming-count-forms.test.ts` | PASS |
| WB2 | BR4–BR7 | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts` | four outcomes, limit, BA | `incoming.count-outcome.test.ts` | PASS |
| WB3 | BR8, BR9 | `apps/web/src/features/qc/incoming/incoming-decision-forms.ts` | first check, after a Hold, no plan | `incoming-decision-defects.test.tsx`, `incoming-decision-form.schema.test.ts` | PASS |
| WB4 | BR10, BR11 | `packages/shared/src/qc/incoming/decision-calculation.ts` | sum equal and different, no reason, no photo | `incoming-decision.schema.test.ts`, `incoming.decision-defects.test.ts` | PASS |
| WB5 | BR12–BR14 | `apps/api/src/modules/application/qc/incoming/internal/incoming-decision-rules.shared.ts` | each result at and below Re; BA | `incoming.decision-defects.test.ts`, `incoming.decision-hold.test.ts` | PASS |
| WB6 | BR15–BR20 | `apps/api/src/modules/application/qc/incoming/incoming.final-decision.service.ts` | samples, no samples, all samples, refused destination, replay | `incoming.final-decision.test.ts`, `final-decision-calculation.test.ts` | PASS |
| WB7 | BR19 | `apps/api/src/modules/application/qc/internal/handover.shared.ts` | the posting that both callers share | `incoming.final-decision.test.ts`, `penyerahan.create.test.ts` | PASS |
| WB8 | BR21 | `apps/web/src/lib/draft-store.ts` | save, restore, expiry, other account, no storage | `draft-store.test.ts`, `use.qc-draft.test.tsx`, `incoming-lot-drafts.test.tsx` | PASS |
| WB9 | BR14, BR19 | `goods-issue.shared.ts`, `handover.shared.ts` in `apps/api/src/modules/application/qc/internal/` | a waiting lot, FG lock before RM, a changed pair | `incoming.final-decision.test.ts` | PASS |
| WB10 | BR20 | `apps/api/src/modules/application/purchase/internal/reject-followup.shared.ts` | a correction, a second cycle, photo access | `po.reject-followup.test.ts` | PASS |
| WB11 | BR22, BR23 | `incoming-forms.ts`, `incoming-count-form.schema.ts` in `apps/web/src/features/qc/incoming/`; `incoming.receive.service.ts` | lines, absent item, changed items, replay, wrong total | `incoming-receive-dialog.test.tsx`, `incoming-count-dialog.test.tsx`, `incoming.receive.test.ts` | PASS |
| WB12 | BR1, BR24 | `openedBoxes` and `findCountBoxIssues` in `packages/shared/src/qc/incoming/count-calculation.ts`; `incoming.receive.service.ts`; migration `20261217120000_qc_receive_packing_list` | formula, rise, too few; stored or new file, older arrivals at commit | `count-calculation.test.ts`, `incoming.receive.test.ts`, `incoming-count-dialog.test.tsx` | PASS |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | [be-security](../reviews/2026-12-17-qc-final-decision-be-security.md) | 0 | PASS |
| fe | [fe-security](../reviews/2026-12-17-qc-final-decision-fe-security.md) | 0 | PASS |

CODE review (another model family): [r1](../reviews/2026-12-17-qc-final-decision-code-r1.md) approved five slices,
[r2](../reviews/2026-12-17-qc-final-decision-code-r2.md) and [r3](../reviews/2026-12-17-qc-final-decision-code-r3.md) asked for fixes, and
[r4](../reviews/2026-12-17-qc-final-decision-code-r4.md) left one medium finding. It is fixed with a test.
[r5](../reviews/2026-12-17-qc-final-decision-code-r5.md) to [r9](../reviews/2026-12-17-qc-final-decision-code-r9.md) read the later changes. No other model read the last fix, which is F1 of r9.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB14 | After a Hold the footer left out the rejects of the sample: "Good 471 · Reject 20" for a lot of 500 | FE | fixed in `f6062988d` |
| Q2 | low | BB18 | Samples above Good showed "Total Good -10" | FE | fixed in `f6062988d` |
| Q3 | low | BB18 | The field "Keterangan" had the error "Keperluan wajib diisi" | BE, FE | fixed in `f6062988d` |
| Q4 | low | environment | `shipment-arrival.migration.test.ts` expects the error code of PostgreSQL 18 and fails on 17. The branch does not change it | ARC | open since lot-release |
| Q5 | high, medium, low | CODE review r2 to r4 | Twelve accepted findings on the stock path, the permission of a BA, the reject lines, and stale screens | BE, FE | fixed in `9aae5e332`, `6c57fd352`, and the commit of r4; rejected ones have a reason in r2 |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: pending.
