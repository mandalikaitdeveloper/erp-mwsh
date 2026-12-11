# Purchase — Shipment arrival in one form — Data

Status: implemented (`docs/plans/2026-12-11-qc-arrival-single-form.md`, branch `feature/qc-arrival-single-form`)

## Changes

| Table | Change | Rule |
|---|---|---|
| `purchase_tracking_shipments` | add `note VARCHAR(500) NULL`, CHECK `note IS NULL OR btrim(note) <> ''` | BR12 |
| `purchase_tracking_shipments` | `arrived_on` now means ATA: written only by the `Terima Fisik` transaction | BR16 |
| `purchase_tracking_po_remarks` (new) | `po_id` PK and FK to `purchase_orders` (Restrict), `remark VARCHAR(1000) NOT NULL`, `version INT NOT NULL CHECK (version >= 1)`, `updated_by VARCHAR(100)`, `updated_at` | BR21 |
| `purchase_tracking_changes` | new `target` value `REMARK` (operation `SET`): migration `20261211090100_tracking_change_target_remark` widens the CHECK `purchase_tracking_changes_target_valid` (L525); shipment changes store `note` in `reason` | BR12, BR21 |
| `qc_incomings` | no column change; an incoming with `tracking_shipment_id` is owned by its shipment | BR5, BR8 |

The destination per item, the SJ fields, and the attachments stay on `qc_incomings`,
`qc_incoming_items`, and `qc_attachments` (arrival-document part B). The shipment reads them
through `tracking_shipment_id`; nothing is copied.

## Invariants

| ID | Invariant | Enforced by |
|---|---|---|
| I1 | One shipment has at most one incoming | existing unique `qc_incomings.tracking_shipment_id` |
| I2 | An `AWAITING_RECEIPT` incoming has ≥1 active SJ or Packing List file | existing trigger (arrival-document I2) |
| I3 | `arrived_on >= shipped_on` | existing CHECK `purchase_tracking_shipments_arrival_after_shipping` |
| I4 | A shipment with an incoming has `shipped_on` | service (BR3); migration check below |
| I5 | `arrived_on` is not null exactly when the linked incoming has a receipt | service (receive transaction); migration below |
| I6 | The incoming items equal the shipment items until the receive | service (same transaction, BR5) |

QC attachment upload and delete on a linked incoming stay allowed before the receive (`qc:incoming:create`, arrival-document BR5). The attachments belong to the incoming; the shipment reads them live through `tracking_shipment_id`, so an attachment change does not raise the shipment `revision` (BE security review BE-SEC-05, accepted).

I4–I6 stay service rules: a DB trigger across the purchase and QC tables would couple the two
modules in SQL. Tests cover them (plan).

## Data migration (data-preserving)

The production database is never reset; the migration only updates `arrived_on` and adds
objects.

Two migrations implement it: `20261211090000_shipment_arrival_note_po_remark` (the pre-check first,
then the DDL and the data steps) and `20261211090100_tracking_change_target_remark` (the journal
CHECK for `REMARK`, added after T10, L525).

1. Pre-check: count shipments whose incoming has a receipt with `received_on < shipped_on`. The
   migration raises an exception when the count is above 0, so the deploy stops before any
   change. Rehearse it on a clone of production first.
2. For each shipment with an incoming in `QUANTITY_CHECK`, `QUALITY_CHECK`, or
   `INSPECTION_COMPLETED`: `arrived_on = received_on` of the incoming.
3. For each other shipment (no incoming, `AWAITING_RECEIPT`, or `CANCELLED`): `arrived_on = NULL`.
   The old `Tandai Tiba` date stays in `purchase_tracking_changes` (`after.arrived_on`) (BR16, AC22).
4. Add the `note` column and the remark table.

Old `Tandai Tiba` rows set `shipped_on` from the arrival date when it was empty; those values stay.

## Shippable quantity (BR13)

Open shipped quantity per PO Item = Σ quantity of shipments with `arrived_on IS NULL` **and no
`AWAITING_RECEIPT` incoming**. A shipment with such an incoming is counted in
`active_incoming_qty` of the coverage. A received shipment is counted in the receipt coverage.
Change `loadOpenShippedByItem` (`tracking.service.ts:193-207`) only; the coverage CTE stays.

## Test and script deletes (L290)

About 10 test files and `apps/api/src/test/setup.ts` delete `purchase_orders` rows. The Restrict
FK of `purchase_tracking_po_remarks` refuses such a delete while a remark row exists. Add the
table to the reset order in `setup.ts`, before `purchase_orders`, and delete remark rows first in
every fixture that creates one.

## Delete strategy

No delete. Shipments, remarks, and incomings are kept (tracking BR27). The remark text can be
cleared; its history stays (D11).
