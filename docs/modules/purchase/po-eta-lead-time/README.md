# PO arrival estimate by lead time segments

Status: implemented ([plan](../../../plans/2027-01-01-po-eta-lead-time.md)); revision 2027-01-02 implemented ([plan](../../../plans/2027-01-02-po-eta-display.md))
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Plans: [2027-01-01-po-eta-lead-time](../../../plans/2027-01-01-po-eta-lead-time.md), revision 2027-01-02 implemented ([plan](../../../plans/2027-01-02-po-eta-display.md))

## Purpose

An item line of a PO shows its lead time in days, split into segments: approval (Draft to `Ordered`), the wait for the first
payment, supplier production, and shipping to the warehouse. Each segment uses the actual date when it exists, then the
Purchase entry, then the history of the supplier. A segment without any source stays empty with a note, until Purchase enters
the production or shipping estimate. The master lead time of the item supplier (`Lead Time (hari)`) stays as the global
estimate.

Revision 2027-01-02: `Estimasi Tiba` is one date. It is the global estimate until the segment chain is complete, and then the
detailed date. The global estimate stays as a comparison. The segment strip opens per item and is closed by default.

## Problem and impact

- **Problem.** `Estimasi Tiba` of an item line = PO date + the master lead time of the PO supplier on the item
  (`purchase-order.mapper.shared.ts:305-308`, `po.service.ts:365-413`). It is one number that a user types once on the item
  master. It does not show how many days each step takes, and it ignores the real production and shipping data that PO
  Tracking already records.
- **Who has it.** The Purchase team and the PPIC and warehouse readers who plan on the arrival day of an item.
- **Outcome.** The user sees the days of each segment and where each number comes from (actual, Purchase entry, history, or
  empty).
- **Success signal.** A PO item with a finished production and an arrived shipment shows the actual days of each segment. A
  PO item of a supplier without history shows the empty production or shipping segment with the note.
- **Non-goals.** (1) No change to the master lead time value or its input on the item master; history never overwrites it.
  (2) No change to the RM forecast safety stock, which reads the master lead time of the preferred supplier
  (`rm-forecast.run.shared.ts:908-929`). (3) No change to the PO ETA of PO Tracking (`PurchaseTrackingPoEta`, PU4 BR19) or
  to `latest_eta` of the tracking monitor (`tracking-monitor.shared.ts:189`). (4) No new input screen: production and shipping
  stay on PO Tracking (termin-tracking BR17, BR26, BR35). (5) No change to the PO date (po-date-lock, a separate branch).
- **Affected modules and data.** `purchase/po` detail read (item lines), `@erp/shared` PO item line response, web PO detail
  item table. Reads `purchase_orders.created_at` and `ordered_at`, `purchase_order_payment_terms`, `purchase_tracking_productions`,
  `purchase_tracking_shipments` with their items, and `item_suppliers.lead_time`. No new table is expected (computed on read).

### Revision 2027-01-02

- **Problem.** The item row shows two estimates that disagree: the `Estimasi Tiba` cell shows the global date (for example
  17 Mar 2027, `LT 90 hari`), and the strip below shows `Total —` and `Belum lengkap`. The strip is always open under every
  item row, so each row doubles in height and the same amber notes repeat on every item. (user 2027-01-02, screenshot:
  "jelek banget"; "total estimasi tiba kan bisa anda ambil dari global LT").
- **Outcome.** `Estimasi Tiba` is one date. The total is never empty when a master lead time exists. The strip is hidden until
  the user opens it for one item.
- **Success signal.** An item without production or shipping data shows the global date as `Estimasi Tiba` and the master lead
  time as the total. When both have a value, both change to the detailed chain, and the global estimate shows as a comparison.
- **Non-goals.** (6) No change to the segment rules BR2–BR6, BR8, BR10. (7) No backend or contract change. (8) The PO list
  view `Item PO` keeps the global date (BR13). (9) No change to the manual `expected_delivery_date` field (header `Tanggal
  Pengiriman` and the line date of the PO form).

## Codebase findings

- Exists: the master lead time is `item_suppliers.lead_time`, per item × supplier, entered on the item master supplier card
  (`Lead Time (hari)`). Readers: PO detail `Estimasi Tiba` (PO supplier, `po.service.ts:365-413`), PO list `Estimasi Selesai`
  (smallest lead time of the PO items, `po.service.ts:764`, `:1023`; its comment still names `SupplierMaterial`), RM forecast
  safety stock (preferred supplier, `rm-forecast.run.shared.ts:908-929`).
- Exists, approval segment: `Batas Ordered` = Asia/Jakarta day of `created_at` + 7 days for `DRAFT` and `PENDING_APPROVAL`
  (`apps/web/src/features/purchase/po/po-process-deadline.ts:6`, `:20-29`). `ordered_at` is set at `ORDERED`
  (`approval.service.ts:92`).
- Data risk, approval segment: in the development database 80 of 108 `ORDERED` POs have `ordered_at` before `created_at`
  (imported rows). An approval span from those rows is negative.
- Exists, production start: the first active payment starts production of each waiting item: actual start = payment date,
  days = history (`startProductionOnFirstPayment`, `internal/tracking-auto-start.shared.ts:69-110`, called from
  `payment-term.service.ts:179`; termin-tracking BR15).
- Exists, production history: `ROUND(AVG(actual_finish_date − actual_start_date))` per supplier × item over finished production
  rows, bounded by `MIN_DAYS`..`MAX_DAYS`; no history → days stay empty (`tracking-auto-start.shared.ts:46-59`, termin-tracking
  BR16).
- Exists, production entry: `production_days` 1..999, planned finish = planned start + days (CHECK in the migration;
  termin-tracking BR17, BR19); actual finish = production ATA (BR18).
- Exists, payment terms: `purchase_order_payment_terms.due_date` and `sort_order` per PO (`schema.prisma:2558-2570`).
- Exists, shipping: one shipment per physical delivery of a PO with `shipped_on`, `transit_days` 0..365, `eta_date` =
  `shipped_on` + `transit_days`, and `arrived_on` = ATA from `Terima Fisik` (`schema.prisma:2845-2860`; termin-tracking BR26;
  `recordShipmentArrival` in `qc/incoming/internal/incoming-arrival.shared.ts:525-538`). Shipment items link a shipment to PO
  items (`PurchaseTrackingShipmentItem`).
- Not found: no history of shipping days per supplier, and no screen that splits the lead time.
- Data gap: the development database has no production or shipment rows. The amount of production history is unknown; the
  empty state with a note covers a supplier without history.
- Practice: Infor M3 defines the total purchase lead time as the sum of its parts (administration, supplier, transport)
  ([Infor M3](https://docs.infor.com/m3udi/2026.10/en-us/m3beud/scexechs/jny1567531618703.html)).
- Practice: Infor LN calculates the lead time as internal processing + supplier supply time + transport + safety time
  ([Infor LN](https://docs.infor.com/ln/10.3/en-us/lnolh/help/cp/onlinemanual/lt000300.html)).
- Practice: ServiceNow defaults the sourcing lead time to the average of actual durations per supplier product
  ([ServiceNow](https://www.servicenow.com/docs/r/source-to-pay-operations/sourcing-and-procurement-operations/lead-time-calculations.html)).
- Practice: SAP IBP derives real lead times and their variance from historical ERP data
  ([SAP](https://www.sap.com/use-cases/detect-and-manage-changes-in-supplier-lead-time)).
- Practice: IFS keeps a manual lead time entry when no calculated value exists
  ([IFS](https://docs.ifs.com/ifsclouddocs/23r1/MaintainInventory/AboutLeadTime.htm)).
- Exists, revision 2027-01-02: the detail read returns `arrival_segments.total_days` and `arrival_segments.estimated_arrival_date`
  as `null` when the chain is not complete (BR7), next to the global `estimated_arrival_date` and `lead_time_days` of the line
  (`packages/shared/src/purchase/po/po.schema.ts:573`; `po.service.ts:437`, `"include"` only at `:726`). The rule of BR11 needs
  no new field: the detailed date when it is not `null`, else the global date.
- Exists, revision: readers of the item arrival date on the web: detail item rows `po-detail-items.tsx:96-97` (global date) and
  the always-open strip `:76`, `:100`; the wide item table of `Lihat Rincian` and the list items dialog `po-lines-table.tsx:148-149` and its strip `:193`; the PO
  list view `Item PO` `po-item-view-table.tsx:76` (global only: the list read runs with `"omit"`, `po.service.ts:343`); the
  print item text `po-print.ts:64`, `:180-186`, the header `Estimated Arrival Date` `:291` (one date when all lines agree, else
  blank), and the revision print `:457` (global date).
- Exists, revision: `expected_delivery_date` is a separate manual date on the PO header and on each line
  (`po-line-editor.tsx:314`, `po-print.ts:59`); the arrival estimate does not read it.
- Practice: SAP Fiori responsive table hides secondary row content in a pop-in area behind a `Show Details` / `Hide Details`
  toggle, closed by default ([SAP Fiori responsive table](https://www.sap.com/design-system/fiori-design-web/v1-154/ui-elements/responsive-table/usage)).
- Practice: SAP Fiori shows status text with the object status control and semantic colors
  ([SAP Fiori responsive table cheat sheet](https://www.sap.com/design-system/fiori-design-web/v1-136/ui-elements/responsive-table/responsive-table-content-formatting-cheat-sheet/usage)).
- Recommendation: compute the revision rule on the web from the existing fields (no contract change), in one helper that the
  detail item rows, the wide item table, and the print share.
- Recommendation: compute the segments on read in the PO detail service, with one grouped query per source (no N+1). Keep the
  master lead time and its `Estimasi Tiba` as the global estimate. Add the segment days and their source per item line.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader of the PO | See the master lead time and the segment days of each item line | existing PO `read` key of the PO category | PO category | implemented |
| Purchase with tracking write | Enter production days and shipping transit days on PO Tracking | existing tracking keys (termin-tracking) | PO category | implemented (unchanged) |

No new permission key.

## SOP decisions

Only rules where the design makes a choice (revision 2027-01-02).

| Rule | Decision | Reason |
|---|---|---|
| FA10 | The web picks the `Estimasi Tiba` date and the total days between two backend values by `null` (`arrival_segments` first, else the global fields). It computes no date and no sum | Both values come from the detail read; no contract change (non-goal 7) |
| FU10, DS-N02 | The two touched files leave Known Deviations: `po-lines-table.tsx` uses the `Table*` primitives, `po-item-view-table.tsx` uses `Tooltip` | L456, L510; user 2027-01-02 ("Rapikan sekalian") |
| DS-C08 | The note of an empty segment is neutral (`text-muted-foreground`), not `warning` | A wait for Purchase input is not a critical state |

## Business rules

The segment dates form one chain per item line. D0 = the Asia/Jakarta day of `created_at`. D1 = the Ordered day. D2 = the
production start. D3 = the production finish. D4 = the arrival. Segment days: Approval = D1 − D0, Menunggu Pembayaran = D2 − D1,
Produksi = D3 − D2, Pengiriman = D4 − D3. Total = D4 − D0.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The item line keeps the master lead time (`item_suppliers.lead_time` of the PO supplier) and the global estimate = PO date + master lead time (`LT global`). Revision: it is the `Estimasi Tiba` of BR11 while the chain is not complete, and a comparison in the detail breakdown after that. | user 2027-01-01 ("Itu tetap ada jadi itu estimasi global"); user 2027-01-02 ("LT global jadi data pembanding saja") | service + UI | implemented; revision implemented ([plan](../../../plans/2027-01-02-po-eta-display.md)) |
| BR2 | Below the global estimate, the PO detail shows four segments in days: `Approval`, `Menunggu Pembayaran`, `Produksi`, `Pengiriman`, the total, and `Estimasi Tiba Rinci` (D4). Each segment names its source: `Aktual`, `Input Purchase`, `Histori`, `Batas Ordered`, `Jatuh Tempo`, `Tanpa termin`, or empty. | user 2027-01-01 ("tampilkan berapa hari"; Q "Tahap sendiri") | service + UI | implemented |
| BR3 | D1 = the Asia/Jakarta day of `ordered_at` (`Aktual`), at least D0. Before `ORDERED`: D0 + 7 (`Batas Ordered`). | user 2027-01-01 ("Batas Ordered H+7"); `po-process-deadline.ts:6`; imported rows have `ordered_at` before `created_at` | service | implemented |
| BR4 | D2 = the actual start of the production row of the item (`Aktual`; the first payment date, termin-tracking BR15). Before it: the later of the due date of the first payment term (lowest `sort_order`) and D1 (`Jatuh Tempo`). A PO without terms: D1. | user 2027-01-01 ("produksi langsung jalan ketika ada payment") | service | implemented |
| BR5 | D3 = the actual finish of the production row (`Aktual`). Else D2 + `production_days` of the row (`Input Purchase`; also the value of the automatic start). Else D2 + the history of the PO supplier × item: `ROUND(AVG(actual finish − actual start))` over all finished rows, as termin-tracking BR16 (`Histori`). Else empty with the note "Menunggu estimasi produksi dari Purchase". | user 2027-01-01 (history, Q "Semua data"); termin-tracking BR16–BR18 | service | implemented |
| BR6 | D4 = the ATA (`arrived_on`) of the shipment of the item (`Aktual`). Else its ETA (`eta_date` = ship date + transit days, `Input Purchase`). Else D3 + the history of the PO supplier: `ROUND(AVG(arrived_on − shipped_on))` over all arrived shipments of the supplier (`Histori`). Else empty with the note "Menunggu estimasi pengiriman dari Purchase". | user 2027-01-01 ("gunakan hasil ATA"; Q "Per supplier"; Q "Semua data") | service | implemented |
| BR7 | When D3 or D4 is empty, the chain is not complete: the service returns no total and no `Estimasi Tiba Rinci`. Revision: the screen then shows the total = the master lead time and the date = the global estimate, both labelled `LT global`; with no master lead time both show `—`. Exception: an item with an ATA has a complete chain: `Estimasi Tiba Rinci` = ATA and total = ATA − D0, also when D3 is empty; Produksi and Pengiriman then stay empty. | user 2027-01-01; user 2027-01-02 ("total itu tetap estimasi tiba tapi ketika produksi dan pengiriman sudah ada maka akan diadjust") | service + UI | implemented; revision implemented ([plan](../../../plans/2027-01-02-po-eta-display.md)) |
| BR8 | An item in two or more shipments uses the latest date over its shipments, each with its ATA, else its ETA. A shipment without an ETA adds no date. | ASSUMPTION A1 | service | implemented |
| BR9 | Revision: on the PO print and the revision print, the small detail text under each item name shows the `Estimasi Tiba` of BR11. With the global basis it adds `LT <n> hari`, joined by ` · `. With the detailed basis it shows the date only. The header field `Estimated Arrival Date` shows that date when every line has the same one, else blank (as today). The print shows no segment and no comparison. | user 2027-01-01 (Q "Ringkas: hari + tanggal"); user 2027-01-02 (Q "Ikut aturan baru"; Q "Hanya saat pakai LT global") | UI (print) | implemented; revision implemented ([plan](../../../plans/2027-01-02-po-eta-display.md)) |
| BR10 | A segment that comes out below 0 from stored dates shows 0. The total is D4 − D0, not the sum of the shown segments, and at least 0. | ASSUMPTION A3 | service | implemented |
| BR11 | The `Estimasi Tiba` of an item line on the PO detail item rows and the wide item table (`Lihat Rincian`) is one date: `Estimasi Tiba Rinci` when the chain is complete (BR7), with the label `Rinci`; else the global estimate of BR1, with the label `LT global`. A partial chain (for example Produksi known, Pengiriman empty) keeps the global estimate. | user 2027-01-02 ("total itu tetap estimasi tiba"; Q "Tetap LT global") | UI | implemented ([plan](../../../plans/2027-01-02-po-eta-display.md)) |
| BR12 | The segment strip of an item is closed by default. The user opens and closes it per item from the `Estimasi Tiba` cell. When open it shows the four segments, the total, and the global estimate as a comparison. | user 2027-01-02 (Q "Strip bisa dibuka-tutup"; Q "Tertutup") | UI | implemented ([plan](../../../plans/2027-01-02-po-eta-display.md)) |
| BR13 | The PO list view `Item PO` keeps the global estimate (the list read computes no segments) and labels it `LT global`. | user 2027-01-02 (Q "Detail + cetak dulu") | UI | implemented ([plan](../../../plans/2027-01-02-po-eta-display.md)) |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR11 | Given PO date 2027-01-05, master lead time 45 days, and a chain that is not complete by BR7 (Produksi or Pengiriman empty and no ATA), when a reader opens the detail, then the item shows `Estimasi Tiba` 19 Feb 2027 and `LT global · 45 hari` | `/purchase/po/$slug` | UI test |
| AC2 | BR3 | Given a PO created 2027-01-05 10:00 WIB and ordered 2027-01-08 14:00 WIB, then `Approval` = 3 hari `Aktual` | `/purchase/po/$slug` | service test |
| AC3 | BR3 | Given a Draft PO created 2027-01-05, then `Approval` = 7 hari `Batas Ordered` | `/purchase/po/$slug` | service test |
| AC4 | BR3, BR10 | Given an imported PO created 2026-12-10 with `ordered_at` 2026-11-01, then `Approval` = 0 hari | `/purchase/po/$slug` | service test |
| AC5 | BR4 | Given a PO ordered 2027-01-08, first term due 2027-01-15, and no payment, then `Menunggu Pembayaran` = 7 hari `Jatuh Tempo` | `/purchase/po/$slug` | service test |
| AC6 | BR4 | Given the PO of AC5 paid on 2027-01-12 (production started by the payment), then `Menunggu Pembayaran` = 4 hari `Aktual` | `/purchase/po/$slug` | service test |
| AC7 | BR4 | Given a PO ordered 2027-01-08 without payment terms, then `Menunggu Pembayaran` = 0 hari | `/purchase/po/$slug` | service test |
| AC8 | BR5 | Given two finished production rows of supplier S × item X with 20 and 25 days, and a new PO of S for X without payment, then `Produksi` = 23 hari `Histori` | `/purchase/po/$slug` | service test |
| AC9 | BR5, BR7 | Given supplier S × item Y without finished production rows and no production row, then `Produksi` is empty with "Menunggu estimasi produksi dari Purchase", and the service returns no total and no `Estimasi Tiba Rinci` (the screen of AC20 follows) | `/purchase/po/$slug` | service test + UI test |
| AC10 | BR5 | Given a production row started 2027-01-12 with `production_days` 30 and no finish, then `Produksi` = 30 hari `Input Purchase` | `/purchase/po/$slug` | service test |
| AC11 | BR5 | Given a production row with actual start 2027-01-12 and actual finish 2027-02-05, then `Produksi` = 24 hari `Aktual` | `/purchase/po/$slug` | service test |
| AC12 | BR6 | Given arrived shipments of supplier S with 14 and 17 days from ship date to ATA, and an item of S not shipped, then `Pengiriman` = 16 hari `Histori` | `/purchase/po/$slug` | service test |
| AC13 | BR6 | Given the production of AC11 (finish 2027-02-05) and a shipment of the item shipped 2027-02-06 with 21 transit days, then `Pengiriman` = 22 hari `Input Purchase` and `Estimasi Tiba Rinci` = 27 Feb 2027 | `/purchase/po/$slug` | service test |
| AC14 | BR6 | Given the production of AC11 and the shipment arrived on 2027-02-20, then `Pengiriman` = 15 hari `Aktual` and `Estimasi Tiba Rinci` = 20 Feb 2027 | `/purchase/po/$slug` | service test |
| AC15 | BR2–BR6 | Given a Draft PO created 2027-01-05, first term due 2027-01-15, production history 23 days, shipping history 16 days, then the segments are 7 + 3 + 23 + 16, the total is 49 hari, and `Estimasi Tiba Rinci` = 23 Feb 2027 | `/purchase/po/$slug` | service test + UI test |
| AC16 | BR6, BR7 | Given supplier S without arrived shipments and an item not shipped, then `Pengiriman` is empty with "Menunggu estimasi pengiriman dari Purchase", and `Estimasi Tiba` shows the global estimate with `LT global` (BR11) | `/purchase/po/$slug` | UI test |
| AC17 | BR8 | Given an item in two shipments, one arrived 2027-02-20 and one on the way with ETA 2027-03-01, then D4 = 1 Mar 2027 | `/purchase/po/$slug` | service test |
| AC18 | BR9 | Given the item of AC15 with PO date 2027-01-05 and master lead time 45 days, when the user prints the PO, then the detail text under the item name reads `23 Feb 2027`, with no `LT` text and no segment name | PO print | UI test |
| AC19 | BR9 | Given the item of AC9 with PO date 2027-01-05 and master lead time 45 days, when the user prints the PO, then the detail text reads `19 Feb 2027 · LT 45 hari` | PO print | UI test |
| AC20 | BR7, BR11 | Given PO date 2027-01-05, master lead time 45 days, and the item of AC9 (Produksi empty), when a reader opens the detail, then the `Estimasi Tiba` cell shows 19 Feb 2027 with `LT global`, and the open strip shows the total 45 hari with `LT global` | `/purchase/po/$slug` | UI test |
| AC21 | BR1, BR11 | Given the item of AC15 (segments 7 + 3 + 23 + 16, detailed date 23 Feb 2027) and master lead time 45 days, then the `Estimasi Tiba` cell shows 23 Feb 2027 with `Rinci`, and the open strip shows the total 49 hari and the comparison `LT global 45 hari · 19 Feb 2027` | `/purchase/po/$slug` | UI test |
| AC22 | BR11 | Given PO date 2027-01-05, master lead time 45 days, production history 23 days, and no shipping history and no shipment, then the `Estimasi Tiba` cell shows 19 Feb 2027 with `LT global` | `/purchase/po/$slug` | UI test |
| AC23 | BR7, BR11 | Given the item of AC14 (ATA 20 Feb 2027), then the `Estimasi Tiba` cell shows 20 Feb 2027 with `Rinci` | `/purchase/po/$slug` | UI test |
| AC24 | BR7, BR11 | Given an item without a master lead time and without a complete chain, then the `Estimasi Tiba` cell and the total show `—` | `/purchase/po/$slug` | UI test |
| AC25 | BR12 | Given a PO with two items, when the reader opens the detail, then no strip shows; when the reader opens the strip of the first item, then only that strip shows; when the reader closes it, then no strip shows | `/purchase/po/$slug` | UI test |
| AC26 | BR9 | Given two lines with detailed dates 23 Feb 2027 and the global basis 19 Feb 2027, when the user prints the PO, then the header `Estimated Arrival Date` is blank; given both lines on 23 Feb 2027 `Rinci`, then it reads 23 Feb 2027 | PO print | UI test |
| AC27 | BR13 | Given the PO list in the `Item PO` view, then the `Estimasi Tiba` column shows the global date with `LT global` | `/purchase/po` | UI test |

QA scope: report needed: black box AC1–AC19, white box BR1–BR10. Revision 2027-01-02: black box AC1, AC9, AC16, AC18–AC27, white box BR1, BR7, BR9, BR11–BR13.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Cross-category read | An actor without the read key of the PO category requests the detail | 403 or 404 as today; no segment data leaks | S05 | existing route tests | implemented |
| AB2 | History of another supplier | The history of supplier A changes the estimate of a PO of supplier B | The history query filters on the PO supplier (and the item for production) | BR5, BR6 | service test (AC8, AC12) | implemented |
| AB3 | Slow detail | A PO with many items runs one history query per item | One grouped query per source for all items of the PO (D09) | C10 | service test (query count) | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2027-01-01 |
| C2 | Actors, permissions, scope | Clear | existing PO read key; no new key |
| C3 | Scope and non-goals | Clear | Q "Detail PO, Cetak PO"; non-goals 1–9; revision Q "Detail + cetak dulu" |
| C4 | Rules and examples | Clear | BR1–BR13, AC1–AC27 (revision 2027-01-02) |
| C5 | Data, lifecycle, delete strategy | Clear | computed on read; no new table |
| C6 | States and transitions | N/A | no state change |
| C7 | UX flow and list mode | Clear | Q "Dua-duanya"; revision: Q "Strip bisa dibuka-tutup", "Tertutup"; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AC4, AC9, AC16, AC17; AB1–AB3 |
| C9 | Integrations and background work | N/A | no job; read only |
| C10 | Non-functional, privacy, compliance | Clear | one grouped query per source (D09); print hides internal segments (BR9) |
| C11 | Impact on modules and the contract | Clear | additive PO item line response field; Codebase findings |
| C12 | Terminology | Clear | BR2 segment and source names |
| C13 | Completion signal | Clear | AC1–AC19 |

## Clarifications

### Session 2027-01-01

- Q: Which lead time does `Estimasi Tiba` use? → A: `item_suppliers.lead_time` of the PO supplier on the item. (code)
- Q: Content of the lead time? → A: approval (Draft to `Ordered`, 5–7 days), supplier production, shipping to the warehouse. Production from history when it exists; else empty with a note until Purchase enters the production ETA and the shipping ETA. (user)
- Q: The master lead time? → A: it stays as the global estimate; the segments are inside it. (user: "Itu tetap ada jadi itu estimasi global")
- Q: Approval estimate before `Ordered`? → A: `Batas Ordered` H+7. (user)
- Q: Production start before a payment? → A: due date of the first payment term; a PO without terms uses the Ordered day; production starts at the actual payment. (user: "1")
- Q: Shipping history per? → A: per supplier, from the ATA. (user)
- Q: Global and segment estimate on the detail? → A: both; the old `Estimasi Tiba` stays, the segments and `Estimasi Tiba Rinci` go below it. (user)
- Q: Which screens? → A: PO detail and PO print; the PO list `Estimasi Selesai` stays. (user)
- Q: The wait for the first payment? → A: its own segment `Menunggu Pembayaran`. (user)
- Q: History window? → A: all data, as termin-tracking BR16. (user)
- Q: Content of the print? → A: short: global date, `LT <n> hari`, and `Estimasi Tiba Rinci` when it exists; no segment, because the print goes to the supplier. (user)
- ASSUMPTION A1: an item in two or more shipments uses the latest date over its shipments (BR8). The start bundle shows it.
- Q (design): How does the item table show the segments? → A: always visible, with a reworked, tidy layout: a full-width segment strip under each item row. (user: "2 rombak saja dan pastikan rapih dengan baik")
- Note: the earlier ASSUMPTION A2 (old `rm_id` line) is void: the detail read refuses a PO with an `rm_id` line (`po.service.ts:362`, items BR3).
- ASSUMPTION A3: a segment below 0 from stored dates shows 0 (BR10). The total is D4 − D0 and at least 0: an ATA before the created day shows `Total 0 hari`. The start bundle shows it.

### Session 2027-01-02

- Q: Where do the segments go? → A: the strip stays under the item row but opens and closes per item. (user: "Strip bisa dibuka-tutup")
- Q: The total when Produksi or Pengiriman is empty? → A: the total is the arrival estimate: the global lead time first; when production and shipping exist, it changes to Approval + Menunggu Pembayaran + Produksi + Pengiriman; the global lead time becomes a comparison. (user: "intinya total itu tetap estimasi tiba tapi ketika produksi dan pengiriman sudah ada maka akan diadjust kembali … LT global jadi data pembanding saja")
- Q: Main date of the `Estimasi Tiba` cell? → A: as the answer above: the detailed date when the chain is complete, else the global date. (user: "sudah saya jelaskan sebelumnya")
- Q: A partial chain (Produksi known, Pengiriman empty)? → A: keep the global estimate. (user: "Tetap LT global")
- Q: The PO print? → A: follows the new rule, the header too. (user: "Ikut aturan baru")
- Q: The strip default? → A: closed. (user: "Tertutup")
- Q: The PO list view `Item PO`? → A: detail and print only; the list keeps the global date with a `LT global` label. (user: "Detail + cetak dulu")
- Q: `LT <n> hari` on the print with the detailed date? → A: only with the global basis. (user: "Hanya saat pakai LT global")
- Roster: same as the 2027-01-01 PO jobs. (user: "Sama")

## Ready

Ready: 2027-01-01, user — the Definition of Ready holds (`feature-discovery` step 7). Next: SA (`ui.md` requirements).

SA hand-off (2027-01-01): part A self-review PASS (every answer in the docs, ASSUMPTION A1 and A3 recorded, A2 void with its reason, AC1–AC19 testable, `ui.md` has the Screen design decisions table and an `Elements` row per shown field). SA executor: this session (Opus). Open questions for ARC: none. Same holder continues as ARC.

Revision Ready: 2027-01-02, user — the Definition of Ready holds for BR1, BR7, BR9, BR11–BR13 and AC1, AC9, AC16, AC18–AC27 (AC1 made explicit after the DESIGN+PLAN review r1). Next: SA (`ui.md` requirements).

SA hand-off (revision 2027-01-02): part A self-review PASS (every 2027-01-02 answer in the README and `ui.md`; 0 ASSUMPTION; AC20–AC27 testable; `ui.md` Screen design decisions before the `Elements` tables; every new `Elements` row names its data). SA executor: this session (Opus). Open questions for ARC: none. No `api.md`, `data.md`, or `flow.md` change: the revision reads existing fields only.
