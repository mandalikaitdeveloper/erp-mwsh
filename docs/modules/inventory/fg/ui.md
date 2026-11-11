# Daftar Produk

| Screen | Route | Permission | Status |
|---|---|---|---|
| FG list | `/inventory/fg/` | `inventory:fg:read` | implemented |
| Bulk status dialog | FG list selection bar | `inventory:fg:write` | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| Delete and restore confirm dialogs | FG list row actions | `inventory:fg:delete`, `inventory:fg:write` | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |

## List loading

Use paged loading. Show confirmed Status and Others values in the table as soon as the save succeeds.

Keep the table visible during automatic revalidation. Show the refresh indicator when the user requests a refresh.

Keep pagination available if the current page is empty and other matching products exist.

## Selection bar

```wireframe
Finished Goods
Cari kode atau nama produk | Filter | Aksi
25 terpilih | Ubah Status @primary | Tandai Others | Batal Others | CSV Terpilih | Cetak / PDF Terpilih
Daftar Produk @table
Paginasi @muted
```

Show **Ubah Status** beside the existing actions when the user can edit and has selected FG outside Trash.

Keep pagination and selection behavior from the FG list. Status uses all checked rows. The Others buttons act on checked rows on the current page. When the count exceeds the limit, disable **Ubah Status** and show **Maksimal 500 produk per perubahan**.

## Bulk status dialog

```wireframe
Ubah Status Produk
25 produk terpilih | Dapat mencakup pilihan dari halaman lain
Status baru | Pilih status
Batal @muted | Ubah Status @primary
```

Show the number of selected FG and the same five status labels as the row action. Require a status choice before confirmation.

Use one typed label map in `apps/web/src/features/inventory/fg/fg.labels.ts` for the row action, dialog, and notification.

Send the selection shown in the dialog when the user confirms. Close the dialog if the selection or access context changes before confirmation.

Disable submission while the request runs. On success, close the dialog and show the changed count. Clear the submitted selection if it is still current.

On error, show the failure reason and preserve the selection. For a blocked batch, list the affected FG with each reason.

Show the product code when available. Use the requested slug when the product code is unavailable.

Map `UNAVAILABLE` to **Produk tidak tersedia**. Map `PRODEV_OPEN_MEMBER` to **Status produk terkunci**.

Offer **Keluarkan dari pilihan** to remove the blocking FG from the checked selection and close the dialog. Require confirmation again before a write.

## Delete and restore confirm dialogs

The delete dialog adds **RM pasangan "<name>" (<barcode>) juga dipindah ke trash.** when the paired RM is live. It shows the barcode part only when the barcode is not null.

The restore dialog adds **RM pasangan "<name>" juga dipulihkan.** when the paired RM is in Trash.

The delete toast names the RM that moved. A 409 shows the server message, which lists the FG codes that use the RM.
