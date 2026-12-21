# QA: qc-lot-inspection

Date: 2026-12-16 · Branch: `feature/qc-lot-inspection` · Plan: [2026-12-16-qc-lot-quantity](../plans/2026-12-16-qc-lot-quantity.md)
Modules: [qc/lot-inspection](../modules/qc/lot-inspection/README.md)
Head commit: `d3c138d9a` (later commits are docs only) · Team mode: team · QA holder: kujangga
Result: PASS · Sign-off: kujangga, 2026-12-17

Scope: BR1–BR35 and BR43; AC1–AC41, AC55, AC57, AC58; AB1–AB4, AB6–AB8.

## Environment

- API: `127.0.0.1:3210` · Web: `localhost:3211` · Database: `flamboyan_qc_quality` (development copy, never production)
- File storage: a local fake. No file went to a real bucket.
- States: a conflict comes from a second user, and a lost answer is dropped after the server saved it. Four answers are simulated in the browser:
  a failed read (500), a failed photo storage, a stock opname, and a blocked pop-up.
- Accounts: `qa-system` (all keys), `qa-counter` (count, no decide), `qa-reader` (read only), `qa-buyer` (Purchasing), `qa-nothing` (no QC key).
- Tools: Chromium with Playwright, and an API script. The scripts and results are in `.design-board/qa/` (gitignored).

Complete suites. The web rows ran on `d3c138d9a`. The other rows ran on `38a18d5f6`, because only `apps/web` changed after it.
The 47 state checks ran again on `d3c138d9a`:

| Check | Result |
|---|---|
| `bun run --cwd apps/api test:serial` | 10,459 pass, 3 fail, all from this machine (below) |
| `bun run --cwd apps/api test:migration` (PostgreSQL 18) | 656 pass, 3 skip |
| `bun run --cwd apps/web test:ui` | 4,475 pass |
| `bun run --cwd apps/web gate` | exit 0; 5,024 logic tests pass |
| `bun run --cwd packages/shared gate` | exit 0; 2,602 pass |
| `bun run --cwd apps/api gate` | exit 0 |

The 3 failures: two isolation cases need the parallel runner, which accepts only PostgreSQL on port 5432.
The third one (`purchase-order.routes.test.ts`, AC37) expects no fragrance PO prefix. Without the local prefix its file gives 14 pass, 0 fail.

## Black box

`expected` and `actual` hold the compared values of the script, for example `[counted quantity, Selisih]`. 119 cases.
QA ran 113 of them against the running app. The other 6 name a test as evidence, because they need a race, a storage failure, or data from before the release.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | 300 box @ 30, 19 opened, no finding | [9000,0] | [9000,0] | PASS | API, `qc-lot-quantity/api.json` |
| BB2 | AC1 | permission | Browser, 1440 px | a reader has no Hitung Kuantitas | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB3 | AC1 | main | Browser, 1440 px | no typed reason is asked | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB4 | AC1 | main | Browser, 1440 px | the footer says Hasil hitung 9.000 PCS · Selisih 0 PCS | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB5 | AC2 | main | 100 @ 30 and 20 @ 50, 1 box of line 2 @ 48 | [3998,-2] | [3998,-2] | PASS | API, `qc-lot-quantity/api.json` |
| BB6 | AC3 | negative | count without Jumlah box dibuka | 422 dibuka wajib | 422 VALIDATION_ERROR Jumlah box dibuka wajib diisi | PASS | API, `qc-lot-quantity/api.json` |
| BB7 | AC3 | negative | nothing is saved | 0 | 0 | PASS | API, `qc-lot-quantity/api.json` |
| BB8 | AC3 | negative | Browser, 1440 px | a save without entries stays open with field errors | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB9 | AC4 | main | 1 box @ 28 and 1 box @ 31 | [298,8999,-1] | [298,8999,-1] | PASS | API, `qc-lot-quantity/api.json` |
| BB10 | AC5 | negative | baris temuan with the same contents as Isi per box | 422 berbeda | 422 VALIDATION_ERROR Isi sebenarnya harus berbeda dari isi per box | PASS | API, `qc-lot-quantity/api.json` |
| BB11 | AC6 | main | 34 @ 30 with box sisa | [10,33,1000,0] | [10,33,1000,0] | PASS | API, `qc-lot-quantity/api.json` |
| BB12 | AC7 | boundary | 33 @ 30 without box sisa | [990,-10] | [990,-10] | PASS | API, `qc-lot-quantity/api.json` |
| BB13 | AC7 | boundary | 33 @ 30 with box sisa | [970,-30] | [970,-30] | PASS | API, `qc-lot-quantity/api.json` |
| BB14 | AC8 | main | unopened boxes stay normal: 298 × 30 + 28 + 31 | 8999 | 8999 | PASS | API, `qc-lot-quantity/api.json` |
| BB15 | AC9 | negative | 2 opened boxes, findings for 3 boxes | 422 melebihi box yang dibuka | 422 VALIDATION_ERROR Jumlah box temuan melebihi box yang dibuka | PASS | API, `qc-lot-quantity/api.json` |
| BB16 | AC10 | boundary | N = 1, 2, 20, 60, 240, 300 | [1,2,6,9,17,19] | [1,2,6,9,17,19] | PASS | API, `qc-lot-quantity/api.json` |
| BB17 | AC11 | negative | N 240, 16 opened, no reason | 422 opened_box_reason/lasan | 422 VALIDATION_ERROR Alasan wajib diisi: box dibuka kurang dari minimal 17 box | PASS | API, `qc-lot-quantity/api.json` |
| BB18 | AC11 | main | with the reason | [16,17,"Forklift rusak"] | [16,17,"Forklift rusak"] | PASS | API, `qc-lot-quantity/api.json` |
| BB19 | AC11 | main | Browser, 1440 px | 15 of 300 opened asks for the reason | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB20 | AC12 | negative | a typed counted quantity in the request | 422 | 422 VALIDATION_ERROR Unrecognized key:  | PASS | API, `qc-lot-quantity/api.json` |
| BB21 | AC12 | negative | no count and no stock posting | [0,9000] | [0,9000] | PASS | API, `qc-lot-quantity/api.json` |
| BB22 | AC12 | main | Browser, 1440 px | there is no field for the result | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB23 | AC13 | main | note "1 box (@ 28, −2); 1 box (@ 31, +1)", no typed reason | [true,true,null] | [true,true,null] | PASS | API, `qc-lot-quantity/api.json` |
| BB24 | AC13 | main | 299 boxes: note "1 box kurang (−30)" | [8970,true] | [8970,true] | PASS | API, `qc-lot-quantity/api.json` |
| BB25 | AC14 | main | Riwayat for a reader: physical, opened, findings | [300,19,[28,31]] | [300,19,[28,31]] | PASS | API, `qc-lot-quantity/api.json` |
| BB26 | AC14 | main | Browser, 1440 px | Riwayat shows 40 box fisik, 8 dibuka, and the note of the finding | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB27 | AC15 | negative | Koreksi Hitung without Alasan koreksi | 422 | 422 VALIDATION_ERROR Alasan wajib diisi | PASS | API, `qc-lot-quantity/api.json` |
| BB28 | AC15 | main | Koreksi Hitung to 300 @ 30 | [9000,2,true] | [9000,2,true] | PASS | API, `qc-lot-quantity/api.json` |
| BB29 | AC15 | permission | a reader corrects the count | 403 | 403 FORBIDDEN "" Permission required: qc:incoming:count | PASS | API, `qc-lot-quantity/api.json` |
| BB30 | AC16 | main | Browser, 1440 px | two lots wait: the dialog shows lot 1 of 2 and one lot only | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB31 | AC16 | main | Browser, 1440 px | the second lot is not in the fields | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB32 | AC16 | main | Browser, 1440 px | Simpan & Lanjut goes to the second lot | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB33 | AC16 | negative | Two lots in one save | 422 | as expected | PASS | `qc/incoming/incoming.count.routes.test.ts:169` → "AC12, AB1: a typed result or two lots in the body give 422 and store nothing" |
| BB34 | AC17 | negative | KG: 6 opened boxes, 5 weights | 422 | 422 VALIDATION_ERROR Berat bersih wajib diisi untuk setiap box yang dibuka | PASS | API, `qc-lot-quantity/api.json` |
| BB35 | AC17 | main | Browser, 1440 px | 6 opened boxes of a KG lot show 6 weight fields, and no Temuan | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB36 | AC18 | boundary | T of 25 KG is 250 g | 0.25 | 0.25 | PASS | API, `qc-lot-quantity/api.json` |
| BB37 | AC18 | boundary | T of 5 KG | 0.075 | 0.075 | PASS | API, `qc-lot-quantity/api.json` |
| BB38 | AC18 | boundary | T of 12 KG | 0.15 | 0.15 | PASS | API, `qc-lot-quantity/api.json` |
| BB39 | AC19 | boundary | one box 24,75 of 25 | 500 | 500 | PASS | API, `qc-lot-quantity/api.json` |
| BB40 | AC20 | boundary | 24,70 and 25,40 | [499.7,500.4] | [499.7,500.4] | PASS | API, `qc-lot-quantity/api.json` |
| BB41 | AC21 | boundary | 24,40 strong warning, 24,50 none | [499.4,true,false] | [499.4,true,false] | PASS | API, `qc-lot-quantity/api.json` |
| BB42 | AC21 | main | Browser, 1440 px | 24,4 of 25 KG shows the strong warning once, with its tolerance | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB43 | AC21 | main | Browser, 1440 px | only that box has it | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB44 | AC22 | main | average 24,88 with warning, stock the same | [24.88,true,500] | [24.88,true,500] | PASS | API, `qc-lot-quantity/api.json` |
| BB45 | AC22 | main | Browser, 1440 px | the average warns, and the stock does not change because of it | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB46 | AC23 | main | 62 @ 30 with a typed reason: 1.860, stock +60 (in Gudang QC, lot-release BR1) | [1860,60] | [1860,60] | PASS | API, `qc-lot-quantity/api.json` |
| BB47 | AC24 | negative | 62 @ 30 without a typed reason | 422 alasan/reason | 422 VALIDATION_ERROR Alasan jumlah melebihi sisa PO wajib diisi | PASS | API, `qc-lot-quantity/api.json` |
| BB48 | AC24 | negative | nothing is saved | [0,1800] | [0,1800] | PASS | API, `qc-lot-quantity/api.json` |
| BB49 | AC24 | main | Browser, 1440 px | 72.000 of 7.200 asks for the typed reason | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB50 | AC25 | main | 1.860 without the shipment Laut, no typed reason | 1860 | 1860 | PASS | API, `qc-lot-quantity/api.json` |
| BB51 | AC26 | main | Browser, 1440 px | the confirmation shows both quantities | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB52 | AC26 | main | Browser, 1440 px | the focus starts on Batal | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB53 | AC26 | main | Browser, 1440 px | 90.000 of 9.000 asks first | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB54 | AC26 | main | Browser, 1440 px | after Batal the lot has 0 stored counts, and the entries stay | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB55 | AC27 | negative | 72.000 of 7.200 without the confirmation | 422 lasan/onfirm | 422 VALIDATION_ERROR Alasan jumlah melebihi sisa PO wajib diisi | PASS | API, `qc-lot-quantity/api.json` |
| BB56 | AC27 | negative | 72.000 with a reason, without the confirmation | 422 onfirm | 422 QC_COUNT_CONFIRMATION_REQUIRED {"received_qty":7200,"counted_qty":72000} Hasil hitung lebih dari 110% jumlah diterima. Konfirmasi dulu,  | PASS | API, `qc-lot-quantity/api.json` |
| BB57 | AC27 | negative | nothing changes | [0,9060] | [0,9060] | PASS | API, `qc-lot-quantity/api.json` |
| BB58 | AC28 | main | Terima Fisik of Laut 7.200 without a reason | 201 | 201 | PASS | API, `qc-lot-quantity/api.json` |
| BB59 | AC29 | negative | Terima Fisik 7300 without a reason | 400 | 400 QC_QUANTITY_MISMATCH "" Alasan kelebihan terima wajib diisi untuk item PO qa-bb-mxqcs8e828-item-1 | PASS | API, `qc-lot-quantity/api.json` |
| BB60 | AC29 | boundary | Terima Fisik 7300 with a reason | 201 | 201 "" | PASS | API, `qc-lot-quantity/api.json` |
| BB61 | AC29 | boundary | Terima Fisik 7920 with a reason | 201 | 201 "" | PASS | API, `qc-lot-quantity/api.json` |
| BB62 | AC29 | negative | Terima Fisik 7921 with a reason | 400 | 400 QC_QUANTITY_MISMATCH "" Jumlah diterima item PO qa-bb-mxqcs8e831-item-1 melebihi 110% dari jumlah kirimannya | PASS | API, `qc-lot-quantity/api.json` |
| BB63 | AC30 | boundary | Laut 7.201 | 422 7[.]?200 | 422 VALIDATION_ERROR Kuantitas melebihi sisa yang dapat dikirim (7200) | PASS | API, `qc-lot-quantity/api.json` |
| BB64 | AC30 | main | Laut 7.200 is saved | true | true | PASS | API, `qc-lot-quantity/api.json` |
| BB65 | AC31 | main | PO complete with +60 | ["RECEIVED",["SURPLUS"]] | ["RECEIVED",["SURPLUS"]] | PASS | API, `qc-lot-quantity/api.json` |
| BB66 | AC31 | main | the list of completed POs shows the flag | [["SURPLUS"]] | [["SURPLUS"]] | PASS | API, `qc-lot-quantity/api.json` |
| BB67 | AC31 | main | Browser, 1440 px | the completed PO still says Ada kelebihan | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB68 | AC32 | boundary | received 9.900 | ["SURPLUS"] | ["SURPLUS"] | PASS | API, `qc-lot-quantity/api.json` |
| BB69 | AC32 | boundary | received 9.930 | ["SURPLUS_OVER_TOLERANCE"] | ["SURPLUS_OVER_TOLERANCE"] | PASS | API, `qc-lot-quantity/api.json` |
| BB70 | AC33 | main | Udara 1.760, Laut on the way | ["SHORTAGE"] | ["SHORTAGE"] | PASS | API, `qc-lot-quantity/api.json` |
| BB71 | AC33 | main | after a follow-up shipment of 40 | [] | [] | PASS | API, `qc-lot-quantity/api.json` |
| BB72 | AC34 | main | Purchasing closes the remainder of 40 | [[],-40] | [[],-40] | PASS | API, `qc-lot-quantity/api.json` |
| BB73 | AC35 | main | Udara +60 and Laut −30 | [["SURPLUS"],[["Laut",-30],["Udara",60]]] | [["SURPLUS"],[["Laut",-30],["Udara",60]]] | PASS | API, `qc-lot-quantity/api.json` |
| BB74 | AC36 | main | a cancelled PO has no flag | [] | [] | PASS | API, `qc-lot-quantity/api.json` |
| BB75 | AC37 | main | PO Delivery detail of Udara | [1800,1800,1860,60,"Pemasok mengirim 2 box lebih"] | [1800,1800,1860,60,"Pemasok mengirim 2 box lebih"] | PASS | API, `qc-lot-quantity/api.json` |
| BB76 | AC37 | main | Browser, 1440 px | PO Delivery shows the count of Udara | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB77 | AC38 | main | Laut is not counted | null | null | PASS | API, `qc-lot-quantity/api.json` |
| BB78 | AC38 | main | Udara 1.800, Laut on the way: no shortage | [] | [] | PASS | API, `qc-lot-quantity/api.json` |
| BB79 | AC39 | main | one unread bell row with the item and +60; the repeat adds none | [1,1,60,"KARTU GARANSI","Udara",null] | [1,1,60,"KARTU GARANSI","Udara",null] | PASS | API, `qc-lot-quantity/api.json` |
| BB80 | AC39 | main | Browser, 1440 px | the bell row has the PO number, the transport, the item, and +60 | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB81 | AC39 | main | Browser, 1440 px | a click opens the tracking of that PO | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB82 | AC40 | permission | an account without the PO category read key has no bell row | 0 | 0 | PASS | API, `qc-lot-quantity/api.json` |
| BB83 | AC40 | main | Selisih 0 makes no bell row | 0 | 0 | PASS | API, `qc-lot-quantity/api.json` |
| BB84 | AC41 | permission | a role with count and without decide sends a decision | 403 | 403 FORBIDDEN "" Permission required: qc:incoming:decide | PASS | API, `qc-lot-quantity/api.json` |
| BB85 | AC41 | negative | a failed decision keeps the count | [1,0] | [1,0] | PASS | API, `qc-lot-quantity/api.json` |
| BB86 | AC41 | permission | Browser, 1440 px | without the decide key no Keputusan Kualitas opens after the last count | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB87 | AC41 | main | Browser, 1440 px | after the last count Keputusan Kualitas opens for that lot | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB88 | AC55 | main | Udara 1.920 completes the PO of 1.900 | "RECEIVED" | "RECEIVED" | PASS | API, `qc-lot-quantity/api.json` |
| BB89 | AC55 | main | Terima Fisik of Laut 100 without a reason | 201 | 201 | PASS | API, `qc-lot-quantity/api.json` |
| BB90 | AC55 | main | the item shows the surplus | ["SURPLUS"] | ["SURPLUS"] | PASS | API, `qc-lot-quantity/api.json` |
| BB91 | AC57 | boundary | KG lot 10 of 25, box sisa 9,9 | [10,0] | [10,0] | PASS | API, `qc-lot-quantity/api.json` |
| BB92 | AC58 | main | Browser, 1440 px | 7.200 of 7.200 asks for no reason | as expected | PASS | `qc-lot-quality-release/screen.json` |
| BB93 | AC58 | main | An old count closed 200 of 1.000 as missing; a later count has +10 | a typed reason is asked | as expected | PASS | `qc/incoming/count-calculation.test.ts` → "AC58: a quantity closed as missing" |
| BB94 | AB1 | main | Browser, 1440 px | that lot has one count | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB95 | AB1 | abuse | A typed result, or two lots, in the request | 422, nothing stored | as expected | PASS | `qc/incoming/incoming.count.routes.test.ts:169` → "AC12, AB1: a typed result or two lots in the body give 422 and store nothing" |
| BB96 | AB2 | abuse | 72.000 of 7.200 without the confirmation | refused with both quantities, no idempotency record | as expected | PASS | `qc/incoming/incoming.count-lines.test.ts:229` → "AC27, AB2: 72.000 of 7.200 without the confirmation is refused with both quantities and stores no idempotency record" |
| BB97 | AB3 | abuse | the same count three times in parallel | [1,930,1] | [1,930,1] | PASS | API, `qc-lot-quantity/api.json` |
| BB98 | AB3 | main | Browser, 1440 px | the lost count and its resend store one count | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB99 | AB4 | abuse | Udara and Laut counted at the same time (201,409) | [9120,9120] | [9120,9120] | PASS | API, `qc-lot-quantity/api.json` |
| BB100 | AB6 | abuse | 16 of 240 boxes without a reason | 422; with a reason 16 of 17 stays visible | as expected | PASS | `qc/incoming/incoming.count-lines.test.ts:147` → "AC11, AB6: 16 of 240 boxes without a reason gives 422; with a reason the count keeps 16 of 17" |
| BB101 | AB7 | permission | another category opens the tracking detail | 404 | 404 NOT_FOUND "" Purchase Order tidak ditemukan | PASS | API, `qc-lot-quantity/api.json` |
| BB102 | AB7 | permission | another category opens the Incoming | 403 | 403 FORBIDDEN "" Permission required: purchase:po:local:read | PASS | API, `qc-lot-quantity/api.json` |
| BB103 | AB7 | permission | another category counts | 403 | 403 FORBIDDEN "" Permission required: purchase:po:local:read | PASS | API, `qc-lot-quantity/api.json` |
| BB104 | AB8 | abuse | A lower count after the goods left the destination | refused; stock at 0 or above | as expected | PASS | `qc/incoming/incoming.count-lines.test.ts:303` → "AB8: a lower count after the goods left the destination is refused, and the stock stays at 0 or above" |
| BB105 | session | permission | Browser, 1440 px | without a session /qc/incoming/:slug goes to the login page | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB106 | session | permission | Browser, 1440 px | without a session /purchase/delivery/:slug goes to the login page | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB107 | session | permission | API without a token | GET /qc/incoming answers 401 | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB108 | session | permission | API without a token | POST /qc/incoming/x/counts answers 401 | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB109 | session | permission | API without a token | GET /purchase/tracking answers 401 | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB110 | ui.md | state | Browser, 1440 px | the empty count form says what Temuan is for | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB111 | ui.md | state | Browser, 1440 px | a lost answer of a count: the notice, read-only fields, and Kirim Ulang | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB112 | ui.md | state | Browser, 1440 px | the next lot waits for the fresh read: a loading body without fields | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB113 | ui.md | state | Browser, 1440 px | then the next lot shows with its fields | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB114 | ui.md | state | Browser, 1440 px | saved, but the refresh fails: the alert with Muat Ulang | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB115 | ui.md | state | Browser, 1440 px | Muat Ulang reads the page and ends the alert | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB116 | ui.md | state | Browser, 1440 px | two lots still wait | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB117 | ui.md | state | Browser, 1440 px | 409: the message shows and the entries stay | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB118 | ui.md | state | Browser, 1440 px | the last lot was counted by another user | as expected | PASS | `qc-lot-quality-release/states.json` |
| BB119 | ui.md | state | Browser, 1440 px | Kirim Ulang of Simpan & Lanjut sends the same key and body, then the next lot shows with empty fields | as expected | PASS | `qc-lot-quality-release/states.json` |

## White box

39 rows. A test path starts at the `test` folder of its app, or at `packages/shared/src`. All named tests are green in the suites above. A row names one test or more for each branch of its column.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `packages/shared/src/qc/incoming/incoming-count.schema.ts:50` | 1 to 20 baris isi; none is refused | `qc/incoming/incoming.count-lines.test.ts:101` → "AC2: two contents, 100 box @ 30 and 20 box @ 50 with one box @ 48, give 3.998"<br>`qc/incoming/incoming-count.schema.test.ts:90` → "bounds the rows and the boxes"<br>`qc/incoming/incoming-count.schema.test.ts:60` → "refuses a position without a baris isi" | PASS | |
| WB2 | BR2 | `packages/shared/src/qc/incoming/incoming-count.schema.ts:51` | missing is refused, 0 or more is taken | `qc/incoming/incoming-count.schema.test.ts:36` → "needs the number of opened boxes (AC3, BR2)"<br>`qc/incoming/incoming-count.schema.test.ts:32` → "accepts a lot without a physical box" | PASS | |
| WB3 | BR3 | `packages/shared/src/qc/incoming/incoming-count.schema.ts:83` | same contents refused, other contents taken | `qc/incoming/incoming-count.schema.test.ts:41` → "refuses a finding with the contents of Isi per box (AC5, BR3)"<br>`qc/incoming/incoming-count.schema.test.ts:18` → "accepts the box entry of AC1, AC2, AC4, and AC6" | PASS | |
| WB4 | BR4 | `packages/shared/src/qc/incoming/count-calculation.ts:152` | normal = physical − finding − sisa | `qc/incoming/count-calculation.test.ts:26` → "AC4, AC8, AC13: two findings change only their own boxes, and the note names both" | PASS | |
| WB5 | BR5 | `packages/shared/src/qc/incoming/count-calculation.ts:106` | remainder, 0 when it divides evenly; two baris isi get none | `qc/incoming/count-calculation.test.ts:41` → "AC7: 33 boxes without and with the box sisa"<br>`qc/incoming/count-calculation.test.ts:33` → "AC6: the box sisa is the remainder of Jumlah diterima"<br>`qc/incoming/count-calculation.test.ts:173` → "BR5: no box sisa when Jumlah diterima divides evenly"<br>`qc/incoming/incoming-count.schema.test.ts:55` → "takes a box sisa only with one baris isi that has a box (BR5)" | PASS | |
| WB6 | BR6 | `packages/shared/src/qc/incoming/count-calculation.ts:152` | sum of boxes × contents, then the Selisih | `qc/incoming/incoming.count-lines.test.ts:90` → "AC1: 300 box @ 30 with 19 opened gives 9.000 and no difference"<br>`qc/incoming/incoming.count-lines.test.ts:101` → "AC2: two contents, 100 box @ 30 and 20 box @ 50 with one box @ 48, give 3.998"<br>`qc/incoming/count-calculation.test.ts:60` → "decimal contents stay exact (D07)" | PASS | |
| WB7 | BR7 | `packages/shared/src/qc/incoming/count-calculation.ts:152` | only named boxes change | `qc/incoming/count-calculation.test.ts:26` → "AC4, AC8, AC13: two findings change only their own boxes, and the note names both" | PASS | |
| WB8 | BR8 | `packages/shared/src/qc/incoming/incoming-count.schema.ts:88` | more finding boxes than opened refused, equal taken | `qc/incoming/incoming.count.routes.test.ts:146` → "AC9, BR8: findings for 3 of 2 opened boxes give 422 at the opened boxes; 2 of 2 are counted"<br>`qc/incoming/incoming-count.schema.test.ts:45` → "refuses more finding boxes than opened or physical boxes (BR8)" | PASS | |
| WB9 | BR9 | `packages/shared/src/qc/incoming/count-calculation.ts:78` | ⌈√N⌉ + 1, capped at N | `qc/incoming/count-calculation.test.ts:90` → "minimumOpenedBoxes (BR9)" | PASS | |
| WB10 | BR10 | `packages/shared/src/qc/incoming/count-calculation.ts:220` | below the minimum with and without a reason | `qc/incoming/incoming.count-lines.test.ts:147` → "AC11, AB6: 16 of 240 boxes without a reason gives 422; with a reason the count keeps 16 of 17"<br>`qc/incoming/count-calculation.test.ts:165` → "BR10: fewer opened boxes than the minimum need a reason that is not blank"<br>`qc/incoming/incoming.count-lines.test.ts:158` → "a reason that the minimum does not need is not stored" | PASS | |
| WB11 | BR11 | `packages/shared/src/qc/incoming/incoming-count.schema.ts:47` | a typed result refused (strict object) | `qc/incoming/incoming.count.routes.test.ts:169` → "AC12, AB1: a typed result or two lots in the body give 422 and store nothing"<br>`qc/incoming/incoming-count.schema.test.ts:79` → "refuses a computed value in a baris isi, a finding, or a weight (AB1)" | PASS | |
| WB12 | BR12 | `packages/shared/src/qc/incoming/count-calculation.ts:202` | note with missing box, finding, or none | `qc/incoming/count-calculation.test.ts:67` → "AC13: one missing box, and extra boxes"<br>`qc/incoming/count-calculation.test.ts:72` → "AC13: with two baris isi, all boxes together have one effect, then each finding"<br>`qc/incoming/incoming.count-lines.test.ts:350` → "AC13, AC14: the note names each finding with its effect, and the lines show the typed boxes"<br>`qc/incoming/incoming.count-lines.test.ts:90` → "AC1: 300 box @ 30 with 19 opened gives 9.000 and no difference" | PASS | |
| WB13 | BR13 | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:101` | insert only; a trigger refuses an update and a delete | `migration/qc-lot-count.migration.test.ts:149` → "I10: a saved line or finding refuses an update and a delete (BR13)" | PASS | |
| WB14 | BR14 | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:225` | with and without a replacement; a refused one rolls back | `qc/incoming/incoming.count-lines.test.ts:289` → "AC15: the count of AC4 corrected to 300 box @ 30 gives 9.000, and both counts stay with their lines"<br>`qc/incoming/incoming.count-lines.test.ts:334` → "a replacement without its confirmation or its reason rolls the reversal back"<br>`qc/incoming/incoming.count.routes.test.ts:58` → "AC24, AC27: a COUNT correction carries one replacement count; another shape gives 422 and a replay is stable" | PASS | |
| WB15 | BR15 | `packages/shared/src/qc/incoming/incoming-count.schema.ts:110` | exactly one lot per save | `qc/incoming/lot-dialog-frame.test.tsx:50` → "names the place of the lot and changes it through the select"<br>`qc/incoming/incoming-count-dialog.test.tsx:319` → "in the same dialog"<br>`qc/incoming/incoming-count.schema.test.ts:85` → "takes exactly one lot (DEC22)"<br>`qc/incoming/incoming.count.routes.test.ts:169` → "AC12, AB1: a typed result or two lots in the body give 422 and store nothing" | PASS | |
| WB16 | BR16 | `packages/shared/src/qc/incoming/count-calculation.ts:75` | KG needs weights, another unit refuses them | `qc/incoming/incoming.count-lines.test.ts:191` → "BR16: a weight in a PCS lot, a finding in a KG lot, and a missing weight give 422 at their list"<br>`qc/incoming/count-calculation.test.ts:177` → "BR16: a KG lot has one weight per opened box and no finding, another unit has no weight"<br>`qc/incoming/count-calculation.test.ts:112` → "the unit decides, in any case" | PASS | |
| WB17 | BR17 | `packages/shared/src/qc/incoming/count-calculation.ts:88` | each row of the table, rounded up | `qc/incoming/count-calculation.test.ts:96` → "tolerableDeficiency (BR17)"<br>`qc/incoming/count-calculation.test.ts:105` → "rounds up: %p KG gives %p KG" | PASS | |
| WB18 | BR18 | `packages/shared/src/qc/incoming/count-calculation.ts:142` | within T, also at T itself | `qc/incoming/count-calculation.test.ts:117` → "AC19: a weight within T counts as Isi per box, also at T itself" | PASS | |
| WB19 | BR19 | `packages/shared/src/qc/incoming/count-calculation.ts:142` | beyond T, short and over | `qc/incoming/count-calculation.test.ts:124` → "AC20: a weight beyond T counts in full, short or over"<br>`qc/incoming/incoming.count-lines.test.ts:171` → "AC20: one box of ${last} KG gives ${actual} and stores T 0,25" | PASS | |
| WB20 | BR20 | `packages/shared/src/qc/incoming/count-calculation.ts:147` | above 2 × T, and at 2 × T | `qc/incoming/count-calculation.test.ts:131` → "AC21: the strong warning starts above 2 x T" | PASS | |
| WB21 | BR21 | `packages/shared/src/qc/incoming/count-calculation.ts:187` | below and not below Isi per box; stock the same | `qc/incoming/count-calculation.test.ts:141` → "AC22: the average warns and does not change the quantity" | PASS | |
| WB22 | BR22 | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:165` | posted above the remainder and above 10% | `qc/incoming/incoming.count-lines.test.ts:320` → "BR22: a low count corrected back after another shipment took the PO remainder"<br>`qc/incoming/incoming.count-lines.test.ts:206` → "AC23, AC24: with Laut on the way, 62 box @ 30 needs a typed reason; with it HOLD rises by 60"<br>`qc/incoming/incoming.count-lines.test.ts:245` → "exactly 110% of Jumlah diterima needs no confirmation" | PASS | |
| WB23 | BR23 | `packages/shared/src/qc/incoming/count-calculation.ts:248` | within the remainder: no reason | `qc/incoming/incoming.count-lines.test.ts:221` → "AC25: without Laut the same count needs no reason"<br>`qc/incoming/count-calculation.test.ts:198` → "quantities that other shipments hold leave no remainder"<br>`qc/incoming/count-calculation.test.ts:206` → "a surplus within the remainder needs no typed reason" | PASS | |
| WB24 | BR24 | `packages/shared/src/qc/incoming/count-calculation.ts:263` | above the remainder with and without a reason | `qc/incoming/incoming.count-lines.test.ts:206` → "AC23, AC24: with Laut on the way, 62 box @ 30 needs a typed reason; with it HOLD rises by 60"<br>`qc/incoming/count-calculation.test.ts:214` → "AC58: a quantity closed as missing in the old flow leaves no remainder" | PASS | |
| WB25 | BR25 | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:59` | above 110% refused without the confirmation; exactly 110% needs none | `qc/incoming/incoming.count-lines.test.ts:229` → "AC27, AB2: 72.000 of 7.200 without the confirmation is refused with both quantities and stores no idempotency "<br>`qc/incoming/incoming.count-lines.test.ts:245` → "exactly 110% of Jumlah diterima needs no confirmation"<br>`qc/incoming/count-calculation.test.ts:187` → "AC26: above 110% of Jumlah diterima" | PASS | |
| WB26 | BR26 | `apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts:205` | at, above, and above 110% of the own shipment | `qc/incoming/incoming.direct-receive.test.ts:350` → "AC29: 7.300 needs a reason, 7.920 with a reason is saved, and 7.921 is refused"<br>`qc/incoming/incoming.direct-receive.test.ts:341` → "AC28: after the surplus of Udara, Laut 7.200 is received without a reason"<br>`qc/incoming/incoming.direct-receive.test.ts:361` → "AC29: 7.300 with a reason is saved, and the receipt keeps the reason" | PASS | |
| WB27 | BR27 | `apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts:241` | with Open left, and with Open 0 (A4) | `purchase/tracking/tracking.shippable.test.ts:250` → "lot-inspection BR27: a count surplus does not lower the shippable quantity"<br>`purchase/tracking/tracking.shippable.test.ts:302` → "A4: a surplus that takes Open to 0 leaves no shippable quantity; the shipment on the way can still be edited" | PASS | |
| WB28 | BR28 | `apps/api/src/modules/application/purchase/tracking/internal/tracking-quantity-flag.shared.ts:23` | above and not above the net order | `purchase/tracking/tracking.quantity-flag.test.ts:46` → "AC31: a completed PO that received more than its net order shows SURPLUS in both lists and in the detail"<br>`purchase/tracking/tracking.quantity-flag.test.ts:75` → "AC35: a surplus of Udara hides the shortage of Laut, and each shipment keeps its own difference"<br>`purchase/tracking/tracking.quantity-flag.test.ts:134` → "AC38: a full count with Laut on the way shows no flag, and Laut has no count result" | PASS | |
| WB29 | BR29 | `apps/api/src/modules/application/purchase/tracking/internal/tracking-quantity-flag.shared.ts:23` | 9.900 and 9.930 of 9.000 | `purchase/tracking/tracking.quantity-flag.test.ts:45` → "Surplus (BR28, BR29)" | PASS | |
| WB30 | BR30 | `apps/api/src/modules/application/purchase/tracking/internal/tracking-quantity-flag.shared.ts:24` | short with room; after a follow-up; after a closed remainder | `purchase/tracking/tracking.quantity-flag.test.ts:109` → "AC33: a short count shows SHORTAGE until a follow-up shipment covers it"<br>`purchase/tracking/tracking.quantity-flag.test.ts:121` → "AC34: closing the remainder ends SHORTAGE, and the shipment still shows -40" | PASS | |
| WB31 | BR31 | `apps/api/src/modules/application/purchase/tracking/tracking.shared.ts:330` | active and completed show, cancelled does not | `purchase/tracking/tracking.quantity-flag.test.ts:201` → "AC36: a PO cancelled before any receive shows no flag"<br>`purchase/tracking/tracking.quantity-flag.test.ts:46` → "AC31: a completed PO that received more than its net order shows SURPLUS in both lists and in the detail"<br>`purchase/tracking/tracking.quantity-flag.test.ts:109` → "AC33: a short count shows SHORTAGE until a follow-up shipment covers it" | PASS | |
| WB32 | BR32 | `apps/api/src/modules/application/purchase/tracking/tracking.shared.ts:452` | the five values, note, and reasons | `purchase/tracking/tracking.quantity-flag.test.ts:171` → "AC37: Dikirim, Diterima, Hasil hitung, the difference, the note, and the typed reasons" | PASS | |
| WB33 | BR33 | `apps/api/src/modules/application/purchase/tracking/tracking.shared.ts:526` | not counted gives null, so never short | `purchase/tracking/tracking.quantity-flag.test.ts:147` → "BR33: a received shipment without a count is not short" | PASS | |
| WB34 | BR34 | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:141` | Selisih, Selisih 0, replay, act-as, refused count | `qc/incoming/incoming.count-notification.test.ts:73` → "AC39: each recipient gets one unread row with the PO number, the transport, the item, and +60; a replay adds n"<br>`qc/incoming/incoming.count-notification.test.ts:92` → "AC40: a count without a Selisih creates none"<br>`qc/incoming/incoming.count-notification.test.ts:100` → "in act-as neither the account nor the person behind it gets a row"<br>`qc/incoming/incoming.count-notification.test.ts:108` → "AB3: two identical parallel requests create one row per recipient"<br>`qc/incoming/incoming.count-notification.test.ts:118` → "a refused count leaves no row"<br>`qc/incoming/incoming.count-notification.test.ts:129` → "the same Selisih tells nothing new, another Selisih does, and Selisih 0 does not" | PASS | |
| WB35 | BR35 | `apps/web/src/features/qc/incoming/components/incoming-count-dialog.tsx:11` | with and without the decide key; a refused decision keeps the count | `qc/incoming/incoming-count-to-decision.test.tsx:63` → "opens the decision of the counted lot after the last count"<br>`qc/incoming/incoming-count-to-decision.test.tsx:75` → "stays on the detail without the decide key"<br>`qc/incoming/incoming-count-to-decision.test.tsx:100` → "keeps the saved count when the decision is refused" | PASS | |
| WB36 | BR43 | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-view.shared.ts:52` | with lines, and without | `qc/incoming/incoming.count-lines.test.ts:399` → "AC48, BR43: a count from before the release shows its quantity, no lines, and its typed reason as the note"<br>`qc/incoming/incoming.count-lines.test.ts:350` → "AC13, AC14: the note names each finding with its effect, and the lines show the typed boxes" | PASS | |
| WB37 | AB8, flow | `apps/api/src/modules/application/qc/internal/qc.shared.ts:357` | balance, active decision, and corrected decision | `qc/issue/issue.lot-place.test.ts:153` → "its active decision refuses a Koreksi Hitung and a receive correction (lot-release flow.md, Penyerahan)"<br>`qc/issue/issue.lot-place.test.ts:173` → "QC works back: the return, the loan, the decision, and then the count"<br>`qc/incoming/incoming.count-place.test.ts:98` → "AC21: a Penyerahan refuses the correction with its number; after the reversals the count can be corrected" | PASS | |
| WB38 | S11 | `apps/api/src/modules/application/qc/incoming/incoming.count.service.ts:56` | same key replays; a second key on a counted lot is 409 | `qc/incoming/incoming.count.routes.test.ts:195` → "AB1: a second count on a counted lot with fresh versions is 409 QC_LOT_ALREADY_COUNTED and changes nothing"<br>`qc/incoming/incoming.count-notification.test.ts:108` → "AB3: two identical parallel requests create one row per recipient"<br>`qc/incoming/incoming.count.routes.test.ts:58` → "AC24, AC27: a COUNT correction carries one replacement count; another shape gives 422 and a replay is stable" | PASS | |
| WB39 | rollback | `apps/api/src/modules/application/qc/incoming/internal/incoming-count-posting.shared.ts:225` | a refused replacement rolls the reversal back | `qc/incoming/incoming.count-lines.test.ts:334` → "a replacement without its confirmation or its reason rolls the reversal back" | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | [2026-12-16-qc-lot-quantity-be-security](../reviews/2026-12-16-qc-lot-quantity-be-security.md) | 0 | PASS |
| fe | [2026-12-16-qc-lot-quantity-fe-security](../reviews/2026-12-16-qc-lot-quantity-fe-security.md) | 0 | PASS |

CODE review (another model family): `codex:gpt-6.1-sol`, [branch r1](../reviews/2026-12-16-qc-lot-quantity-code-branch-r1.md), round 2, verdict APPROVED. The merged branch: [whole branch r1](../reviews/2026-12-16-qc-lot-quality-release-code-branch-r1.md), round 2, verdict APPROVED.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | CODE review, branch-1 | A count above 1.000.000.000 was refused without a message in the dialog | FE | fixed in `7c09ae843` |
| Q2 | medium | author, same fix | A `KG` lot with more than 500 opened boxes did not save and showed no reason | FE | fixed in `7c09ae843` |
| Q3 | low | QA states | After a lost answer of "Simpan & Lanjut", a successful "Kirim Ulang" closes the dialog instead of showing the next lot. The count was stored once | FE | fixed in `d3c138d9a` (L613) |

The black box pass found no high or medium defect of the app.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: kujangga, 2026-12-17.
