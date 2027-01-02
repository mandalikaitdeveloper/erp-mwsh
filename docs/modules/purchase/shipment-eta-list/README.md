# PO Tracking lists: ETA per shipment

Status: discovery (Standard, delta)
Owner modules: backend `apps/api/src/modules/application/purchase/tracking/`, contract `packages/shared/src/purchase/tracking/`, frontend `apps/web/src/features/purchase/tracking/`
Base path: `/api/app/purchase/tracking`
Plans: PENDING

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
- **Non-goals.** No new shipment data, no change to how an ETA is entered or revised (tracking-simplify BR7, BR8, BR22), no
  ETA revision history in the list (it stays on the detail), no export, no link to the workbook (a reference only, user 2027-01-02), no shipment shared by several POs (one shipment
  stays per PO, the same `No. Referensi / BL` links them), no change to the cards, indicators, or `Terlambat` rules.
- **Affected modules and data.** Purchase tracking list and history reads, PO Delivery list. Reads only:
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

Recommendation: keep the data and rules. Add a read-only list of shipment ETAs per PO to the PO Tracking list and history
rows, and a shipment number per PO to PO Delivery. Reason: the ERP already stores each shipment with its ETA and ATA; only
the lists hide them.

## Actors and permissions

| Actor | Action | Permission | Scope | Status |
| --- | --- | --- | --- | --- |
| Purchasing | Read the PO Tracking list, `Riwayat`, and PO Delivery | `purchase:tracking:read` + PO category read | PO categories the actor reads | existing keys |

## Scope

- PO Tracking first tab: column `ETA` shows one line per shipment and one line for the quantity not shipped yet.
- PO Tracking `Riwayat`: the same column, so a closed PO shows its shipment ETAs and arrivals.
- PO Delivery: each row shows its shipment number in its PO.

## Business rules

| ID | Rule | Source | Layer | Status |
| --- | --- | --- | --- | --- |
| BR1 | The list row of a PO in PO Tracking (first tab and `Riwayat`) lists every shipment of the PO with its number (`Kirim n`), its ETA, and its ATA when it arrived (`Tiba <date>`). A shipment without an ETA shows the missing-ETA label. | user 2027-01-02 (ETA per shipment, all three lists; Q4 ETA and arrival date); workbook `ETA SHIP n`, `ATA SHIP n` | contract, service, UI | agreed |
| BR2 | The shipment number `n` counts the shipments of one PO in entry order, from 1. It does not change when a later shipment arrives first. | workbook (entry order, 7 rows where `SHIP 2` arrives first) | service | agreed (Q1) |
| BR3 | While the PO has a "Belum dikirim" quantity above 0 (tracking-simplify BR14) and is active, the list adds one line `Belum dikirim` with the latest PO ETA (tracking-simplify BR23). | user 2027-01-02 ("Pengiriman + sisa") | service, UI | agreed |
| BR4 | The cell shows at most 3 shipment lines and a `+n pengiriman lain` link to the PO Delivery detail when the PO has more. | workbook (up to 8 shipments per PO); DS-G (dense list); user 2027-01-02 (Q2: the link opens the ERP PO Delivery detail; the workbook is a reference only, never linked) | UI | agreed |
| BR5 | A PO Delivery row shows `Kirim n dari N` for its shipment, with the numbers of BR2. | user 2027-01-02 (delegated to discovery); workbook `SHIP n` | contract, service, UI | agreed (Q3) |
| BR6 | The cards, the indicators, `Terlambat`, and the sort of the lists stay as they are (tracking-simplify BR4, BR6, BR23). | non-goal | service | agreed |

## Acceptance criteria

| ID | BR | Example | Screen | Check |
| --- | --- | --- | --- | --- |
| AC1 | BR1, BR2 | Given a PO with shipment 1 (SEA, ETA 14/03/2026, arrived 20/04/2026) and shipment 2 (AIR, ETA 16/07/2026, not arrived), when the first tab opens, then the ETA cell shows `Kirim 1 · 14/03/2026 · Tiba 20/04/2026` and `Kirim 2 · 16/07/2026`. | `/purchase/tracking` | API + UI test |
| AC2 | BR2 | Given shipment 1 SEA ETA 05/01/2027 and shipment 2 AIR ETA 21/12/2026 entered after it, when the list opens, then shipment 1 stays `Kirim 1`. | `/purchase/tracking` | API test |
| AC3 | BR3 | Given a PO of 10,000 with 6,000 shipped and PO ETA 20/07/2026, when the first tab opens, then the cell also shows `Belum dikirim · 20/07/2026`. | `/purchase/tracking` | API + UI test |
| AC4 | BR3 | Given a PO with every quantity shipped, when the first tab opens, then the cell shows no `Belum dikirim` line. | `/purchase/tracking` | API test |
| AC5 | BR1 | Given a `Selesai` PO with two arrived shipments, when `Riwayat` opens, then the cell shows both lines with their ETA and ATA, not `-`. | `/purchase/tracking?tab=history` | UI test |
| AC6 | BR1 | Given an open shipment without a ship date, when the list opens, then its line shows the missing-ETA label. | `/purchase/tracking` | UI test |
| AC7 | BR4 | Given a PO with 8 shipments, when the list opens, then the cell shows shipments 1–3 and `+5 pengiriman lain`, which opens the PO Delivery detail. | `/purchase/tracking` | UI test |
| AC8 | BR5 | Given a PO with 3 shipments, when PO Delivery opens, then the second shipment row shows `Kirim 2 dari 3`. | `/purchase/delivery` | API + UI test |
| AC9 | BR6 | Given a PO with shipment 2 overdue, when the list opens, then the cards and the `Terlambat` indicator equal the values before this change. | `/purchase/tracking` | API test |
| AC10 | BR1 | Given a reader without a PO category read, when the list opens, then rows of that category and their shipments are not returned. | `/purchase/tracking` | API test |

## Abuse cases

| ID | Case | Guard |
| --- | --- | --- |
| AB1 | A reader sees the shipments of a PO category outside the actor scope. | The shipment list loads only for the PO ids of the scoped page (BR6 of tracking, S05). |
| AB2 | A page of 500 POs with 8 shipments each loads shipments one PO at a time. | One batched read per page (D09). |

## SOP decisions

PENDING (feature-design).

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
| C12 | Migration and rollout | Clear | no migration; additive response fields |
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
- Q4 → An arrived shipment line? → ETA and arrival date: `Kirim 1 · 14/03/2026 · Tiba 20/04/2026`.

## Ready

Ready: 2027-01-02, user (mikaeladityan.99). Next: SA writes the `ui.md` requirements (feature-design part A).

## Open questions

None.
