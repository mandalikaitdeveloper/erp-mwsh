# Inventory — Item master — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/inventory/fg/`, `apps/web/src/features/inventory/rm/`.
Routes: `apps/web/src/app/(application)/inventory/fg/`, `.../inventory/rm/`. UIT document: `docs/testing/item-master-fe-uit.md`.

Two menus stay (user decision Q6). Each menu is a role filter on `items`. A dual-role item is one row in both
menus; a change in one menu shows in the other (IM20, [flow.md#refresh-both-views-im20](flow.md#refresh-both-views-im20)).

## Screens

| Route | Floorplan (DS-F01) | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|---|
| `/inventory/fg` ("Daftar Produk") | list report | Items with an active FG role | `inventory:fg:read` | Tambah Produk (`fg:write`); row: Ubah, Ubah status, Tambah peran RM (`rm:write`), Hapus peran RM (`rm:delete`), Pindahkan ke Sampah (matrix, api.md) | implemented (changed) |
| `/inventory/rm` ("Daftar RM") | list report | Items with an active RM role | `inventory:rm:read` | Tambah RM (`rm:write`); row: Ubah, Ubah status, Tambah peran FG (`fg:write`), Hapus peran FG (`fg:delete`), Pindahkan ke Sampah | implemented (changed) |
| `/inventory/fg/builder`, `/import`, `/stock`; `/inventory/rm/import`, `/stock` | unchanged | Existing flows on `items` | existing | existing | implemented (changed) |

Keys are written without the `inventory:` prefix in the actions column. A row action is hidden when the user lacks
every key it needs; the server stays the authority.

## Wireframes

### FG list `/inventory/fg`

```wireframe
Sidebar @sidebar | Daftar Produk @primary                     + Tambah Produk @primary
Cari | Status: Aktif, New Launching, Discontinue | Kategori
Table @table: SKU | Nama | Kategori | Status | Peran: "FG" / "FG + RM" @muted | Aksi
< 1 2 3 > @muted
```

### Row action menu (FG list)

```wireframe
Ubah
Ubah status
Tambah peran RM        (hidden when the RM role is active or the user lacks rm:write)
Hapus peran RM         (shown for an active RM role and rm:delete)
Pindahkan ke Sampah @destructive
```

The RM list mirrors this with "Tambah peran FG" and "Hapus peran FG".

### Create dialog

The create dialog keeps its current fields and one role (user decision on review r1 F23, DS-F04). A second role
comes from the row action after the item exists.

### "Tambah peran RM" dialog

```wireframe
Tambah peran RM — {nama}
Stok minimum
Batal | Tambah @primary
```

"Tambah peran FG" asks the FG role fields: Ukuran, Gender. It replaces the paired RM dialog
(`components/form/paired-rm-section.tsx`, `create-paired-rm-fields.tsx`). The paired FG stock setting
(`rm-recommendation-fields.tsx`) is removed.

## Wording (Indonesian UI)

| Situation | Text |
|---|---|
| Identity label | "SKU" in both menus: table column, forms, filters, import and export headers (IM1b). Replaces "Kode" (FG) and "Barcode" (RM) |
| Role badge | "FG", "RM", "FG + RM" |
| Status labels | "Aktif", "New Launching", "Discontinue" (`fg.labels.ts`; "Pending" and "Favorit" removed) |
| Add role success (toast) | "Peran RM ditambahkan." / "Peran FG ditambahkan." |
| Remove role confirm (ConfirmDialog) | "Hapus peran RM dari {nama}? Barang tetap ada di Daftar Produk." |
| Last role (409) | "Peran terakhir tidak bisa dihapus. Pindahkan barang ke Sampah." |
| Role still used (409) | "Peran RM masih dipakai di PO, Work Order, resep, atau QC. Peran tidak bisa dihapus." |
| Trash a dual-role item (ConfirmDialog) | "Barang ini juga ada di Daftar RM. Pindahkan ke Sampah dari kedua menu?" |
| Missing key of the other role (403) | "Anda tidak punya akses untuk mengubah barang ini di kedua menu." |

## List loading mode (FD04)

No new list screen. The lists keep their current mode.

| Screen | Mode | Page size | Decided |
|---|---|---|---|
| FG list | paged (`use.fg.ts:367`, `take` default 25) | 25 | 2026-11-14, user (Q6: keep the menus) |
| RM list | paged, current default <!-- verify in the plan --> | current | 2026-11-14, user (Q6) |

## FG stock view

The FG stock table (`/inventory/fg/stock`) gains a "HOLD" column next to "GOOD" and "REJECT" for dual-role items held in QC (AC13). Physical = GOOD + HOLD + REJECT.

## Status badges elsewhere

Only `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE`: `features/outlet/safety-stock/format.ts`, `components/columns.tsx`,
`components/scope-panel.tsx`, `features/forecast/rm/components/rm-filter-row.tsx`.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Create FG / Create RM | current fields; status values from `ItemStatus` | 409 SKU → `sku` | implemented |
| Add role | fields of the added role | 409 → toast; 404 → toast and list refresh; 403 → toast | implemented |

## States

Standard loading, empty, error, and no-permission states (`docs/DESIGN.md`). A user with one read key sees one
menu; the role badge still shows "FG + RM".

## Barang Umum (Purchase menu)

General items (IM24). Floorplan: list report (DS-F01). Route under the Purchase menu: `/purchase/general-item` (singular; the path `check-parity` expects. The plan T28 first named `/purchase/general-items`). Read `inventory:item:read`; actions Tambah, Ubah, Ubah status, Pindahkan ke Sampah with `inventory:item:write` and `inventory:item:delete`. No role badge, no stock column. Create dialog: SKU, Nama, Satuan, Kategori, Status (one group, DS-F04). Row action "Supplier & Harga" (IM26).

| Screen | Mode | Page size | Decided |
|---|---|---|---|
| Barang Umum | paged | 25 | 2026-11-15, user |

The PO line picker lists role items with the RM or FG role and general items. A general item line shows "Tanpa QC" and has no warehouse stock effect (IM25).
