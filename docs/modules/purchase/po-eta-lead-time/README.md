# PO arrival estimate by lead time segments

Status: implemented ([plan](../../../plans/2027-01-01-po-eta-lead-time.md))
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Plans: [2027-01-01-po-eta-lead-time](../../../plans/2027-01-01-po-eta-lead-time.md)

## Purpose

An item line of a PO shows its lead time in days, split into segments: approval (Draft to `Ordered`), the wait for the first
payment, supplier production, and shipping to the warehouse. Each segment uses the actual date when it exists, then the
Purchase entry, then the history of the supplier. A segment without any source stays empty with a note, until Purchase enters
the production or shipping estimate. The master lead time of the item supplier (`Lead Time (hari)`) stays as the global
estimate.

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
- Recommendation: compute the segments on read in the PO detail service, with one grouped query per source (no N+1). Keep the
  master lead time and its `Estimasi Tiba` as the global estimate. Add the segment days and their source per item line.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Reader of the PO | See the master lead time and the segment days of each item line | existing PO `read` key of the PO category | PO category | implemented |
| Purchase with tracking write | Enter production days and shipping transit days on PO Tracking | existing tracking keys (termin-tracking) | PO category | implemented (unchanged) |

No new permission key.

## Business rules

The segment dates form one chain per item line. D0 = the Asia/Jakarta day of `created_at`. D1 = the Ordered day. D2 = the
production start. D3 = the production finish. D4 = the arrival. Segment days: Approval = D1 − D0, Menunggu Pembayaran = D2 − D1,
Produksi = D3 − D2, Pengiriman = D4 − D3. Total = D4 − D0.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The item line keeps the master lead time (`item_suppliers.lead_time` of the PO supplier) and its `Estimasi Tiba` = PO date + master lead time as the global estimate. | user 2027-01-01 ("Itu tetap ada jadi itu estimasi global"; Q "Dua-duanya") | service | implemented (unchanged) |
| BR2 | Below the global estimate, the PO detail shows four segments in days: `Approval`, `Menunggu Pembayaran`, `Produksi`, `Pengiriman`, the total, and `Estimasi Tiba Rinci` (D4). Each segment names its source: `Aktual`, `Input Purchase`, `Histori`, `Batas Ordered`, `Jatuh Tempo`, `Tanpa termin`, or empty. | user 2027-01-01 ("tampilkan berapa hari"; Q "Tahap sendiri") | service + UI | implemented |
| BR3 | D1 = the Asia/Jakarta day of `ordered_at` (`Aktual`), at least D0. Before `ORDERED`: D0 + 7 (`Batas Ordered`). | user 2027-01-01 ("Batas Ordered H+7"); `po-process-deadline.ts:6`; imported rows have `ordered_at` before `created_at` | service | implemented |
| BR4 | D2 = the actual start of the production row of the item (`Aktual`; the first payment date, termin-tracking BR15). Before it: the later of the due date of the first payment term (lowest `sort_order`) and D1 (`Jatuh Tempo`). A PO without terms: D1. | user 2027-01-01 ("produksi langsung jalan ketika ada payment") | service | implemented |
| BR5 | D3 = the actual finish of the production row (`Aktual`). Else D2 + `production_days` of the row (`Input Purchase`; also the value of the automatic start). Else D2 + the history of the PO supplier × item: `ROUND(AVG(actual finish − actual start))` over all finished rows, as termin-tracking BR16 (`Histori`). Else empty with the note "Menunggu estimasi produksi dari Purchase". | user 2027-01-01 (history, Q "Semua data"); termin-tracking BR16–BR18 | service | implemented |
| BR6 | D4 = the ATA (`arrived_on`) of the shipment of the item (`Aktual`). Else its ETA (`eta_date` = ship date + transit days, `Input Purchase`). Else D3 + the history of the PO supplier: `ROUND(AVG(arrived_on − shipped_on))` over all arrived shipments of the supplier (`Histori`). Else empty with the note "Menunggu estimasi pengiriman dari Purchase". | user 2027-01-01 ("gunakan hasil ATA"; Q "Per supplier"; Q "Semua data") | service | implemented |
| BR7 | When D3 or D4 is empty, the total and `Estimasi Tiba Rinci` are empty. The global estimate of BR1 stays. Exception: an item with an ATA shows `Estimasi Tiba Rinci` = ATA and total = ATA − D0, also when D3 is empty; Produksi and Pengiriman then stay empty. | user 2027-01-01 ("kalau tidak ada yaudah kosongi kasih keterangan") | service + UI | implemented |
| BR8 | An item in two or more shipments uses the latest date over its shipments, each with its ATA, else its ETA. A shipment without an ETA adds no date. | ASSUMPTION A1 | service | implemented |
| BR9 | On the PO print, the small detail text under each item name shows the global date, `LT <n> hari`, and `Rinci <date>` when `Estimasi Tiba Rinci` exists, joined by ` · ` (today it shows the global date only, `po-print.ts:180`). The header field `Estimated Arrival Date` keeps the global date. The print shows no segment. | user 2027-01-01 (Q "Ringkas: hari + tanggal"; the print goes to the supplier) | UI (print) | implemented |
| BR10 | A segment that comes out below 0 from stored dates shows 0. The total is D4 − D0, not the sum of the shown segments, and at least 0. | ASSUMPTION A3 | service | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given PO date 2027-01-05 and master lead time 45 days, when a reader opens the detail, then the item shows `Estimasi Tiba` 19 Feb 2027 and `LT 45 hari` | `/purchase/po/$slug` | UI test |
| AC2 | BR3 | Given a PO created 2027-01-05 10:00 WIB and ordered 2027-01-08 14:00 WIB, then `Approval` = 3 hari `Aktual` | `/purchase/po/$slug` | service test |
| AC3 | BR3 | Given a Draft PO created 2027-01-05, then `Approval` = 7 hari `Batas Ordered` | `/purchase/po/$slug` | service test |
| AC4 | BR3, BR10 | Given an imported PO created 2026-12-10 with `ordered_at` 2026-11-01, then `Approval` = 0 hari | `/purchase/po/$slug` | service test |
| AC5 | BR4 | Given a PO ordered 2027-01-08, first term due 2027-01-15, and no payment, then `Menunggu Pembayaran` = 7 hari `Jatuh Tempo` | `/purchase/po/$slug` | service test |
| AC6 | BR4 | Given the PO of AC5 paid on 2027-01-12 (production started by the payment), then `Menunggu Pembayaran` = 4 hari `Aktual` | `/purchase/po/$slug` | service test |
| AC7 | BR4 | Given a PO ordered 2027-01-08 without payment terms, then `Menunggu Pembayaran` = 0 hari | `/purchase/po/$slug` | service test |
| AC8 | BR5 | Given two finished production rows of supplier S × item X with 20 and 25 days, and a new PO of S for X without payment, then `Produksi` = 23 hari `Histori` | `/purchase/po/$slug` | service test |
| AC9 | BR5, BR7 | Given supplier S × item Y without finished production rows and no production row, then `Produksi` is empty with "Menunggu estimasi produksi dari Purchase", and the total and `Estimasi Tiba Rinci` are empty | `/purchase/po/$slug` | service test + UI test |
| AC10 | BR5 | Given a production row started 2027-01-12 with `production_days` 30 and no finish, then `Produksi` = 30 hari `Input Purchase` | `/purchase/po/$slug` | service test |
| AC11 | BR5 | Given a production row with actual start 2027-01-12 and actual finish 2027-02-05, then `Produksi` = 24 hari `Aktual` | `/purchase/po/$slug` | service test |
| AC12 | BR6 | Given arrived shipments of supplier S with 14 and 17 days from ship date to ATA, and an item of S not shipped, then `Pengiriman` = 16 hari `Histori` | `/purchase/po/$slug` | service test |
| AC13 | BR6 | Given the production of AC11 (finish 2027-02-05) and a shipment of the item shipped 2027-02-06 with 21 transit days, then `Pengiriman` = 22 hari `Input Purchase` and `Estimasi Tiba Rinci` = 27 Feb 2027 | `/purchase/po/$slug` | service test |
| AC14 | BR6 | Given the production of AC11 and the shipment arrived on 2027-02-20, then `Pengiriman` = 15 hari `Aktual` and `Estimasi Tiba Rinci` = 20 Feb 2027 | `/purchase/po/$slug` | service test |
| AC15 | BR2–BR6 | Given a Draft PO created 2027-01-05, first term due 2027-01-15, production history 23 days, shipping history 16 days, then the segments are 7 + 3 + 23 + 16, the total is 49 hari, and `Estimasi Tiba Rinci` = 23 Feb 2027 | `/purchase/po/$slug` | service test + UI test |
| AC16 | BR6, BR7 | Given supplier S without arrived shipments and an item not shipped, then `Pengiriman` is empty with "Menunggu estimasi pengiriman dari Purchase", and `Estimasi Tiba Rinci` is empty while `Estimasi Tiba` (BR1) stays | `/purchase/po/$slug` | UI test |
| AC17 | BR8 | Given an item in two shipments, one arrived 2027-02-20 and one on the way with ETA 2027-03-01, then D4 = 1 Mar 2027 | `/purchase/po/$slug` | service test |
| AC18 | BR9 | Given the item of AC15 with PO date 2027-01-05 and master lead time 45 days, when the user prints the PO, then the detail text under the item name reads `19 Feb 2027 · LT 45 hari · Rinci 23 Feb 2027`, with no segment name | PO print | UI test |
| AC19 | BR9 | Given the item of AC9, when the user prints the PO, then the detail text shows only the global date and `LT <n> hari` | PO print | UI test |

QA scope: report needed: black box AC1–AC19, white box BR1–BR10.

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
| C3 | Scope and non-goals | Clear | Q "Detail PO, Cetak PO"; non-goals 1–5 |
| C4 | Rules and examples | Clear | BR1–BR10, AC1–AC19 |
| C5 | Data, lifecycle, delete strategy | Clear | computed on read; no new table |
| C6 | States and transitions | N/A | no state change |
| C7 | UX flow and list mode | Clear | Q "Dua-duanya"; no new list |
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

## Ready

Ready: 2027-01-01, user — the Definition of Ready holds (`feature-discovery` step 7). Next: SA (`ui.md` requirements).

SA hand-off (2027-01-01): part A self-review PASS (every answer in the docs, ASSUMPTION A1 and A3 recorded, A2 void with its reason, AC1–AC19 testable, `ui.md` has the Screen design decisions table and an `Elements` row per shown field). SA executor: this session (Opus). Open questions for ARC: none. Same holder continues as ARC.
