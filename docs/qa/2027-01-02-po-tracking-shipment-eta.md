# QA: PO Tracking ETA per shipment

Date: 2027-01-02 · Branch: `feature/po-tracking-shipment-eta` · Plan: [2027-01-02-po-tracking-shipment-eta](../plans/2027-01-02-po-tracking-shipment-eta.md)
Modules: [purchase/shipment-eta-list](../modules/purchase/shipment-eta-list/README.md)
Head commit: `552c37406` (last code commit `1e28a3bac`) · Team mode: team · QA holder: mikaeladityan.99
Result: PASS · Sign-off: mikaeladityan.99, 2027-01-02

## Environment

- API: `localhost:3393` · Web after: `localhost:3394` (Vite dev, branch code) · Web before: `localhost:3395` (Vite dev, staging `4852d367f`, same API)
- Database: `flamboyan_pse_qa`, `REDIS_DB` 12. It is a local clone of the development database, never the production database.
- Accounts per role: Purchasing reader and writer → the `dev` role account of the clone. QA added `purchase:tracking:read`, `purchase:tracking:write`, and the three PO category read keys to that role in the clone only.
- Tools: Orca browser (Chromium). A Haiku QA agent drove it for the first pass; the orchestrator checked the screenshots and reran the open points. curl for the API cases.
- Evidence folder: `.design-board/qa/po-tracking-shipment-eta/` (gitignored). Before and after pairs for the PR: `~/Desktop/po-tracking-shipment-eta-pr/` (outside the repository).

### Fixtures

The clone had 0 shipments, and every PO line was an old line without `item_id` (tracking hides such a PO, tracking BR3). In the clone only, QA:

1. Linked the lines of 8 sample POs to RM items of the item master (`item_id`, `item_type`, `unit_id`, ratio 1/1).
2. Inserted shipments with items (entry time = `created_at`):
   - PO-202611-0009: 1 shipment (40 %, ETA 20/12/2026, not arrived); PO ETA 06/11/2026.
   - PO-202611-0013: shipment 1 ETA 05/01/2027; shipment 2 entered later, ETA 21/12/2026, arrived 22/12/2026; 60 % shipped.
   - PO-202610-0005: 3 shipments (2 arrived), 60 % shipped; PO ETA 26/10/2026.
   - PO-202610-0003: 8 shipments (4 arrived), 80 % shipped.
   - PO-202611-0002: 2 shipments, 100 % shipped, no PO ETA.
   - PO-202610-0004 (`RECEIVED`): 2 arrived shipments.
   - PO-202611-0015: 1 shipment without a ship date and without an ETA; no PO ETA.
3. Set `expected_delivery_date` 20/01/2027 on PO-202611-0014 (no shipment).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1, BR1 | main | Open `/purchase/tracking` (tab `PO Terbuka`) | Headers `ETA 1`, `ETA 2`, `ETA 3`; no `ETA Terbaru` | As expected | PASS | after-list-desktop.png |
| BB2 | AC1 | main | Search PO-202610-0004 on `Riwayat`, and PO-202611-0002 on `PO Terbuka` | An arrived shipment shows its ETA and `Tiba <date>`; a shipment not arrived shows its ETA; an unused column shows `-` | PO-202610-0004: `05/11/2026 Tiba 05/11/2026`, `08/11/2026 Tiba 09/11/2026`, `-`. PO-202611-0002: `28/12/2026`, `10/01/2027`, `-` | PASS | after-history.png, after-PO-202611-0002.png |
| BB3 | AC2, BR2 | main | Search PO-202611-0013 | Entry order: ETA 1 = 05/01/2027, ETA 2 = 21/12/2026 | `05/01/2027`; `21/12/2026 Tiba 22/12/2026` | PASS | after-PO-202611-0013.png |
| BB4 | AC3 | main | Search PO-202611-0009 | ETA 2 = PO ETA, muted, with `Belum dikirim`; ETA 3 `-` | ETA 2 `06/11/2026 Belum dikirim` in the muted style; ETA 3 `-` | PASS | after-PO-202611-0009.png |
| BB5 | AC4 | main | Search PO-202611-0014 (no shipment) | ETA 1 = `20/01/2027` with `Belum dikirim` | As expected; ETA 2 and ETA 3 `-` | PASS | after-PO-202611-0014.png |
| BB6 | AC5 | negative | Search PO-202611-0002 (everything shipped) | No cell shows `Belum dikirim` | No `Belum dikirim` | PASS | after-PO-202611-0002.png |
| BB7 | AC6 | boundary | Search PO-202610-0005 (3 shipments, 40 % not shipped) | ETA 3 = shipment 3 plus the line `Belum dikirim 26/10/2026` | ETA 3 `15/01/2027` and `Belum dikirim 26/10/2026` | PASS | after-PO-202610-0005.png |
| BB8 | AC7 | main | `Riwayat`, search PO-202610-0004 | ETA 1 and ETA 2 show ETA and `Tiba`, not `-`. Before: one `ETA` column with `-` | As expected; before showed `-` | PASS | desktop-history.png (PR pair), before-history.png |
| BB9 | AC8 | edge | Search PO-202611-0015 (shipment without a ship date, no PO ETA) | ETA 1 `ETA belum diisi`; ETA 2 `ETA belum diisi` with `Belum dikirim` | As expected | PASS | after-PO-202611-0015.png |
| BB10 | AC9, BR4 | boundary | Search PO-202610-0003 (8 shipments), click `+5 lainnya` | ETA 1–3 = shipments 1–3; `+5 lainnya` opens `/purchase/delivery/<PO slug>` | `27/11/2026 Tiba 28/11/2026`, `04/12/2026 Tiba 05/12/2026`, `11/12/2026 Tiba 12/12/2026 Belum dikirim 30/10/2026 +5 lainnya`; link opened `/purchase/delivery/po-89bf8a60-fb0` with `8 pengiriman` | PASS | after-8-shipments.png, after-more-link-target.png |
| BB11 | AC10, BR5 | main | `/purchase/delivery`, tab `Semua`, search PO-202610-0005 | `Kirim 1 dari 3`, `Kirim 2 dari 3`, `Kirim 3 dari 3` under the PO number. Before: no label | As expected | PASS | desktop-delivery.png (PR pair) |
| BB12 | AC10 | main | API `GET /deliveries?tab=all` | Each row has `shipment_no` and `shipment_count` over all shipments of its PO | PO-202610-0003 rows 1–8 of 8; PO-202611-0013 rows 1–2 of 2 | PASS | `.design-board/qa/po-tracking-shipment-eta/api-ac10-deliveries.json` |
| BB13 | AC11, BR6 | regression | Compare `PO Terbuka` of PO-202610-0003 on before and after | Cards, indicators, and `Terlambat 64 hari` equal | Cards `1/0/0/0/1/1/0` and indicators `Terlambat 64 hari`, `PL Belum Ada`, `Masalah Pengiriman` on both | PASS | desktop-open-list-8-shipments.png (PR pair) |
| BB14 | AC12 | permission | API test (no second account in the clone) | A reader without the import read gets no import row and no shipments | Covered by `tracking.shipment-etas.test.ts` → "AC12: a reader without the import read gets neither the import row nor its shipments"; live: no token → 401 | PASS | `apps/api/src/test/purchase/tracking/tracking.shipment-etas.test.ts` → "AC12: a reader without the import read gets neither the import row nor its shipments"; `.design-board/qa/po-tracking-shipment-eta/api-ac15-ac18.txt` (no token → 401) |
| BB15 | AC13 | main | PO-202611-0009 detail → `Ubah ETA`, 95 days, reason `QA lead time 95`, `Simpan` | Preview and ETA PO = PO date 10/11/2026 + 95 = 13/02/2027; history keeps the old ETA | Preview `ETA PO baru: 13/02/2027`; toast `ETA PO diubah.`; ETA PO `13 Feb 2027` | PASS | after-eta-95.png |
| BB16 | AC14 | main | PO-202611-0015 (no ETA row) → `Ubah ETA`, 60 days, no reason | ETA PO = 05/11/2026 + 60 = 04/01/2027; no reason needed | `ALASAN PERUBAHAN` not required; preview `04/01/2027`; toast `ETA PO diubah.`; ETA PO and first ETA `04 Jan 2027` | PASS | after-eta-sheet-empty.png, after-eta-saved.png |
| BB17 | AC15 | negative | UI: type -1; API: -1, 366, 12.5, `"95"` | Field message; API 422 at `lead_time_days`; nothing changes | UI `Lead time harus bilangan bulat 0–365 hari.`; API 422 with `Lead time minimal 0 hari`, `Lead time maksimal 365 hari`, `Lead time harus bilangan bulat`, `Lead time harus berupa angka`; ETA and version unchanged | PASS | after-eta-invalid.png; `.design-board/qa/po-tracking-shipment-eta/api-ac15-ac18.txt` (before and after: ETA 06/11/2026, version 1) |
| BB18 | AC16 | negative | PO-202611-0009 again, 95, reason `QA sama` | 422 `ETA sama dengan ETA PO saat ini`; sheet stays open | As expected | PASS | after-eta-same.png |
| BB19 | AC17, BR9 | main | Reopen `Ubah ETA` on PO-202611-0009 | Field opens with 95 | `95` | PASS | after-eta-same.png |
| BB20 | AC17 | edge | First open on PO-202611-0009 (stored PO ETA 06/11/2026 is before the PO date 10/11/2026) | Field empty (`po_eta_lead_days` null, api.md) | Empty | PASS | Haiku pass, step A5d |
| BB21 | AC18 | negative | API `PUT /:poSlug/eta` with `eta_date`, with and without `lead_time_days` | 422 | 422 both | PASS | `.design-board/qa/po-tracking-shipment-eta/api-ac15-ac18.txt` |
| BB22 | – | state | `Ubah ETA` sheet → `Batal` | Sheet closes | Dialog count 1 → 0 | PASS | orchestrator rerun |
| BB23 | AC1–AC10 | layout | 390 px: `PO Terbuka` PO-202610-0003 card and PO Delivery | Card shows ETA 1–3 with `Tiba`, `Belum dikirim`, `+5 lainnya`; PO Delivery readable | As expected | PASS | after-list-phone.png, after-delivery-phone.png, phone-390-open-list.png (PR pair) |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/web/src/features/purchase/tracking/components/tracking-open-list.tsx:116`, `tracking-history-list.tsx:83` | Three `ETA n` columns on both tabs | `tracking-open-list.test.tsx` → "AC35, BR1: the headers are the eighteen columns in order, with ETA 1 to ETA 3"; `tracking-history-list.test.tsx` → "AC7: two arrived shipments show their ETA and Tiba dates, and ETA 3 is -" | PASS | |
| WB2 | BR2 | `apps/api/src/modules/application/purchase/tracking/tracking-shipment-order.shared.ts:27` | `ROW_NUMBER() OVER (PARTITION BY po_id ORDER BY created_at, id)`; both orders of ETA | `tracking.shipment-etas.test.ts` → "AC2: shipment 2 keeps number 2 although its ETA is earlier; created_at decides, not the insert order" | PASS | |
| WB3 | BR3 | `apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts:208`, `:507` | open AND unshipped > 0 → entry; PO ETA null → `{ eta_date: null }`; closed or fully shipped → null | `apps/api/src/test/purchase/tracking/tracking.shipment-etas.test.ts` → "AC3: 6,000 of 10,000 shipped gives one shipment and the PO ETA"; "AC4: an Ordered PO without a shipment shows the PO ETA and no shipment; the revised PO ETA wins"; "AC5: every quantity shipped gives no unshipped entry"; "a PO without a PO ETA gives an unshipped entry with a null date; a planned shipment does not count as shipped"; "a cancelled PO with a quantity not shipped gives no unshipped entry" | PASS | CODE r1 F1 rejected on this branch |
| WB4 | BR3, BR4 | `apps/web/src/features/purchase/tracking/tracking-shipment-eta.ts:22` | first empty slot, extra line from 3 shipments, `moreCount` | `apps/web/src/test/purchase/tracking/tracking-shipment-eta.test.ts` → "AC3: the quantity not shipped goes to the first slot without a shipment"; "AC4: a PO without a shipment shows the PO ETA in ETA 1"; "AC5: nothing left to ship gives no unshipped slot and no extra line"; "AC6: with 3 shipments the PO ETA is an extra line of ETA 3"; "AC8: a shipment without an ETA stays a shipment slot"; "AC9: 8 shipments show the first three and count 5 more" | PASS | |
| WB5 | BR4 | `components/tracking-shipment-eta-cell.tsx:61` | `+n lainnya` link to `/purchase/delivery/$poSlug` | `tracking-open-list.test.tsx` → "AC9: 8 shipments show 1 to 3 and +5 lainnya, which opens PO Delivery of the PO" | PASS | |
| WB6 | BR5 | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts:575`, `:600` | numbers over every shipment of the PO, not the page | `apps/api/src/test/purchase/tracking/tracking.deliveries.test.ts` → "tab all gives each shipment its entry number and the count of all shipments of its PO"; "a search and a later page keep the number"; "each PO counts only its own shipments, and the route body keeps both fields"; `apps/web/src/test/purchase/tracking/tracking-delivery-list.test.tsx` → "AC10: on tab Semua the second shipment row shows Kirim 2 dari 3, outside the PO link"; "AC10: on Dalam Perjalanan with only shipment 3, its row shows Kirim 3 dari 3" | PASS | |
| WB7 | BR6 | `tracking-monitor.shared.ts` (cards, indicators, sort unchanged) | cards and order before = after | `tracking.shipment-etas.test.ts` → "AC11: the cards, the overdue days, the indicators, and the order stay" | PASS | |
| WB8 | BR7 | `apps/api/src/modules/application/purchase/tracking/tracking.service.ts:1921`, `:1932` | hash over `lead_time_days`; ETA = PO date + days; legacy key 409 | `apps/api/src/test/purchase/tracking/tracking.po-eta.test.ts` → "AC13: PO date 2026-04-21 and 95 days give 2026-07-25, with the old and new date in the history"; "AC14: without an ETA row, 60 days set PO date + 60 and need no reason"; "a key stored before the release (hash over `eta_date`) with the new body is 409 and changes no ETA"; "two parallel submits of one key have one effect" | PASS | |
| WB9 | BR8 | `packages/shared/src/purchase/tracking/tracking.schema.ts` (`RequestPurchaseTrackingPoEtaDaysSchema`); `apps/api/src/modules/application/purchase/tracking/tracking.service.ts:1933` | bounds 0–365, integer, same ETA refused | `apps/api/src/test/purchase/tracking/tracking.po-eta.test.ts` → "AC15: -1, 366, 12.5, a text, and a missing value are 422 at `lead_time_days` and nothing changes"; "AC15: the bounds 0 and 365 are accepted"; "AC16: the days of the current PO ETA are 422 at `lead_time_days` and nothing changes"; "AC18: a body with `eta_date` is 422 and nothing changes"; `packages/shared/src/purchase/tracking/tracking.schema.test.ts` → "refuses each invalid day count with its message"; "accepts 0 and 365 days, and the reason is optional"; `apps/web/src/test/purchase/tracking/tracking-eta-sheet.test.tsx` → "AC16: a 422 at lead_time_days reaches that field and keeps the draft" | PASS | |
| WB10 | BR9 | `apps/api/src/modules/application/purchase/tracking/tracking-eta-history.shared.ts:132` | days = PO ETA − PO date; null without a PO ETA or before the PO date | `apps/api/src/test/purchase/tracking/tracking.po-eta.test.ts` → "AC17: the detail gives 95 days for ETA PO 2026-07-25"; "BR9: without a PO ETA, and with an expected date before the PO date, the days are null"; `apps/web/src/test/purchase/tracking/tracking-eta-form.test.ts` → "AC17: the field opens with po_eta_lead_days, and empty without a PO ETA" | PASS | |
| WB11 | BR7 | `apps/web/src/features/purchase/tracking/tracking-eta-form.schema.ts:61` | preview = PO date + days × 86,400,000 ms on a UTC date (display only) | `tracking-eta-form.test.ts` → "AC13: the PO date plus 95 days is 25 July 2026" | PASS | the server value is the authority (FA01) |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2027-01-02-po-tracking-shipment-eta-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2027-01-02-po-tracking-shipment-eta-fe-security.md` | 0 | PASS |

Integration scan on `2134f4731`: `security-quality: PASS (49 changed files, 2 security scope(s))`.

CODE review (another model family): `codex:gpt-6-luna high`, round 2, verdict APPROVED, records
`docs/reviews/2027-01-02-po-tracking-shipment-eta-code-branch-r1.md` and `-r2.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | O7 baseline | The forecast test `recommendation-cross-track.approve-races` (M74-4) failed once under the full API suite with a Prisma P2028 transaction timeout (5,000 ms). It passed 8/0 twice alone. A second full run failed another forecast test, `sales-analytics.report.test.ts` "400 over the 50,000 row cap" (63 s), which passed 23/0 twice alone. This branch does not touch the forecast module. | BE (forecast owner) | open, outside this change; reported in the PR |
| Q2 | info | BB17 | The first CLI click on `Simpan` missed: the Orca floating widget covered the button in the screenshot. A second click showed the message. Not a product defect. | – | closed, no change |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: mikaeladityan.99, 2027-01-02.
