# PO discount as a deduction — UI

UIT document: [`docs/testing/purchase-po-discount-fe-uit.md`](../../../testing/purchase-po-discount-fe-uit.md). Status of every screen below: implemented.
No new route, no new list screen, no new permission gate.

## Master "Jenis Biaya" form dialog

- "Perlakuan" gets the option "Diskon", with the help text "Mengurangi nilai barang dan
  tagihan supplier".
- With "Diskon" selected, "Ditagih oleh" is set to "Supplier" and is disabled.
- The list shows "Diskon" in the "Perlakuan" column.

```wireframe
Edit Jenis Biaya @primary
Nama: Diskon
Perlakuan: Diskon | Ditagih oleh: Supplier (terkunci) @muted
Tipe default | Persen default
Batal @muted | Simpan @primary
```

## PO editor and amend drawer, section "Biaya Tambahan"

- The user picks the category "Diskon" and types a positive value, percent or amount.
- The row amount shows a minus sign, for example "− Rp 100.000".
- The summary shows the line "Diskon" under the subtotal. The other percent rows show the
  amount from subtotal minus discount.
- When the discounts are more than the subtotal, the section shows "Diskon melebihi nilai
  barang" and the server error maps to the charge rows.
- A negative value shows the existing field error.
- Amend drawer only: when a charge row has a category that is not active, the section shows
  "Jenis biaya nonaktif memakai perlakuan tersimpan pada pratinjau. Nilai akhir dihitung oleh
  server." The browser cannot read the master pair of an inactive category (README BR8); the
  saved totals come from the server.

```wireframe
Biaya Tambahan | + Tambah Biaya @muted
Diskon | Label: Diskon | Nominal | 100000 | − Rp 100.000
PPN Lokal 11% | Label: PPN | Persentase | 11 | Rp 99.000
Subtotal Rp 1.000.000
Diskon − Rp 100.000
Tagihan supplier Rp 999.000 @primary
```

## PO detail

- The charge list shows a discount row with a minus amount.
- The charge breakdown card gets the line "Diskon", read from `charge_discount`. Its landed
  cost line is a summary on the PO: it shows `charge_breakdown.landed_cost`, which already has
  the deduction. This change does not alter stock valuation.

## PO print

- "Biaya Tambahan" lists a discount row with a minus amount.
- TOTAL equals the supplier payable.
