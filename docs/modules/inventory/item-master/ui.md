# Inventory — Item master — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/inventory/fg/`, `apps/web/src/features/inventory/rm/`.
Routes: `apps/web/src/app/(application)/inventory/fg/`, `.../inventory/rm/`. UIT document: `docs/testing/item-master-fe-uit.md` (planned).

Two menus stay (user decision Q6). Each menu is a role filter on `items`. A dual-role item is one row in both
menus; an edit in one menu shows in the other.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/inventory/fg` (`index.tsx`) | Items with the FG role | `inventory:fg:read` | create (`inventory:fg:write`), edit, status, bulk status, add RM role (`inventory:rm:write`), remove RM role (`inventory:rm:delete`), Trash (`inventory:fg:delete`) | planned (changed) |
| `/inventory/rm` (`index.tsx`) | Items with the RM role | `inventory:rm:read` | create (`inventory:rm:write`), edit, status, add FG role (`inventory:fg:write`), remove FG role (`inventory:fg:delete`), Trash (`inventory:rm:delete`) | planned (changed) |
| `/inventory/fg/builder`, `/import`, `/stock`; `/inventory/rm/import`, `/stock` | Existing flows on `items` | existing | existing | planned (changed) |

## Wireframes

### FG list `/inventory/fg`

```wireframe
Sidebar @sidebar | Daftar Produk @primary
Cari | Status: Aktif, New Launching, Discontinue | Kategori | + Tambah FG @primary
Table @table: Kode | Nama | Kategori | Status | Peran: "FG" / "FG + RM" @muted | Aksi
< 1 2 3 > @muted
```

### Row action menu (FG list)

```wireframe
Ubah
Ubah status
Tambah peran RM        (hidden when the item has the RM role or the user lacks inventory:rm:write)
Hapus peran RM         (shown only for a dual-role item and inventory:rm:delete)
Pindahkan ke Sampah @destructive
```

The RM list mirrors this with "Tambah peran FG" and "Hapus peran FG".

### Create FG dialog

```wireframe
Kode | Nama | Kategori | Satuan | Ukuran | Gender
Status
[ ] Juga dibeli sebagai RM        (shown only with inventory:rm:write)
    Stok minimum                  (shown when ticked)
Batal | Simpan @primary
```

The "Tambah peran RM" dialog replaces the paired RM dialog (`components/form/paired-rm-section.tsx`,
`create-paired-rm-fields.tsx`). The paired FG stock setting field (`rm-recommendation-fields.tsx`) is removed (IM8, IM13).

## Wording (Indonesian UI)

| Situation | Text |
|---|---|
| Role badge | "FG", "RM", "FG + RM" |
| Status labels | "Aktif", "New Launching", "Discontinue" |
| Add role success (toast) | "Peran RM ditambahkan." / "Peran FG ditambahkan." |
| Remove role confirm (ConfirmDialog) | "Hapus peran RM dari {nama}? Barang tetap ada di Daftar Produk." |
| Last role (409) | "Peran terakhir tidak bisa dihapus. Pindahkan barang ke Sampah." |
| Role still used (409) | "Peran RM masih dipakai di PO, resep, atau rekomendasi. Peran tidak bisa dihapus." |
| Trash a dual-role item (ConfirmDialog) | "Barang ini juga ada di Daftar RM. Pindahkan ke Sampah dari kedua menu?" |

## List loading mode (FD04)

No new list screen. The FG and RM lists keep their current mode.

| Screen | Mode | Decided |
|---|---|---|
| FG list | current mode, unchanged | 2026-11-14, user (Q6: keep the menus) |
| RM list | current mode, unchanged | 2026-11-14, user (Q6: keep the menus) |

## Status badges elsewhere

Only `ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE`: `features/outlet/safety-stock/format.ts`, `components/columns.tsx`,
`components/scope-panel.tsx`, `features/forecast/rm/components/rm-filter-row.tsx`. The `FAVOURITE` and `PENDING`
badges are removed.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Create FG / Create RM | item fields + role fields; the second role block | 409 code → `code`; 403 second role → form alert | planned |
| Add role | fields of the added role | 409 → toast; 404 → toast and list refresh | planned |

## States

Standard loading, empty, error, and no-permission states (`docs/DESIGN.md`). A user with only one read key sees only
that menu; the role badge still shows "FG + RM".
