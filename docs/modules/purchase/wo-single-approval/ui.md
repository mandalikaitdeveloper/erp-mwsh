# One approval at the WO — UI

UIT document: `docs/testing/purchase-wo-single-approval-fe-uit.md`.

## Recommendation table (`/forecast/rm`, Rekomendasi tab)

- The left selection column serves reports, planning actions, and Work Order approval.
- The selection toolbar enables approval when every selected row is on the current page and has an eligible WO.
- Eligibility requires a `Pending` WO in an open period and `candidate-approve` for its purchase category.
- If the selection includes other rows, the toolbar explains why and offers "Sisakan n WO".
  This action updates the shared selection. The user can then open the confirmation.
- Choose one purchase category if several qualify. Each approval covers up to 100 WO in that category.
- The confirmation lists the same count as the toolbar and shows each WO ID, material, and quantity.
- If a WO changes while the dialog is open, close the dialog and review the latest data before submitting.
- After submission, the toast gives success and failure counts. Failed rows show the message in Status WO.
- The selection stays available for reports and planning after approval.

```wireframe
2 RM dipilih   [ CSV Terpilih ]   [ Approve 2 WO ]
--------------------------------------------------
[x] RM-001  Biang A   Qty 120  Pending   Lokal
[x] RM-004  Biang B   Qty  80  Pending   Lokal
[ ] RM-007  Biang C   Qty  40  Approved  Lokal
```

## Purchase Draft candidate panel

The candidate list has its own approval checkboxes and "Approve terpilih" action.
Its selection holds one category and up to 100 eligible rows. Both screens use the same approval endpoint.

## PO editor

- Line editor: when a WO line quantity differs from `item_extras[<item slug>].wo_open_qty` (more or
  less), the "Alasan qty beda WO" field shows. The submit checklist marks it missing while empty (README BR6).
  It is the only reason a quantity difference needs (user decision 2026-11-02). The override reason field
  shows while the user edits the price ("Alasan Override Harga") or when the server returns an override error
  ("Alasan Override"). The server asks it when the price differs from the master price or when no master price
  exists (`po.service.ts`); the form asks it for a changed price and for a PO currency that differs from the supplier.
- Charges section: a "Tanpa biaya tambahan" switch, enabled only when the PO has no charge rows.
- Tax: a "Non-PPN" switch, enabled only when the PO has no `INPUT_VAT` charge.

## Submit dialog ("Terbitkan PO" when the flag is off, "Ajukan Approval" when on)

```wireframe
Kelengkapan PO
 ✓ Supplier dan item
 ✓ Gudang tujuan
 ✗ Tanggal kirim
 ✓ Termin pembayaran
 ✓ Biaya tambahan
 ✗ PPN
Setelah terbit, PO hanya dapat diubah oleh pengguna dengan akses "Ubah PO".
                       [Batal] [Terbitkan PO (disabled)]
```

The checklist reads `completeness_missing` of the PO detail. It is UX only. The server gate (README BR5) decides. A 422 `PO_INCOMPLETE` maps each
missing key to its form field; an item key carries the item slug, and the form finds the row by slug.

## PO detail and print

- The timeline labels the `APPROVED` entry "Terbit tanpa approval" when `published_without_approval` is `true`.
- Each line shows `item_extras[<item slug>].manual_reason`, when set, under the quantity. `po-print.ts` prints it in the line notes.
- When the flag is off: a DRAFT PO shows no approval step. A PO in `PENDING_APPROVAL` keeps the
  approve and correction controls for an eligible approver (`viewer_can_decide`, README BR4).
  The approval inbox menu shows only while at least one PO is pending.
- "Ubah PO" shows only with the `amend` key.
- Amend drawer (`components/actions/amend-drawer.tsx`): the charges section gets the same
  "Tanpa biaya tambahan" and "Non-PPN" switches as the editor, with defaults from the PO detail.
  Adding a charge turns the matching switch off. `amend-form.ts` holds the two values, and
  `po-amend-payload.ts` sends a flag only when it differs from the stored value. A flag change alone
  counts as a change, so the save button enables for it.
- "Terbitkan PO" (flag off) shows only with the `publish` key; without it the submit button is hidden and a note says "Anda tidak punya akses menerbitkan PO".

## List mode

No new list screen. Existing screens keep their mode.
