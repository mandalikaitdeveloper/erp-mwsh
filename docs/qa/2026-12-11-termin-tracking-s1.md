# QA: termin-tracking S1 — payment by amount

Date: 2026-12-11 · Branch: `feature/purchase-termin-tracking` · Plan: [2026-12-11-termin-tracking-s1](../plans/2026-12-11-termin-tracking-s1.md)
Modules: [purchase/termin-tracking](../modules/purchase/termin-tracking/README.md)
Head commit: `ab47b7671` (final code; later commits add records only) · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael (QA), 2026-12-11

## Environment

- Automated black box: API route and service tests through `app.request` on real PostgreSQL and Redis
  (`flamboyan_ptt_*_test`, Redis 6383 and the parallel test Redis 6380), `@erp/shared` contract tests, and jsdom UI tests (Vitest).
  `T/` = `apps/api/src/test/`, `S/` = `packages/shared/src/`, `W/` = `apps/web/src/test/`.
- Live browser QA: web `http://localhost:3121` and API `:3120` from the feature worktree; database `flamboyan_ptt_qa` (a clone of
  the development database plus every migration of the branch, 103 LEGACY payments after the backfill); Redis 6383 index 4;
  Orca embedded browser. Login with the system account of the QA clone; its QA-only password lives outside the repo. No
  credential is in this report. Runner: Haiku subagent; the orchestrator checked the screenshots.
- Never the production database.

## Black box

One case per AC clause (L268). Every case below ran green on the final verify of the branch.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Terms 1.000 / 1.000 / 1.000; pay 2.000 | Terms 1 and 2 paid 1.000; term 3 open 1.000; PO `PARTIALLY_PAID` | As expected | PASS | `T/purchase/po/payment/payment.service.test.ts` → "AC1: 2.000 on 1.000 / 1.000 / 1.000 pays terms 1 and 2 and the PO is PARTIALLY_PAID"; `S/purchase/po/payment/payment-allocation.test.ts` → "AC1: paying 2.000 closes terms 1 and 2 and leaves term 3 open" |
| BB2 | AC1 | main (screen) | Same in the dialog | Preview rows show terms 1 and 2 paid, term 3 untouched | As expected | PASS | `W/purchase/po/components/record-payment-dialog.test.tsx` → "AC1: 2.000 pays terms 1 and 2 and leaves term 3 out" |
| BB3 | BR1 (AC1 flow) | boundary (date) | `Tanggal Bayar` default; a future date | Default today (Asia/Jakarta); a future date refused at `paid_on` | As expected | PASS | `W/purchase/po/payment-form.schema.test.ts` → "reads the calendar day of Asia/Jakarta, not of UTC", "accepts an amount, a date up to today, and an empty note"; `T/.../payment.service.test.ts` → "a paid_on date after today (Jakarta) is 422 at the paid_on field"; live L1 |
| BB4 | AC2 | main | Pay 1.500 | Term 1 paid 1.000; term 2 closes at 500; term 3 becomes 1.500 | As expected | PASS | `T/.../payment.service.test.ts` → "AC2: 1.500 closes term 1, closes term 2 at 500, and term 3 becomes 1.500"; `S/.../payment-allocation.test.ts` → AC2; `W/.../record-payment-dialog.test.tsx` → AC2 |
| BB5 | AC3 | main | Pay 600 | Term 1 closes at 600; term 2 1.400 with its old due date; term 3 1.000 | As expected | PASS | `T/.../payment.service.test.ts` → "AC3: 600 closes term 1 at 600, term 2 becomes 1.400 with its old due date, term 3 stays 1.000"; `W/.../record-payment-dialog.test.tsx` → AC3; live L1 |
| BB6 | AC3 | screen | Card after AC3 | Term 1 `Lunas` with `Rencana`; term 2 chip `Disesuaikan` | As expected | PASS | `W/purchase/po/components/po-payment-terms-card.test.tsx` → "POPaymentTermsCard summary and term rows (AC1–AC3, AC7)"; live L1 |
| BB7 | AC4 | main | Terms 1, 2 closed; pay 600 on term 3 of 1.000 | Term 3 open with 400 left; PO `PARTIALLY_PAID` | As expected | PASS | `T/.../payment.service.test.ts` → "AC4: 600 on the last open term leaves it open with 400 left"; `W/.../po-payment-terms-card.test.tsx` → "labels a term that is paid in part Dibayar Sebagian (AC4)"; live L2 |
| BB8 | AC5 | negative | 3.000,01 on a remaining 3.000 | 422 at `amount`, message with 3.000,00; nothing stored | As expected | PASS | `T/purchase/po/payment/payment.routes.test.ts` → "AC5: 3.000,01 on a payable of 3.000 is 422 at the amount field with the Indonesian message and stores nothing"; `W/.../record-payment-dialog.test.tsx` → "AC5: 3.000,01 against a remaining payable of 3.000 shows the field error and sends nothing"; live L3 |
| BB9 | AC6 | negative | Amount 0, −5, 3 decimals, text, missing | 422; nothing stored | As expected | PASS | `T/.../payment.routes.test.ts` → "AC6: amount 0, -5, 3 decimals, text, and missing are 422 and store nothing"; `S/purchase/po/po.schema.test.ts` → "AC6: refuses amount 0, a negative amount, more than 2 decimals, and a non-number" |
| BB10 | AC6 | boundary | A number at or above 1e13 | Refused as a number; accepted as a decimal string | As expected | PASS | `S/purchase/po/po.schema.test.ts` → "accepts a payment create body and a string amount with 2 decimals" (9999999999999.99 as a number accepted; 10000000000000 and 90071992547409.91 as numbers refused; "90071992547409.91" as a string accepted) |
| BB11 | AC7 | main | 600 paid; `Bayar Lunas` | Field fills 2.400; save closes every term; PO `PAID` | As expected | PASS | `W/.../record-payment-dialog.test.tsx` → "AC7: Bayar Lunas fills Nominal with the remaining payable"; `T/.../payment.service.test.ts` → "AC7: paying the whole remaining closes every term and the PO is PAID"; live L6 |
| BB12 | AC8 | main | Payments 600 then 1.400; cancel the 600 with a note | Term 1 paid 1.000; term 2 closes at 400; term 3 1.600; the row stays `Dibatalkan` with the note | As expected | PASS | `T/.../payment.service.test.ts` → "AC8: cancelling 600 reallocates 1.400 — term 1 paid 1.000, term 2 closes at 400, term 3 becomes 1.600; the row stays with its note"; `W/purchase/po/components/payment-history.test.tsx` → "PaymentHistory rows (AC8, AC13)"; live L5 |
| BB13 | AC9 | negative | Cancel without a note, blank, 501 characters | 422 at `note`; nothing changes | As expected | PASS | `T/.../payment.routes.test.ts` → "AC9: a missing, empty, blank, or 501-character note is 422 and nothing changes"; `W/purchase/po/components/cancel-payment-dialog.test.tsx` → "AC9: a missing note shows the field error and sends nothing"; live L4 |
| BB14 | AC10 | negative | Edit or delete a payment; call the old pay and unpay paths | 404 | As expected | PASS | `T/.../payment.routes.test.ts` → "AC10: no endpoint edits or deletes a payment (404), even for a system token", "AC10: the old pay and unpay paths are 404 (route removed), even for a system token" |
| BB15 | AC11 | negative | Pay or cancel on DRAFT, PENDING_APPROVAL, CANCELLED; cancel allowed on RECEIVED | 422 `VALIDATION_ERROR` with the status message; nothing stored; RECEIVED allowed | As expected | PASS | `T/.../payment.routes.test.ts` → "AC11: a DRAFT or CANCELLED PO is 422 VALIDATION_ERROR with the status message"; `T/.../payment.service.test.ts` → "AC11: DRAFT, PENDING_APPROVAL, and CANCELLED POs refuse a payment and store nothing", plus the cancel cases on DRAFT, PENDING_APPROVAL, CANCELLED (refused) and RECEIVED (allowed) added in be CODE r1 |
| BB16 | AC11 | screen | Non-payable PO | No `Catat Pembayaran`, no `Batalkan Pembayaran` | As expected | PASS | `W/.../po-payment-terms-card.test.tsx` → "POPaymentTermsCard Catat Pembayaran (AC11, AC12)"; `W/.../payment-history.test.tsx` → "PaymentHistory Batalkan Pembayaran (AC11, AC12)" |
| BB17 | AC12 | permission | Local pay key only; pay an import PO | 403; nothing stored; buttons hidden | As expected | PASS | `T/.../payment.routes.test.ts` → "AC12 and AB4: a payer with only the local pay key gets 403 on an import PO and nothing is stored"; `W/.../po-payment-terms-card.test.tsx` (AC12) |
| BB18 | AC12 | permission | No session | 401 per route | As expected | PASS | `T/.../payment.routes.test.ts` (401 case per route, describe of each route) |
| BB19 | AC13 | main | Migration: term 1 `PAID` 1.000, term 2 `UNPAID` 1.000 | One LEGACY payment pinned to term 1 with the old actor and time; PO stays `PARTIALLY_PAID` | As expected | PASS | `T/migration/po-payment-ledger.migration.test.ts` → "AC13: PAID term 1 and UNPAID term 2 give one LEGACY payment pinned to term 1; the PO stays PARTIALLY_PAID" |
| BB20 | AC13 | boundary | Migration: out-of-order paid term; zero-amount terms | Term 2 stays paid and pinned; `UNPAID` 0 and `PAID` 0 terms migrate, the `PAID` 0 term gets no payment | As expected | PASS | `T/migration/po-payment-ledger.migration.test.ts` (out-of-order and zero-amount cases, L527) |
| BB21 | AC13 | screen | Legacy PO detail | History rows show `Termin n` | As expected | PASS | `W/.../payment-history.test.tsx` → "PaymentHistory rows (AC8, AC13)"; live L7 |
| BB22 | AC14 | main | USD rate 15.555,55; terms 100 / 100; pay 60 | Term 1 60,00 (IDR 933.333,00); term 2 140,00 (IDR 2.177.777,00); IDR total kept | As expected | PASS | `T/.../payment.service.test.ts` → "AC14: a USD PO at 15.555,55 keeps the IDR total; term 1 closes at 60,00 (933.333,00) and term 2 becomes 140,00 (2.177.777,00)"; `S/.../payment-allocation.test.ts` → AC14 |
| BB23 | AC15 | negative | Term closed at 600; amend its amount | Refused `PAID_PAYMENT_TERM_AMOUNT_LOCKED`; the amend dialog locks the term | As expected | PASS | `T/.../payment.service.test.ts` → "AC15: a term closed at 600 refuses an amount change with PAID_PAYMENT_TERM_AMOUNT_LOCKED"; `W/purchase/po/components/po-payment-terms.test.tsx` → "AmendPaymentTerms locked terms (AC15)"; `W/purchase/po/amend-form.test.ts` → "amendStateFromDetail term locks (AC15, BR13)" |
| BB24 | AB1 | abuse | Body with term amounts, a term state, or an IDR amount | 422; nothing stored | As expected | PASS | `T/.../payment.routes.test.ts` → "AB1: a client that sends term amounts, a term state, or an IDR amount is 422 and stores nothing"; `S/.../po.schema.test.ts` → AB1 |
| BB25 | AB2 | abuse | Same key and payload twice, in parallel; same key with another payload | One payment; replay 201 with the current detail; other payload 409 | As expected | PASS | `T/.../payment.service.test.ts` → "recordPurchaseOrderPayment — idempotency (AB2, S11)"; `W/.../record-payment-dialog.key.test.tsx` → "RecordPaymentDialog idempotency key (FS10, AB2)" |
| BB26 | AB3 | abuse | Two payments of 2.000 on 3.000; ten parallel payments of 1.000 | One succeeds; total never above the payable | As expected | PASS | `T/purchase/po/payment/payment.race.test.ts` → the three AB3 cases |
| BB27 | AB5 | abuse | Cancel racing a new payment | Serialized on the PO lock; final terms equal a sequential run | As expected | PASS | `T/.../payment.race.test.ts` → the two AB5 cases |
| BB28 | ui.md | state | Empty history; uncertain outcome; refresh failure after a save | "Belum ada pembayaran."; DS-M07 text with `Kirim Ulang` and the close question; page notice | As expected | PASS | `W/.../payment-history.test.tsx` → "shows the empty text when no payment exists, and nothing while the ledger is not loaded"; `W/purchase/po/use.po.test.tsx` → "a rejected resend keeps the uncertain state, the key, and the payload (FS12)", "a resend refused with PURCHASE_ORDER_INVALID_STATUS keeps the uncertain state (FS12)"; `W/.../record-payment-dialog.key.test.tsx` → "RecordPaymentDialog idempotency key (FS10, AB2)" |
| BB29 | AC1b | boundary | Pay with `paid_on` the day before the PO creation day; then the creation day; a PO dated next month pays today | 422 at `paid_on`, nothing stored; the creation day and today accepted | As expected | PASS | `T/purchase/po/payment/payment.service.test.ts` → "AC1b: a payment dated before the Jakarta day the PO was created is 422 at paid_on and nothing is stored; the creation day itself is accepted"; `T/.../payment.routes.test.ts` → "AC1b: 422 at paid_on for a date before the PO was created, and nothing is stored"; `W/.../record-payment-dialog.test.tsx` → "A12: a PO dated next month still accepts today (the bound is the creation day, not po_date)", "a day before the PO creation day cannot be picked; the creation day itself can"; live R3 |
| BB30 | AC3b | abuse | Direct SQL on a term total of 3.000: 3.000,01 (boundary); 3.000 + 3.000; exactly 3.000; two transactions in parallel | 3.000,01 and 6.000 refused at commit; 3.000 commits; B waits on A, then fails | As expected | PASS | `T/migration/po-payment-guard.migration.test.ts` → "accepts payments in parts that add up to the term total, and refuses one cent above it", "AC3b: two active payments of 3.000 on a term total of 3.000 fail at commit and leave nothing behind", "accepts active payments that add up to the term total", "serializes two transactions of one PO: B waits on A's PO row lock, then B is refused"; `T/.../payment.service.test.ts` → "T02: mapPaymentGuardError maps the commit check_violation shapes of Prisma to 409 PAYMENT_TOTAL_EXCEEDED" |
| BB31 | AC8b | abuse | Cancel resent with the same key and note; another note; parallel same key; no key | 200 with the detail and one activity row; 409 `IDEMPOTENCY_CONFLICT`; one cancel; 422 | As expected | PASS | `T/.../payment.routes.test.ts` → "AC8b: a resend with the same key answers 200 with the detail and writes one activity row; another note is 409 IDEMPOTENCY_CONFLICT", "AC8b: a body without idempotency_key is 422 and nothing changes"; `T/purchase/po/payment/payment.race.test.ts` → "AC8b: parallel cancels with one key and one payload write one cancel; the others replay it"; `W/purchase/po/components/cancel-payment-dialog.key.test.tsx` → "Kirim Ulang sends the same key and body; a new open gets a new key" |
| BB32 | AC15b | negative | Amend drawer: payable below the paid total; a zero term; invalid then valid | Message, no negative amount, nothing sent; after valid the message clears and one save goes | As expected | PASS | `W/purchase/po/components/amend-drawer.terms-guard.test.tsx` → "a payable below the paid total shows the message under Termin Pembayaran and sends nothing", "a payable below the paid total shows no negative amount or percent for the absorbing term", "a zero last unpaid term shows its own message and sends nothing", "an earlier unpaid term set to 0 shows the term message and sends nothing", "invalid, then valid: the message clears and one save sends the valid payload"; live S2 A1, A2 |
| BB33 | BR2, BR10 (record order) | main | Term 1 closed by a payment recorded first; a later recorded payment with an older `paid_on` | Term 1 stays closed; the new payment goes to term 2 | As expected | PASS | `S/purchase/po/payment/payment-allocation.test.ts` → "keeps term 1 closed when a payment recorded later has an older paid_on (record order, not paid_on order)"; live S2 B2 |
| BB34 | FE F3 | main | Record with a document; `first_term_slug` null | Upload to `recorded_payment.first_term_slug`; null uploads nothing and says why; replay returns the stored value | As expected | PASS | `W/.../record-payment-dialog.test.tsx` → "F3: uploads to recorded_payment.first_term_slug, not to a term found by diffing", "F3: a null first_term_slug uploads nothing and says why; the saved state stays"; `T/.../payment.service.test.ts` (record, cancel, replay keeps first_term_slug) |

## Live browser QA (2026-12-11)

PO A = `PO-202611-0007` (IDR; plan 715.954.412,80 / 894.943.016,00 / 178.988.603,20; total 1.789.886.032,00). PO B =
`POI20260319001` (USD, rate 17.020; two LEGACY payments from the backfill). The card shows IDR amounts in whole rupiah with the
existing `formatCurrencyAmount` (unchanged by this branch); the expected values below are the exact amounts. Full log:
`.design-board/qa/termin-tracking-s1/live-qa-report.md`, screenshots in `.design-board/qa/termin-tracking-s1/shots/`
(not committed).

| ID | AC | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|
| L1 | AC3 (and the BR1 date rule of BB3) | PO A: `Catat Pembayaran`, 500.000.000, try tomorrow; then 10 Des 2026; save | A future date is refused; after save term 1 closes at 500.000.000 with `Rencana`, term 2 1.110.897.428,80 `Disesuaikan`, Sisa 1.289.886.032 | The date picker disables every day after today, so no future date can be sent (the server refusal is BB3). Toast "Pembayaran dicatat"; term 1 Rp500.000.000 `Lunas`, `Rencana Rp715.954.413`, `Disesuaikan`; term 2 Rp1.110.897.429 `Disesuaikan`; term 3 Rp178.988.603; Sisa Rp1.289.886.032; one `AKTIF` row | PASS | `shots/L1-01-dialog-date-10dec.png`, `shots/L1-02-after-save.png` |
| L2 | AC1, AC4 | PO A: 1.200.000.000, 11 Des 2026; preview; save | Preview: term 2 1.110.897.428,80 → Lunas, term 3 89.102.571,20 → Dibayar Sebagian, sisa 89.886.032; after save the same; Sisa 89.886.032 | Preview "Termin 2 Rp1.110.897.429 → Lunas", "Termin 3 Rp89.102.571 → Dibayar Sebagian, sisa Rp89.886.032"; saved state equal; two `AKTIF` rows | PASS | `shots/L2-01-preview.png`, `shots/L2-02-after-save.png` |
| L3 | AC5 | PO A: 89.886.032,01 | Error at `Nominal` with the remaining 89.886.032,00; nothing saved | "Nominal melebihi sisa pembayaran PO (89.886.032,00)"; `Batal` closed the dialog; nothing saved | PASS | `shots/L3-01-error.png`, `shots/L3-02-closed.png` |
| L4 | AC9 | PO A: cancel the 500.000.000 row without a note | Error at `Catatan`; nothing changes | "Catatan pembatalan pembayaran wajib diisi" | PASS | `shots/L4-01-cancel-dialog.png`, `shots/L4-02-error.png` |
| L5 | AC8 | PO A: cancel the same row with "Salah nominal" | Term 1 715.954.412,80 `Lunas`; term 2 closes at 484.045.587,20; term 3 589.886.032,00; the row `Dibatalkan` with the note; Sisa 589.886.032 | Toast "Pembayaran dibatalkan"; row struck through `DIBATALKAN`, "Dibatalkan oleh … : Salah nominal"; term 3 Rp589.886.032 with `Rencana Rp178.988.603`; Sisa Rp589.886.032 | PASS | `shots/L5-01-after-cancel.png` |
| L6 | AC7 | PO A: `Bayar Lunas`; save | Field 589.886.032,00; every term `Lunas`; Sisa 0; no `Catat Pembayaran`; PO header paid | Field filled with the remaining; all terms `Lunas`; Sisa Rp0; button gone; header badge `LUNAS` | PASS | `shots/L6-01-full-dialog.png`, `shots/L6-02-after-save.png` |
| L7 | AC13 | PO B: open the detail | Two history rows `Termin 1` 2.283,00 and `Termin 2` 200,00 with IDR; term 3 5.397,00 `Belum Dibayar` | Runner read both rows ($2.283,00, $200,00 with Rp) and term 3 $5.397,00 `Belum Dibayar`. The screenshot shows only the page header, so the orchestrator checked the same detail through the QA API: two `LEGACY` payments with `term_index` 1 and 2, `amount_idr` 38.856.660 and 3.404.000, summary paid 2.483, remaining 5.397 | PASS | `shots/L7-01-legacy.png`; QA API read of `GET /api/app/purchase/po/legacy-po-poi20260319001` |

Observations (not findings): the card rounds IDR to whole rupiah through the existing formatter, while the AC5 message shows two
decimals as AC5 specifies. The browser console was not readable through the CLI; no visible error appeared in any step.

### Live discount run (2026-12-11, before Amendment 1)

Full log: `.design-board/qa/termin-tracking-s1/live-qa-discount-report.md` (not committed).

| ID | AC | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|
| D1.1 | BR13, po-discount | PO-202611-0002: amend adds Diskon 1.300.000 | Payable 40.000.000; term 2 absorbs 27.610.000; Total Termin = Tagihan | As expected | PASS | `shots/D1-03-after-save.png` |
| D1.2 | AC7 | `Bayar Lunas` | Field 40.000.000; every term `Lunas`; header `LUNAS` | As expected | PASS | `shots/D1-04-dialog-lunas.png`, `shots/D1-05-after-pay.png` |
| D2.1 | AC3 | PO-202611-0011: pay 100.000.000 | Term 1 closes at 100.000.000; term 2 398.857.532 | As expected | PASS | `shots/D2-03-after-pay.png` |
| D2.2 | BR13 | Amend: Diskon 50.000.000 | Payable 443.357.532 (PPN follows); term 1 stays locked; term 2 343.357.532 | As expected | PASS | `shots/D2-05-after-discount.png` |
| D2.3 | AC7 | `Bayar Lunas` | Field 343.357.532 | As expected | PASS | `shots/D2-06-dialog-bayar-lunas.png` |
| D3 | BR13 | Amend: Diskon 450.000.000 | Refused (payable below the paid total) | Server refused; the drawer showed a negative term → finding Q1 (QA P1), fixed in Amendment 1 | PASS (refusal) | `shots/D3-01-drawer-450jt.png`, `shots/D3-03-refused.png` |

### Live reruns after Amendment 1 (2026-12-11)

Full logs: `.design-board/qa/termin-tracking-s1/live-qa-rerun-report.md`, `live-qa-rerun2-report.md` (not committed).

| ID | AC | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|
| R1 | AC15b | PO-202611-0011: amend Diskon 360.000.000 | Message; no negative term; nothing sent | Message shown; nothing sent; term 2 still showed "Rp-742.468" → Q2 | FAIL → fixed `56d76e9b4` | `live-qa-rerun-report.md` |
| R2 | AC15b | Invalid, then valid Diskon | Message clears; a valid save works | The message stayed after the value turned valid → Q3 | FAIL → fixed `56d76e9b4` | `live-qa-rerun-report.md` |
| R3 | AC1b | Picker around the creation day (7 Nov 2026) and today; pay 1.000.000 on 7 Nov | 6 Nov disabled; 7 Nov allowed; future disabled; saved | As expected | PASS | `live-qa-rerun-report.md` |
| R4 | AC8b | Cancel the 1.000.000 row with a note | `Dibatalkan` with the note; Sisa back | As expected | PASS | `live-qa-rerun-report.md` |
| R5 | AC7 | `Bayar Lunas` 343.357.532 | Every term `Lunas`; Sisa 0 | As expected | PASS | `live-qa-rerun-report.md` |
| S2-A0 | AC1 | PO-202611-0006 (USD): pay 1.000 | Term 1 closes at 1.000 | As expected | PASS | `live-qa-rerun2-report.md` |
| S2-A1 | AC15b | Diskon 4.000 (payable below 1.000) | Message; open term "-"; nothing sent | As expected; the locked term showed "246,91% dari total PO" → Q4 | PASS → Q4 fixed `307108d3d` | `live-qa-rerun2-report.md` |
| S2-A2 | AC15b | Diskon 10 | Message clears; one PATCH; Total Termin = Tagihan 4.395 | As expected | PASS | `live-qa-rerun2-report.md` |
| S2-B1 | AC1 | PO-202611-0003 (CNY): pay term 1 (6.210) | Term 1 `Lunas` | As expected | PASS | `live-qa-rerun2-report.md` |
| S2-B2 | BR2, BR10 | Pay 100 dated 5 Nov (older than B1) | Term 1 stays `Lunas` 6.210; 100 goes to term 2 | As expected | PASS | `live-qa-rerun2-report.md` |
| S2-B3 | AC8 | Cancel B1 | 100 closes term 1 (`Disesuaikan`, `Rencana 6.210`); term 2 20.600 | As expected | PASS | `live-qa-rerun2-report.md` |

## White box

| ID | BR / AB | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/purchase/po/payment-term/payment-term.service.ts` (`recordPurchaseOrderPayment`) | amount > 0, 2 decimals, `paid_on` Jakarta day, note optional | BB1, BB3, BB9; `T/.../payment.service.test.ts` → "BE-SEC-02: a paid_on with a time part is stored as its Asia/Jakarta business day" | PASS | |
| WB2 | BR2, BR5–BR7 | `packages/shared/src/purchase/po/payment/payment-allocation.ts` | earliest open term; overpay continues; underpay closes and moves; last term stays open | BB1, BB4, BB5, BB7 (shared and service tests) | PASS | |
| WB3 | BR3 | `payment-term.service.ts` (remaining check under the PO lock) | above remaining → 422 at `amount`; equal → allowed | BB8, BB11, BB26 | PASS | |
| WB4 | BR4 | `apps/web/src/features/purchase/po/components/payment/record-payment-dialog.tsx` (`Bayar Lunas`) | fills the remaining; save closes every term | BB11 | PASS | |
| WB5 | BR8 | `payment-allocation.ts` (IDR step) | closed term `round2(amount × rate)`; next term takes the IDR difference | BB22 | PASS | BigInt cents, no float (R013) |
| WB6 | BR9 | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts` (`paymentStatusByAmount`, `reallocatePurchaseOrderTerms`) | 0 → `UNPAID`; between → `PARTIALLY_PAID`; equal → `PAID` | BB1, BB7, BB11, BB19 | PASS | the old count rule is removed |
| WB7 | BR10 | `payment-term.service.ts` (`cancelPurchaseOrderPayment`) | note required; conditional update; reallocation; 409 when already cancelled | BB12, BB13, BB14, BB27 | PASS | |
| WB8 | BR11 | `payment-term.route.ts` + service category check | `requireAnyPerm` pay keys; category key in the service; payable statuses | BB15–BB18 | PASS | |
| WB9 | BR12 | `apps/api/prisma/migrations/20261211120000_po_payment_ledger/migration.sql` | backfill; LEGACY pin; CHECKs accept every old row | BB19, BB20 | PASS | dev clone: 103 LEGACY payments |
| WB10 | BR13 | `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts:51-58`, `amend.service.ts:419-420` | paid term locked in amount, date, position (A9); pinned terms kept; re-base then reallocate | BB23 | PASS | |
| WB11 | AB1 | `packages/shared/src/purchase/po/po.schema.ts` (strict payment schemas) | unknown fields refused | BB24 | PASS | |
| WB12 | AB2 | `payment-term.service.ts` (key + request hash + unique index) | replay, other payload 409, parallel | BB25 | PASS | |
| WB13 | AB3, AB5 | PO row lock + version check | serialized writes | BB26, BB27 | PASS | held-lock tests |
| WB14 | BR1, A12 | `payment-term.service.ts` (`recordPurchaseOrderPayment` paid_on bounds), `apps/web/src/features/purchase/po/payment-form.schema.ts` | before the PO creation day → 422; creation day and today accepted; picker min | BB29 | PASS | Amendment 1; bound changed from the PO date in CODE review A1 fe r1 |
| WB15 | BR3, D13 | `apps/api/prisma/migrations/20261211150000_po_payment_guard/migration.sql` (deferred trigger with the PO row lock); `mapPaymentGuardError` | over the term total → commit refused → 409 `PAYMENT_TOTAL_EXCEEDED` | BB30 | PASS | race proven by `pg_blocking_pids` |
| WB16 | BR10, S11 | `cancelPurchaseOrderPayment` (cancel key + hash in the conditional write) | replay 200 without a write; other note 409; parallel one cancel | BB31 | PASS | |
| WB17 | BR13, A13 | `apps/web/src/features/purchase/po/po-amend-calc.ts` (`summarizeAmendTerms`), `amend-drawer.tsx`, `amend-payment-terms.tsx` | payable below paid → message, "-" amounts and percents, no request; invalid → valid clears | BB32; live S2-A1, S2-A2 | PASS | Q2–Q4 fixed |
| WB18 | BR2, BR10 | `packages/shared/src/purchase/po/payment/payment-allocation.ts` (`compareManual`) | record order (`created_at`, `id`); a preview payment last | BB33; live S2-B2 | PASS | user decision, live QA P4 |
| WB19 | S11, FE F3 | `purchase_order_payments.first_term_slug` (migration `20261211180000_po_payment_first_term`), `recorded_payment` | stored at create; replay returns it after a cancel | BB34 | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-11-termin-tracking-s1-be-security.md` | 0 (BE-SEC-02 fixed; 01, 03, 04 low, risk accepted) | PASS |
| fe | `docs/reviews/2026-12-11-termin-tracking-s1-fe-security.md` | 0 (F1, F2 fixed; F3 rejected with evidence) | PASS |

`bun run check:security -- --base <merge-base> --head HEAD`: `security-quality: PASS` on the O7 baseline (`d4fe55b89`).

CODE review (another model family): `codex:gpt-6-luna` medium. Track fe: round 3 APPROVED
(`docs/reviews/2026-12-11-termin-tracking-code-fe-r3.md`). Track be: round 2 APPROVED
(`docs/reviews/2026-12-11-termin-tracking-code-be-r2.md`). Whole branch: round 3 APPROVED at `21ecaee1b`
(`docs/reviews/2026-12-11-termin-tracking-code-branch-r3.md`).

## Findings

No finding from the black box, the white box, or the live run. The review loops found and fixed their own findings (CODE fe r1–r3,
be r1–r2, branch r1–r3; security BE-SEC-02, FE F1 and F2); their records are in `docs/reviews/`.

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | D3 (live discount) | The amend drawer showed a negative open term as a normal value (pre-existing po-discount drawer); the user asked to fix it here | FE | fixed in `46bc8a1ab` (guard), `56d76e9b4`, `307108d3d` |
| Q2 | medium | R1 | The negative term amount and percent still rendered while the payable was below the paid total | FE | fixed in `56d76e9b4`; live S2-A1 PASS |
| Q3 | high | R2 | The payable message stayed after the value turned valid (a stale form error copied at submit) | FE | fixed in `56d76e9b4`; live S2-A2 PASS |
| Q4 | low | S2-A1 | The locked term showed "246,91% dari total PO" while the payable was invalid | FE | fixed in `307108d3d` |
| Q5 | product decision | R3 (P4) | A later recorded payment with an older `paid_on` re-flowed a closed term | ARC | user decision: record order; fixed in `87b57f891`; live S2-B2 PASS |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael, 2026-12-11 (QA holder; the QA final review round follows on the report commit).
