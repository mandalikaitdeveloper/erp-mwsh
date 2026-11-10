# Daftar Produk

| Screen | Route | Permission | Status |
|---|---|---|---|
| FG list | `/inventory/fg/` | `inventory:fg:read` | implemented |
| Bulk status dialog | FG list selection bar | `inventory:fg:write` | planned |

## Selection bar

```wireframe
Finished Goods
Cari kode atau nama produk | Filter | Aksi
25 terpilih | Ubah Status @primary | Tandai Others | Batal Others | CSV Terpilih | Cetak / PDF Terpilih
Daftar Produk @table
Paginasi @muted
```

Show **Ubah Status** beside the existing actions when the user can edit and has selected FG outside Trash.

Keep pagination and selection behavior from the FG list. When the count exceeds the limit, disable **Ubah Status** and show **Maksimal 500 produk per perubahan**.

## Bulk status dialog

```wireframe
Ubah Status Produk
25 produk terpilih
Status baru | Pilih status
Batal @muted | Ubah Status @primary
```

Show the number of selected FG and the same five status labels as the row action. Require a status choice before confirmation.

Send the selection shown in the dialog when the user confirms. Close the dialog if the selection or access context changes before confirmation.

Disable submission while the request runs. On success, close the dialog and show the changed count. Clear the submitted selection if it is still current.

On error, show the failure reason and preserve the selection.
