# Daftar Produk

| Screen | Route | Permission | Status |
|---|---|---|---|
| FG list | `/inventory/fg/` | `inventory:fg:read` | implemented |
| Bulk status dialog | FG list selection bar | `inventory:fg:write` | implemented ([plan](../../../plans/2026-11-10-fg-bulk-status.md)) |
| Delete and restore confirm dialogs | FG list row actions | `inventory:fg:delete`, `inventory:fg:write` | implemented ([plan](../../../plans/2026-11-11-fg-trash-paired-rm.md)) |
| RM pasangan in Tambah Produk | Create FG dialog | `inventory:fg:write`; pair choices also need `inventory:rm:write` and `forecast:recipe:write` (picker and proposal also `inventory:rm:read`) | implemented ([plan](../../../plans/2026-11-12-fg-pair-create-delete-option.md)) |
| RM pasangan section | Edit FG dialog | Read: `inventory:fg:write`. Actions: also `inventory:rm:write` and `forecast:recipe:write`; proposal, picker, and **Hubungkan** also `inventory:rm:read` | implemented ([plan](../../../plans/2026-11-11-fg-paired-rm-link.md)) |

## List loading

Use paged loading. Show confirmed Status and Others values in the table as soon as the save succeeds.

Keep the table visible during automatic revalidation. Show the refresh indicator when the user requests a refresh.

Keep pagination available if the current page is empty and other matching products exist.

## FG Grouping label in Nama Produk

Show the group name pill (for example **UNISEX PARFUME**) in every forecast mode. Prodev reads FG Grouping in every mode.

Show **Belum Dikelompokkan** only when FG Forecast is active and the method is Percentage. Only the Percentage run reads FG Grouping. Hide it when the user cannot read the forecast setting (`forecast:read` or `forecast:rm:read`), or while the setting loads or fails. Implemented ([plan](../../../plans/2026-11-26-fg-ungrouped-pill-visibility.md)).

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

The delete dialog shows the checkbox **Hapus RM pasangan juga** (on by default) when the paired RM is live. On: the text adds **RM pasangan "<name>" (<barcode>) juga dipindah ke trash.** Off: the text adds **RM pasangan "<name>" tetap aktif dan dilepas dari produk ini.** The request sends `trash_paired_rm` from the checkbox (TD1). It shows the barcode part only when the barcode is not null.

The restore dialog adds **RM pasangan "<name>" juga dipulihkan.** when the paired RM is in Trash.

The delete toast names the RM that moved. A 409 shows the server message, which lists the FG codes that use the RM.

## RM pasangan section

The section sits in the Edit FG dialog, below the FG fields. It has its own action and its own request. The FG **Update Produk** button does not send the pair.

```wireframe
RM Pasangan
Belum ada RM pasangan @muted
RM dengan barcode FG-001 ditemukan: Kertas Tester FG-001 | Hubungkan
Atau pilih RM lain | Hubungkan
Buat RM dari FG
```

1. Paired FG: show **<name> (<barcode>)** read only. Add the badge **Di Trash** when `paired_rm.is_deleted`. No action.
2. Unpaired FG: query the RM list with the exact `barcode` filter set to the FG code. Show one of three states:
   - No RM has that barcode: no proposal; **Buat RM dari FG** shows.
   - The RM is live, not Others, unpaired, and has the FG unit: propose it with **Hubungkan**.
   - The RM is paired, in Trash, Others, or has another unit: name it with the reason (**sudah berpasangan dengan <FG code>**, or **sudah berpasangan dengan FG di Trash** when `is_paired` is true and `paired_fg` is null, **di Trash**, **Others**, **unitnya berbeda**). No link action for it, and no **Buat RM dari FG**. (README P2, P3, P5.)
3. Unpaired FG: show `RmPicker` with `paired=false` and `is_others=false`, and the **Hubungkan** button.
4. Show **Buat RM dari FG** only when no RM has the FG code as barcode, or when the user has no `inventory:rm:read` (then a 409 shows the server message). Disable it with the hint **Isi unit FG dulu** when the FG has no unit, or **Kode FG lebih dari 50 karakter; hubungkan RM yang ada** when the code is too long.
5. **Hubungkan** and **Buat RM dari FG** use the `outline` variant: **Update Produk** is the one primary action of the dialog (DS-B01). The section is the last block of the dialog body (DS-F04: the dialog test still holds).
6. Confirm each action with `ConfirmDialog`, because the UI has no unpair. The title asks the action and names the RM: **Hubungkan RM <name>?** or **Buat RM dari <FG code>?** (DS-W04). The text names the RM and says **RM akan ditambahkan ke resep dengan jumlah 1 jika belum ada di resep.**
7. On success, show a toast and keep the dialog open with the read-only state. On 409 or 422, show the server message. For `RM_BARCODE_TAKEN`, name the RM from the details when they exist.
8. Hide the actions without `inventory:rm:write` or `forecast:recipe:write`. Without `inventory:rm:read`, hide the proposal, the picker, and **Hubungkan**; keep **Buat RM dari FG**.
9. The server refuses an RM with another unit (P2, 422 `PAIR_UNIT_MISMATCH`). The picker shows the RM unit under each option so the user can see it first.

## Pair invariant in the edit dialogs and imports

The FG and RM edit dialogs show the server message of 422 `PAIR_UNIT_LOCKED`: the unit message on the unit field, the Others message on **Others** for an RM. The import previews show the row error in the existing error column. No new control.

## RM pasangan in Tambah Produk

A block **RM Pasangan** at the end of the create form, with a shadcn `Select` of three choices (DS-O02 allows a select for 2–12 options; the kit has no radio component, and a new one would add a dependency): **Tanpa RM pasangan** (default), **Hubungkan RM yang ada**, **Buat RM dari FG**. The choice is not a request field: the block reads it from `paired_rm` and writes `paired_rm`.

- **Hubungkan RM yang ada** shows `RmPicker` (`paired=false`, unit under each option) and proposes the RM whose barcode equals the typed code exactly (the same proposal query as the edit section, debounced).
- **Buat RM dari FG** shows **RM baru memakai nama, unit, dan kode produk ini sebagai barcode.** Disable it with the edit section hints (no unit is PCS on the server, so only the code over 50 characters blocks).
- The note **RM akan ditambahkan ke resep dengan jumlah 1.** shows under the two pair choices.
- **Tambah Produk** stays the one primary action and sends the FG and the pair in one request. A pair error shows its server message at the block (no FG is created).
- Without the pair keys, the block does not show. Without `inventory:rm:read`, only **Tanpa RM pasangan** and **Buat RM dari FG** show.

## Paired FG stock setting

Status: implemented ([plan](../../../plans/2026-11-12-rm-paired-fg-stock.md)).

```wireframe
Rekomendasi RM
[x] Hitung stok FG di Rekomendasi RM
Stok FG produk ini dihitung sebagai stok RM pasangan di Rekomendasi RM. @muted
Berlaku setelah FG punya RM pasangan. @muted
```

1. The switch is the only field of its own section **Rekomendasi RM**, placed after "Parameter Perencanaan" in Create FG and Edit FG and in the FG Builder product step. It is not inside "Parameter Perencanaan": that section needs `inventory:fg:write` and `inventory:fg:forecast:write` (`apps/web/src/features/inventory/fg/components/form/fg-form-fields.tsx:125`, `apps/web/src/features/inventory/fg/builder/components/step-product.tsx:113`). The form submit sends it: **Simpan Produk** (Create FG), **Update Produk** (Edit FG), or the FG Builder submit.
2. Use the shadcn `Switch` through the form field wrapper; no native checkbox (DS-N01). Default off in Create FG and FG Builder.
3. Show the hint **Berlaku setelah FG punya RM pasangan** when the FG has no paired RM: in Create FG while the **RM Pasangan** choice is **Tanpa RM pasangan** (it hides for **Hubungkan RM yang ada** and **Buat RM dari FG**, amendment A2 of the plan), in FG Builder when **Buat RM pasangan** is not checked, in Edit FG when `paired_rm` is null (README F2).
4. Show the section to a holder of `inventory:fg:write` (README F1); `inventory:fg:forecast:write` is not needed. The backend does not strip or refuse the field for a caller without `inventory:fg:forecast:write`.
