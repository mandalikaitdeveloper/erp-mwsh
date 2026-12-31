# QA: Purchase Payment month filter

Date: 2026-12-31 · Branch: `feature/purchase-payment-month-filter` · Plan: [2026-12-31-purchase-payment-month-filter](../plans/2026-12-31-purchase-payment-month-filter.md)
Modules: [purchase/payment](../modules/purchase/payment/README.md)
Head commit: `58746f819` · Team mode: team · QA holder: Kujangga
Result: PASS · Sign-off: Kujangga, 2026-12-31

## Environment

- API: `localhost:3271` · Web: `localhost:3272` (Vite dev) · Database: `flamboyan_paymonth_dev`, a local clone of the production copy (never the production database)
- Accounts per role: all categories → `qa-full`; category Lokal → `qa-local`; no payment permission → `qa-none` (local clone only)
- Tools: Chromium (Playwright 1.66.1), `fetch`, and an SQL oracle that is written apart from the service
- Evidence folder: `.design-board/qa/purchase-payment-month-filter/` (gitignored). `api.ts` and `ui.ts` hold one saved assertion per case.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC37, AC38 | main | `GET /summary`, `/terms`, and `/terms?invoice=all` for each month 2026-08 to 2027-01, `set=open` and `set=all`; compare with an SQL oracle | value, paid, and outstanding, per currency and in IDR, equal the SQL sums of the month; both lists have the SQL row count, and every row is due in that month | 12 of 12 month and set pairs equal; the amounts stay in the local result file | PASS | `api-result.json` BB1-open, BB1-all |
| BB2 | AC39 | main | `GET /summary` and `/terms` without a month | value, paid, and outstanding, per currency and in IDR, equal the SQL sums of the PO; the list row count equals the terms plus the PO without terms | 111 open PO, 195 rows; 141 PO, 261 rows | PASS | BB2-open, BB2-all |
| BB3 | AC40 | boundary | search one PO without terms in each month, then without a month | no row, and all six cards empty, in a month; the row and its Total Purchase Value are back without one | 0 in 6 months; back as `NOT_SCHEDULED` | PASS | BB3 |
| BB4 | AC41 | main | `GET /payments?set=all&paid_month=` for 6 months | the total equals the SQL count; every `paid_on` is in the month | 16, 11, 24, 0, 2, 0 payments | PASS | BB4 |
| BB5 | AC43 | negative | month `2026-13` or `1999-12` on each read; a month on a read that does not use it | 400 | 8 of 8 answer 400 | PASS | BB5 |
| BB6 | AC43 | boundary | `2000-01` and `2100-12` | 200 | 3 of 3 answer 200 | PASS | BB6 |
| BB7 | AC37, AC41 | permission | no token; a role without `purchase:payment:read` | 401; 403 | 401, 403, 403 | PASS | BB7 |
| BB8 | AC37 | permission | a role with only the category Lokal, December 2026 | only Lokal terms | 11 of 40 terms, all Lokal | PASS | BB8 |
| BB10 | AC39 | main | open `/purchase/payment` at 1440 px | picker "Semua bulan"; no read has a month | as expected | PASS | `1440-all.png` |
| BB11 | AC37, AC38, AC40 | main | pick November 2026 | URL, `/summary`, and `/terms` have the month; the cards change; the note is visible | equal to the BB1 sum of the month | PASS | `1440-november.png` |
| BB12 | AC37 | main | reload the page | same month; all six cards equal | as expected | PASS | `ui-result.json` |
| BB13 | AC37 | main | open `Monitoring Invoice` | the month and all six cards stay | as expected | PASS | `ui-result.json` |
| BB14 | AC41 | main | pick October 2026 on `Riwayat Pembayaran` | all six cards equal the all-months cards; the note names "bulan bayar" | as expected | PASS | `1440-paid-month.png` |
| BB24 | AC41 | main | read the paid days of that list | every day is in October 2026 | 19 rows, all October | PASS | `ui-result.json` |
| BB15 | AC39, AC41 | main | remove the chip | no month | as expected | PASS | `ui-result.json` |
| BB16 | AC42 | main | month November 2026, then the forecast period 1–7 | tab `Termin`, `due_from` day 1 and `due_to` day 7 of one month, no status, no month | 2026-12-01 to 2026-12-07, picker "Semua bulan" | PASS | `ui-result.json` |
| BB17 | AC44 | main | that range, open the panel, change `Kategori` to Impor in the draft, pick November 2026 | the panel closes; the range is gone; the category is not applied; only the month applies | as expected; draft "Impor", URL with `due_month` only | PASS | `ui-result.json` |
| BB23 | AC37 | main | pick November 2027, press Back, open the picker | month and shown year are 2026; the focus stays on the control after a pick | as expected | PASS | `ui-result.json` |
| BB18 | AC45 | negative | open the URL with `due_month=1999-12` | picker "Semua bulan"; no read has the month | as expected | PASS | `ui-result.json` |
| BB19 | AC38 | boundary | empty state: January 2099 | "Tidak ada termin yang cocok dengan filter." and Rp0 in all six cards | as expected | PASS | `1440-empty.png` |
| BB25 | AC38 | state | loading state: a slow `/summary` | card skeletons, then all six November cards; the picker stays | as expected | PASS | `ui-result.json` |
| BB20 | AC38 | state | error state: `/summary` answers 500 | "Ringkasan pembayaran gagal dimuat."; the picker stays | as expected | PASS | `ui-result.json` |
| BB21 | AC37 | main | 390 px and 1440 px | no horizontal overflow; the control is at least 44 px high on a phone | overflow 0; 44 px | PASS | `390-november.png` |
| BB22 | AC37 | permission | a role without `purchase:payment:read` opens the page | "Akses Ditolak", no picker | as expected | PASS | `ui-result.json` |

The exact amounts of AC38 and AC41 (PO-M) are service tests, because the production copy has no PO-M.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR25 | `payment.service.ts:302` | month set and not set; first and last day | `payment.service.test.ts` → "AC37: a due month lists only the terms due in it, from its first to its last day" | PASS |  |
| WB2 | BR25 | `payment.service.ts:302` | month with the invoice filter | `payment.service.test.ts` → "AC37: Monitoring Invoice (invoice filter) uses the same due month" | PASS |  |
| WB3 | BR25, AC43 | `payment.schema.ts:33` | format, 2000 and 2100 bounds | `payment.schema.test.ts` → "month filters: due_month on summary and terms, paid_month on payments, each optional and YYYY-MM (BR25, BR28)" | PASS |  |
| WB4 | BR26 | `payment.service.ts:247` | PO totals without a month, term totals with one | `payment.service.test.ts` → "AC38, AC39: the totals count the terms of the month, and every PO amount without a month" | PASS |  |
| WB5 | BR26 | `payment.service.ts:247` | status cards, two currencies, locked rate | `payment.service.test.ts` → "BR26: the three status cards count only the terms of the month, per currency and at the locked rate" | PASS |  |
| WB6 | BR26 | `payment.service.ts:247` | month without terms | `payment.service.test.ts` → "BR26: a month without terms gives empty cards, and a currency without a term in the month has no line" | PASS |  |
| WB7 | BR27 | `payment.service.ts:188` | a fact without a due date | `payment.service.test.ts` → "AC40: a PO without terms is out of every month and back without one" | PASS |  |
| WB8 | BR27 | `payment-filters.tsx:299` | the note | `payment-filters.test.tsx` → "AC39, AC40: no month shows Semua bulan; a month shows its chip and the note about PO without terms" | PASS |  |
| WB9 | BR28 | `payment.service.ts:373` | empty fragment and month range; rows and total | `payment.service.test.ts` → "AC41: a paid month lists the payments of that month by paid_on, with the matching total" | PASS | one bound parameter, `Prisma.sql` |
| WB10 | BR28 | `payment-page.tsx:64` | the paid month never reaches the cards | `payment-page.test.tsx` → "AC41: the paid month reaches the payment list only" | PASS |  |
| WB11 | BR29 | `payment-search.ts:105` | month and range in one link | `payment-search.test.ts` → "a due month wins over a due range in one link (BR29)" | PASS |  |
| WB12 | BR29 | `payment-filters.tsx:153` | a month clears the range and the draft | `payment-page.test.tsx` → "AC44: a month choice closes the open filter panel, clears the range, and drops the draft" | PASS |  |
| WB17 | BR29 | `payment-filters.tsx:257` | a changed category draft; the active month again | `payment-page.test.tsx` → "AC44: a category changed in the draft is not applied by the month choice" | PASS | also "AC44: picking the active month again also closes the panel and drops the draft" |
| WB13 | BR29 | `payment-page.tsx:49` | a range clears the month | `payment-page.test.tsx` → "AC42: a forecast period opens the terms with that range and no month" | PASS |  |
| WB14 | BR25, AC45 | `payment-search.ts:93` | a bad month is dropped | `payment-search.test.ts` → "AC45: drops a month outside 2000-2100 or malformed, so no read sends it" | PASS |  |
| WB15 | BR25 | `payment.service.ts:302` | category scope (S05) | `payment.service.test.ts` → "a month never widens the category scope (S05, BR17)" | PASS |  |
| WB16 | BR26 | `payment.service.ts:242` | constant statement count (D09) | `payment.service.test.ts` → "every read sends as many statements for 40 PO as for 3 PO" | PASS | three month reads added |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-31-purchase-payment-month-filter-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-12-31-purchase-payment-month-filter-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6.1-sol`, branch round 1, verdict APPROVED, record
`docs/reviews/2026-12-31-purchase-payment-month-filter-code-branch-r1.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | CODE branch review F1 | The Postman text of the payment list named only active payments | ARC | fixed in `ccfa74855` |
| Q2 | medium | QA final review r1, F1 | BB17 claimed a UI test for the category draft of AC44 that did not exist | FE, QA | fixed in `58746f819`: a UI test and a browser case |
| Q3 | medium | QA final review r2, F3 | Nine black box rows had assertions that covered only a part of the Expected cell (L379) | QA | fixed: every clause has an assertion; both harnesses ran again, all PASS |

## Outside this branch

The full API suite is **not green**: 15,464 pass, 1 fail. The failing test is
`apps/api/src/test/warehouse/stock-opname/item-opname.start.test.ts` → "keeps the date rule and the PJ rule of BR7".
It uses the fixed day `2026-12-31` as a future day (line 134), so it fails from 2026-12-31 on.
The test and the stock opname module are equal to `staging` at `a18225ca5`. This branch does not change them.
The fix needs its own job. Until then, CI of every branch from `staging` is red on this test.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding of this branch is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA final review: APPROVED at `d3080bbe5` (`docs/reviews/2026-12-31-purchase-payment-month-filter-qa-final-r3.md`).
QA sign-off: Kujangga, 2026-12-31 ("oke jalankan", the answer to "Black box OK?").
