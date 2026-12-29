# One approval at the WO — UI

UIT document: `docs/testing/purchase-wo-single-approval-fe-uit.md`.

Both screens keep single WO approval: "Review" in Recommendation and "Detail" in Purchase Draft.
Bulk WO approval is added beside it, from the selection toolbar (user decision 2026-11-13, reverses
commit `a1c90231`). Status: implemented ([plan](../../../plans/2026-11-13-wo-bulk-approve-selection.md)).

## Recommendation table (`/forecast/rm`, Rekomendasi tab)

Floorplan: list report (unchanged). The approval is a toolbar action of the selection; the confirmation is a dialog.

- The left selection column serves reports, planning actions, and bulk WO approval (AC24).
- The toolbar shows "Setujui n WO" when a selected row on the current page has a `Pending` WO and the
  user holds `candidate-approve` for its purchase category. With several categories or more than 100
  WO, the button says "Tinjau persetujuan WO".
- The confirmation dialog follows commit `74ee3a29`:
  - The user chooses one purchase category when several qualify.
  - The dialog lists up to 100 WO of that category: WO ID, material, code, and quantity.
  - "Pilihan yang tidak diproses" lists each skipped material and its reason: no WO, WO in
    correction, WO already approved, period finalized, or no permission. It also counts the
    selections on other pages, of other categories, and above 100.
  - When a listed WO changes while the dialog is open, the dialog shows "Pilihan atau data WO
    berubah. Tutup dialog dan tinjau kembali." and disables submit.
- After the call, the toast says "n disetujui, m gagal". A failed row shows its message in Status WO.
- The selection stays for reports and planning after approval.

```wireframe
2 RM dipilih   [ CSV Terpilih ]   [ Atur horizon ]   [ Setujui 2 WO ]   [ Batal pilih ]
--------------------------------------------------
[x] RM-001  Biang A   Qty 120  Pending   Lokal
[x] RM-004  Biang B   Qty  80  Pending   Lokal
[ ] RM-007  Biang C   Qty  40  Approved  Lokal

┌ Konfirmasi persetujuan Work Order ───────────────┐
│ Setujui 2 WO kategori Lokal?                 │
│ Biang A        WO #311 · RM-001 · Qty 120    │
│ Biang B        WO #315 · RM-004 · Qty 80     │
│ Pilihan yang tidak diproses                  │
│ 1 RM dipilih dari halaman lain.              │
│                     [ Batal ] [ Setujui 2 WO ]│
└──────────────────────────────────────────────┘
```

## Purchase Draft candidate panel ("Kebutuhan dari WO")

**Change by PU1** (implemented (`docs/plans/2026-12-28-purchase-draft-po-core.md`), [draft-po-management BR17](../draft-po-management/README.md)): this panel moves
to the page "Kandidat WO Lama" (`/purchase/candidates`) with its selection and bulk WO approval unchanged, for unfinished
legacy units only (recommendation BR27). It is no longer on `/purchase/po` or `/purchase/draft/<category>`.

Floorplan: list report (`/purchase/draft/<category>`, unchanged). The panel is a section of it with its own
filter row and table. The selection toolbar sits between the filter row and the table.

- The table gets the same left selection column as Recommendation (`DataTable` multi-select). It
  replaces the old separate "Pilih Approve" column; the `enableBulkApprove` checkbox column is removed.
- Every row can be selected. The selection works across pages, because the panel loads the whole
  bucket at once. It resets when the period, the category, the search, the status filter, or the sort changes
  (`frontend-design/references/list-and-table.md:14`).
- The toolbar shows "n dipilih", then "Cetak terpilih", "Setujui n WO", and "Batal pilih".
  - "Cetak terpilih" prints only the selected rows with the candidates print (see Print below).
  - "Setujui n WO" shows when a selected row has a `DRAFT` WO without an open correction and the user
    holds `candidate-approve` for the panel's category. The panel has one category, so the dialog
    has no category choice.
  - With more than 100 eligible WO, the button says "Tinjau persetujuan WO", as in Recommendation. The
    dialog lists the first 100 in table order and counts the rest above the limit.
- The confirmation dialog is the Recommendation dialog: up to 100 WO, the skipped rows with their
  reason (WO already approved, WO in correction, above 100), and the changed-data block.
- After the call, the toast says "n disetujui, m gagal". A failed row shows its message under the
  WO status. Approved rows leave the selection; failed rows and rows that were not sent stay selected.

```wireframe
Kebutuhan dari WO                          [ Mei 2026 ] [ Cetak / PDF ]
[ Cari... ] [ Semua status WO ]
3 dipilih   [ Cetak terpilih ]   [ Setujui 2 WO ]   [ Batal pilih ]
--------------------------------------------------------------
[x] Biang A   Supplier X   Qty 120  DRAFT     [Detail]
[x] Biang B   Supplier X   Qty  80  DRAFT     [Detail]
[x] Biang C   Supplier Y   Qty  40  APPROVED  [Detail]
```

## Print (all Purchase prints)

- "Cetak / PDF" and "Cetak terpilih" of the candidate panel, and the print buttons of the PO detail (object page),
  open `print-host.html` in a new tab. The print dialog opens there by itself. The ERP tab stays usable.
- A blocked popup shows "Pop-up diblokir browser. Izinkan pop-up untuk situs ini, lalu klik tombol cetak lagi."
  in the place where each screen shows its print warning today.
- A browser without `BroadcastChannel` or `crypto.randomUUID` gets no popup. The same place shows
  "Browser tidak mendukung cetak. Perbarui browser lalu coba lagi."
- Forecast RM prints behave as before.

## PO editor

- Line editor: when a WO line quantity differs from `item_extras[<item slug>].wo_open_qty` (more or
  less), the "Catatan qty beda WO" field shows. The submit checklist marks it missing while empty (README BR6).
  It is the only reason a quantity difference needs (user decision 2026-11-02). The override reason field
  shows while the user edits the price ("Catatan override harga") or when the server returns an override error
  ("Catatan override"). The server asks it when the price differs from the master price or when no master price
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
