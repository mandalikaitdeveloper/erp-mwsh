# PO Tracking lists: ETA per shipment

Status: implemented ([plan](../../../plans/2027-01-02-po-tracking-shipment-eta.md)) (Standard, delta); [ui](ui.md), [api](api.md)
Changes: [tracking-simplify](../tracking-simplify/README.md) BR5 (list column), BR8 (ETA input as days)
Owner modules: backend `apps/api/src/modules/application/purchase/tracking/`, contract `packages/shared/src/purchase/tracking/`, frontend `apps/web/src/features/purchase/tracking/`
Base path: `/api/app/purchase/tracking`
Plans: [2027-01-02-po-tracking-shipment-eta](../../../plans/2027-01-02-po-tracking-shipment-eta.md)

## Purpose

A PO can arrive in more than one shipment. Each shipment has its own transport method, reference, quantity, ETA, and ATA.
The PO Tracking lists show one ETA per PO today. This change shows the ETA of each shipment in the list, as the Purchasing
tracker workbook does with `ETA SHIP 1`, `ETA SHIP 2`, and `ETA SHIP 3`.

## Problem and impact

- **Problem.** The PO Tracking list (first tab) shows one date, `ETA Terbaru` (BR23 of
  [tracking-simplify](../tracking-simplify/README.md#business-rules)). The `Riwayat` tab shows `ETA`, the earliest ETA of the
  open shipments, which is always empty on a `Selesai` or `Dibatalkan` PO. A PO with two or three shipments shows only one
  date, so Purchasing opens each PO to see when the other shipments arrive.
- **Who.** Purchasing staff who follow supplier shipments (user 2027-01-02).
- **Outcome.** Each list row shows the ETA of each shipment of the PO, in shipment order, with the arrival date of a shipment
  that arrived, and the PO ETA of the quantity that is not shipped yet.
- **Success signal.** Purchasing reads every shipment ETA of a PO from the list, without the PO detail, for the split
  shipments of the workbook (up to 8 shipments per PO).
- **Non-goals.** No new shipment data, no change to the shipment ETA input (ship date + transit days already, termin-tracking BR26), no change to the PO amend `Expected Shipping Date` (a date, the only writer of `expected_delivery_date`, tracking-simplify BR20), no
  ETA revision history in the list (it stays on the detail), no export, no link to the workbook (a reference only, user 2027-01-02), no shipment shared by several POs (one shipment
  stays per PO, the same `No. Referensi / BL` links them), no change to the cards, indicators, or `Terlambat` rules.
- **Affected modules and data.** Purchase tracking list and history reads, PO Delivery list, and the PO ETA revision (`PUT /:poSlug/eta`, input as days). Reads only for the lists:
  `purchase_tracking_shipments`, `purchase_tracking_po_etas`.

## Codebase findings

- Exists: a shipment is one row of `PurchaseTrackingShipment` per PO with `transport_method`, `reference`, `shipped_on`,
  `eta_date` (= `shipped_on` + `transit_days`), and `arrived_on` (`apps/api/prisma/schema.prisma:2845-2857`). Its items and
  quantities are in `PurchaseTrackingShipmentItem`.
- Exists: the PO ETA of the quantity that is not shipped is `purchase_tracking_po_etas.eta_date`; the first ETA is frozen in
  `initial_eta_date` (`schema.prisma:2917-2931`, tracking-simplify BR7, BR19).
- Exists: the first tab column `ETA Terbaru` reads `latest_eta_date`
  (`apps/web/src/features/purchase/tracking/components/tracking-open-list.tsx:113`). The value comes from the monitor
  statement `latest_eta` (`apps/api/src/modules/application/purchase/tracking/tracking-monitor.shared.ts:286`, `:317`), one date per PO (BR23).
- Exists: the `Riwayat` column `ETA` reads `eta_date` (`tracking-history-list.tsx:80`). `buildRow` sets it to the earliest
  open shipment ETA only for an active PO (`tracking.shared.ts:325`, `:344`), so a history PO always shows `-`. [Certain]
- Exists: PO Delivery (`/purchase/delivery`) is one row per shipment with its own `ETA`, `Ketepatan`, and `ATA`
  (`tracking-delivery-list.tsx:75-105`). The row has no shipment number inside its PO.
- Exists: the list page loads its facts with a fixed number of grouped queries per page (`tracking.service.ts:299-356`, D09).
  A shipment list per PO fits the same pattern: one `findMany` for the page PO ids.
- Exists: the ETA history per PO and per shipment is on the PO Tracking detail, section `ETA` → `Riwayat ETA`
  (tracking-simplify BR8, `tracking-eta-history.tsx`).
- Workbook `PURCHASE ORDER TRACKER 2026` (gid 1235514852, read 2027-01-02, 735 item rows, 145 POs):
  - `SHIP n` is one physical shipment with its own method, tracking number, quantity, ETA, received quantity, and ATA.
    It is not an ETA revision. Every ETA cell holds one date.
  - The `SHIP n` number counts per item, in entry order. The same tracking number is `SHIP 1` on one item and `SHIP 2` on
    another item of the same PO in 4 cases (for example `UPF2612760`).
  - Distinct shipments per PO: 70 POs have 1, 30 have 2, 5 have 3, and one PO each has 4, 5, and 8.
  - The shipment order is not the ETA order: in 7 item rows `SHIP 2` (AIR) arrives before `SHIP 1` (SEA).
  - Split causes in the data: partial production, part by AIR and the rest by SEA, and a customs issue (tracking number
    `ISSUE CUSTOM`, resent by AIR).
  - 33 of 104 tracking numbers cover more than one PO (a consolidated container, for example `COAU7269268660` on 7 POs).
  - 9 slots record a later receipt with no method, tracking number, or ETA.
- Practice: an ERP records each shipping notification of a PO item with its own quantity and date
  ([SAP Help, procurement using vendor confirmations](https://help.sap.com/saphelp_46C/helpdata/EN/75/ee13f555c811d189900000e8322d00/content.htm)).
- Practice: SAP Fiori elements allow a table cell with multiple values; an export leaves such a cell empty
  (SAP Fiori elements, Table Rows → "Table Cells with Multiple Values"). A column with several labels uses " / " in its
  heading (SAP UI text guidelines, "Column headings with multiple labels").

Recommendation: keep the data and rules. Add the first three shipment ETAs per PO to the PO Tracking list and history
rows, and a shipment number per PO to PO Delivery. Reason: the ERP already stores each shipment with its ETA and ATA; only
the lists hide them.

## Actors and permissions

| Actor | Action | Permission | Scope | Status |
| --- | --- | --- | --- | --- |
| Purchasing | Read the PO Tracking list, `Riwayat`, and PO Delivery | `purchase:tracking:read` + PO category read | PO categories the actor reads | existing keys |

## Scope

- PO Tracking first tab: columns `ETA 1`, `ETA 2`, `ETA 3` replace `ETA Terbaru`.
- PO Tracking `Riwayat`: the same columns replace `ETA`, so a closed PO shows its shipment ETAs and arrivals.
- PO Delivery: each row shows its shipment number in its PO.

## Business rules

| ID | Rule | Source | Layer | Status |
| --- | --- | --- | --- | --- |
| BR1 | The list tables of PO Tracking (first tab and `Riwayat`) have three columns `ETA 1`, `ETA 2`, and `ETA 3`. They replace `ETA Terbaru` (first tab) and `ETA` (`Riwayat`). Column `ETA n` shows the ETA of shipment `n` of the PO; a shipment that arrived adds a second line `Tiba <date>`; a shipment without an ETA shows the missing-ETA label; a column without a shipment shows `-`. The phone card shows the same values as lines `ETA n`. | user 2027-01-02 (ETA per shipment, all three lists; columns "ETA 1 \| ETA 2 \| ETA 3" as the workbook; Q4 ETA and arrival date); workbook `ETA SHIP n`, `ATA SHIP n` | contract, service, UI | agreed |
| BR2 | The shipment number `n` counts the shipments of one PO in entry order (`created_at`, then `id`), from 1. It does not change when a later shipment arrives first. | user 2027-01-02 (Q1); workbook (entry order, 7 rows where `SHIP 2` arrives first) | service | agreed |
| BR3 | While the PO is open (tracking status not `COMPLETED` or `CANCELLED`) and its "Belum dikirim" quantity (tracking-simplify BR14) is above 0, the first `ETA n` column without a shipment shows the latest PO ETA (tracking-simplify BR23 PO part) in the muted style, with a second line `Belum dikirim`. A PO without a shipment shows it in `ETA 1`. When the PO has 3 or more shipments, the `ETA 3` cell adds the line `Belum dikirim <date>`. A PO ETA that is not set shows the missing-ETA label. | user 2027-01-02 ("Pengiriman + sisa"; "Di kolom ETA kosong berikutnya") | service, UI | agreed |
| BR4 | When the PO has more than 3 shipments, the `ETA 3` cell adds the link `+n lainnya` (n = shipments after the third). It opens the ERP PO Delivery detail of the PO (`/purchase/delivery/$poSlug`). The workbook is a reference only; the ERP never links to it. | user 2027-01-02 (Q2; "Tanda '+n' di ETA 3"); workbook (up to 8 shipments per PO) | UI | agreed |
| BR5 | A PO Delivery row shows `Kirim n dari N` under its PO number, with the numbers of BR2 over every shipment of the PO (not only the rows of the current tab or search). The ETA column keeps one date. | user 2027-01-02 (Q3); workbook `SHIP n` | contract, service, UI | agreed |
| BR6 | The cards, the indicators, `Terlambat`, the sort, and the latest ETA (tracking-simplify BR4, BR6, BR23) stay as they are. The latest ETA stays in the response; only its list column goes. The PO Tracking detail keeps `ETA Terbaru` in its ETA section. | non-goal; user 2027-01-02 (columns replace `ETA Terbaru`) | service | agreed |
| BR7 | `Ubah ETA` of PO Tracking takes the PO ETA as a whole number of days, `Lead time (hari)`, from the PO date. The server computes ETA PO = PO date + days (calendar days). The request carries the days, never a date. The sheet shows the current value as days and shows the computed date before the save. | user 2027-01-02 ("user inputnya INT saja nanti otomatis calculate tanggal estimasinya"; "Ya, hari dari tanggal PO"); PR #1259 global estimate = PO date + master lead time | contract, service, UI | agreed |
| BR8 | `Lead time (hari)` is an integer from 0 to 365. A value that gives the current PO ETA is refused ("ETA sama dengan ETA PO saat ini"). The reason rules, the first ETA, the history, and the state guards stay (tracking-simplify BR7, BR8, BR19, BR22). | tracking-simplify BR8, BR22; `tracking.service.ts:1921-1923`; transit days bound 0–365 (termin-tracking BR26) | contract, service | agreed (bound: ASSUMPTION A1) |
| BR9 | The PO ETA response gives `po_eta_lead_days` = latest PO ETA − PO date, so the sheet and the detail show days without a client rule. | FA01 (no business rule in the client) | contract, service | agreed |

## Acceptance criteria

| ID | BR | Example | Screen | Check |
| --- | --- | --- | --- | --- |
| AC1 | BR1, BR2 | Given a PO with shipment 1 (SEA, ETA 14/03/2026, arrived 20/04/2026) and shipment 2 (AIR, ETA 16/07/2026, not arrived), and every quantity shipped, when the first tab opens, then `ETA 1` shows `14/03/2026` and `Tiba 20/04/2026`, `ETA 2` shows `16/07/2026`, and `ETA 3` shows `-`. | `/purchase/tracking` | API + UI test |
| AC2 | BR2 | Given shipment 1 SEA ETA 05/01/2027 and shipment 2 AIR ETA 21/12/2026 entered after it, when the list opens, then `ETA 1` shows 05/01/2027 and `ETA 2` shows 21/12/2026. | `/purchase/tracking` | API test |
| AC3 | BR3 | Given a PO of 10,000 with one shipment of 6,000 (ETA 14/03/2026) and PO ETA 20/07/2026, when the first tab opens, then `ETA 2` shows `20/07/2026` in the muted style with `Belum dikirim`, and `ETA 3` shows `-`. | `/purchase/tracking` | API + UI test |
| AC4 | BR3 | Given an `Ordered` PO without a shipment and PO ETA 20/07/2026, when the first tab opens, then `ETA 1` shows `20/07/2026` with `Belum dikirim`. | `/purchase/tracking` | API + UI test |
| AC5 | BR3 | Given a PO with every quantity shipped, when the first tab opens, then no cell shows `Belum dikirim`. | `/purchase/tracking` | API test |
| AC6 | BR3 | Given a PO with 3 shipments and 1,000 not shipped (PO ETA 30/07/2026), when the first tab opens, then `ETA 3` shows shipment 3 and the line `Belum dikirim 30/07/2026`. | `/purchase/tracking` | UI test |
| AC7 | BR1 | Given a `Selesai` PO with two arrived shipments, when `Riwayat` opens, then `ETA 1` and `ETA 2` show their ETA and `Tiba` dates, not `-`. | `/purchase/tracking?tab=history` | API + UI test |
| AC8 | BR1 | Given an open shipment without a ship date, when the list opens, then its `ETA n` cell shows `ETA belum diisi`. | `/purchase/tracking` | UI test |
| AC9 | BR4 | Given a PO with 8 shipments, when the list opens, then `ETA 1` to `ETA 3` show shipments 1–3 and `ETA 3` adds `+5 lainnya`, which opens `/purchase/delivery/<PO slug>`. | `/purchase/tracking` | UI test |
| AC10 | BR5 | Given a PO with 3 shipments, when PO Delivery opens (tab `Semua`), then the second shipment row shows `Kirim 2 dari 3`; on tab `Dalam Perjalanan` with only shipment 3 in transit, its row shows `Kirim 3 dari 3`. | `/purchase/delivery` | API + UI test |
| AC11 | BR6 | Given a PO with shipment 2 overdue, when the list opens, then the cards, `Terlambat N hari`, and the row order equal the values before this change. | `/purchase/tracking` | API test |
| AC12 | BR1 | Given a reader without a PO category read, when the list opens, then rows of that category and their shipments are not returned. | `/purchase/tracking` | API test |
| AC13 | BR7 | Given PO date 21/04/2026 and `Lead time (hari)` 95, when Purchasing saves `Ubah ETA` with a reason, then ETA PO becomes 25/07/2026 and the history shows the old and new ETA. | PO Tracking detail → `Ubah ETA` | API + UI test |
| AC14 | BR7 | Given an `Ordered` PO without an ETA row, when Purchasing enters 60 days, then ETA PO = PO date + 60 and no reason is needed (first set). | PO Tracking detail → `Ubah ETA` | API test |
| AC15 | BR8 | Given `Lead time (hari)` -1, 366, or 12.5, when Purchasing saves, then the API returns 422 at `lead_time_days` and nothing changes. | `Ubah ETA` | API + logic test |
| AC16 | BR8 | Given ETA PO 25/07/2026 (95 days), when Purchasing enters 95 again, then 422 "ETA sama dengan ETA PO saat ini". | `Ubah ETA` | API test |
| AC17 | BR9 | Given ETA PO 25/07/2026 and PO date 21/04/2026, when the detail opens, then the response has `po_eta_lead_days` 95 and the sheet opens with 95. | `Ubah ETA` | API + UI test |
| AC18 | BR7 | Given a request body with `eta_date`, when it reaches `PUT /:poSlug/eta`, then the API returns 422 (strict body; a body answers 422 in this module, L292). | API | API test |

## Abuse cases

| ID | Case | Guard |
| --- | --- | --- |
| AB1 | A reader sees the shipments of a PO category outside the actor scope. | The shipment list loads only for the PO ids of the scoped page (BR6 of tracking, S05). |
| AB2 | A page of 500 POs with 8 shipments each loads shipments one PO at a time. | One batched read per page (D09). |

## SOP decisions

| Rule | Decision |
| --- | --- |
| H06 | Response fields are additive and optional. The `PUT /:poSlug/eta` body changes; the web app and the API ship in one release, and no integration client calls it. |
| D09 | One batched window statement per page for the shipment order, never a query per PO or per shipment. |
| D04 | The shipment order statement is a tagged template; the PO ids are a bound array. |
| S01, S05 | The shipment order reads only PO ids of the scoped page; no new permission key. |
| S11 | The PO ETA revision keeps its idempotency key; the request hash covers `lead_time_days`. |
| D12, D14 | The PO lock and the version guard of the PO ETA revision stay. |
| FA01, FA10 | The server computes the ETA date and the lead days; the client only places backend values and shows a preview date. |
| FF03 | The form field keeps the wire name `lead_time_days`. |
| DS-F02, DS-G02, DS-G03 | The list reports keep their floorplan; PO number stays the first column; dates use tabular numbers. |

## Coverage

| # | Category | Status | Source |
| --- | --- | --- | --- |
| C1 | Problem and outcome | Clear | user 2027-01-02 |
| C2 | Actors and permissions | Clear | existing keys |
| C3 | Business rules | Clear | user 2027-01-02 Q1–Q4 |
| C4 | Examples | Clear | AC1–AC10 |
| C5 | Data and lifecycle | Clear | read only |
| C6 | States and transitions | N/A | no state change |
| C7 | UX flow and list mode | Clear | Q2, Q4; list modes unchanged (infinite, tracking-simplify BR24) |
| C8 | Errors and edge cases | Clear | AC6, AC7 |
| C9 | Integrations | N/A | none |
| C10 | Security and abuse | Clear | AB1, AB2 |
| C11 | Performance | Clear | D09 batched read |
| C12 | Migration and rollout | Clear | no migration; additive response fields; the `PUT /:poSlug/eta` body changes (web and API deploy together) |
| C13 | Reporting and export | N/A | no export (non-goal) |

## Clarifications

### Session 2027-01-02

- Q → "ETA lebih dari 1" means? → ETA per shipment (workbook `ETA SHIP 1/2/3`), not ETA revisions.
- Q → Which lists? → PO Tracking first tab, PO Tracking `Riwayat`, and PO Delivery.
- Q → The cell of a PO with a quantity not shipped? → Shipments plus one `Belum dikirim` line with the PO ETA.
- Q → What changes on PO Delivery? → The user asked discovery to read the workbook behavior and propose it.
- Q1 → Order of `Kirim n`? → Entry order (workbook `SHIP n`); the number does not change when a later shipment arrives first.
- Q2 → Lines per cell? → At most 3 shipment lines and `+n pengiriman lain`, which opens the ERP PO Delivery detail. The workbook is a reference only; the ERP never links to it.
- Q3 → PO Delivery? → `Kirim n dari N` under the PO number; the ETA column keeps one date.
- Q4 → An arrived shipment line? → ETA and arrival date.
- Design Q → Where do the shipment ETAs go? → Three columns `ETA 1 | ETA 2 | ETA 3`, as the workbook; they replace `ETA Terbaru` (user: "kenapa tidak jadi ETA saja nanti ETA 1 | ETA 2 | ETA 3"). This supersedes the one-cell list of Q2.
- Design Q → Where does the PO ETA of "Belum dikirim" go? → The first empty `ETA n` column (muted, `Belum dikirim`).
- Design Q → More than 3 shipments? → `+n lainnya` in `ETA 3`, to the ERP PO Delivery detail.
- Q → Input as days? → The user wants every ETA input as whole days with the date computed. The shipment ETA already is (ship date + transit days). `Ubah ETA` PO changes in this job to `Lead time (hari)` from the PO date.
- ASSUMPTION A1 → `Lead time (hari)` bound 0–365, the bound of transit days (termin-tracking BR26).

## Ready

Ready: 2027-01-02, user (mikaeladityan.99). Next: SA writes the `ui.md` requirements (feature-design part A).

SA hand-off (2027-01-02): part A self-review PASS. Every user answer is in the README and `ui.md` (Clarifications
Q1–Q4, the design questions, and the days input); each AC is a black box case; `ui.md` has the decisions table before the
`Elements` tables, and no empty permission cell. One ASSUMPTION (A1, bound 0–365). Open for ARC: the contract lock must stay
additive for `apps/api` (L212), so the days request needs a transitional schema and a removal task. SA executor:
claude:opus-5-5 (this session). Next: ARC (mikaeladityan.99).

## Open questions

None.
