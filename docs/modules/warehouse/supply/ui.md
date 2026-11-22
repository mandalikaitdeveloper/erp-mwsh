# Warehouse supply — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/warehouse/`. Route:
`apps/web/src/app/(application)/warehouse/$slug/index.tsx` (unchanged). QA report (black box per
AC): [`docs/qa/2026-11-22-warehouse-transfer.md`](../../../qa/2026-11-22-warehouse-transfer.md).
Every item below is planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md).

The transfer form side of the relation (Gudang tujuan options and the empty text) is in
[transfer/ui.md](../transfer/ui.md) → Revision 2026-11-22.

Design decisions (`frontend-design` steps 1–8):

- Task: the master data owner sets which Warehouses supply which, a few times per year; every
  reader checks it before a transfer.
- Floorplan: Detail Gudang stays an object page (DS-F01). The new card is a section of it.
- Create or edit: a dialog. One field, one group, no line items (DS-F04).
- Control: a multi-select combobox, because the option count is about 5–50 Warehouses (DS-O02).
- Actions: each section has one text button "Ubah" in its header; the dialog has one primary
  action "Simpan" (DS-B01). No confirm: the change destroys no document (DS-M03).
- Messages: success is a toast; a 400 or 422 goes to the field; a 403 is an error toast (DS-M01).

## Screen flow

```mermaid
flowchart LR
  wh["/warehouse/$slug Detail Gudang"] -->|"Ubah (Dipasok dari)"| from{{"Dialog Ubah Gudang Pemasok"}}
  wh -->|"Ubah (Gudang yang Dipasok)"| to{{"Dialog Ubah Gudang yang Dipasok"}}
  from -->|"Simpan"| wh
  to -->|"Simpan"| wh
  form["/warehouse/transfer/new"] -->|"Buka Detail Gudang"| wh
```

Entry per actor: every reader enters at Detail Gudang. The master data owner ("Kelola master") sees
the "Ubah" buttons. A maker enters from the transfer form when the source supplies no Warehouse.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse/$slug` (existing; new card "Jaringan Pasokan Gudang") | Show and change the relation of one Warehouse | warehouse read access of the Warehouse (access-scope) | change either side (`warehouse:update` and `warehouse:read`) | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |

## Elements

### Detail Gudang `/warehouse/$slug` — card "Jaringan Pasokan Gudang"

Floorplan: object page (existing). The card comes right after "Outlet Yang Disuplai" and before
"Stok", so the two supply relations sit together (README BR7). It shows only for a Warehouse with
the `STANDARD` stock role that is not in the trash.

```wireframe
Detail Gudang: Gudang RM Utama @primary
Outlet Yang Disuplai (existing)
Jaringan Pasokan Gudang
Dipasok dari (1) | Ubah @muted
Gudang Pusat RM @muted
Gudang yang Dipasok (2) | Ubah @muted
Gudang Produksi | Gudang Cabang SBY @muted
Stok (existing)
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Dipasok dari (count) | `supplied_from[]`: `name`, `type` as a badge, sorted by name; each name links to `/warehouse/<slug>` only for a reader with `warehouse:read` (all scope), else plain text | read → `GET /api/app/warehouse/:slug` | warehouse read access | AC1, AC9 |
| Gudang yang Dipasok (count) | `supplies_to[]`: same fields | same read | warehouse read access | AC1, AC2, AC8 |
| Ubah (Dipasok dari) | – | → Dialog Ubah Gudang Pemasok | `warehouse:update` and `warehouse:read` (hidden otherwise) | AC1, AC5, AC9 |
| Ubah (Gudang yang Dipasok) | – | → Dialog Ubah Gudang yang Dipasok | `warehouse:update` and `warehouse:read` (hidden otherwise) | AC2, AC5 |
| Outlet Yang Disuplai (existing) | unchanged | unchanged | unchanged | AC8 |

### Dialog "Ubah Gudang Pemasok" and dialog "Ubah Gudang yang Dipasok"

Floorplan: dialog with one field (DS-F04). The two dialogs have the same layout; only the title, the
field label, and the request field differ.

```wireframe
Ubah Gudang Pemasok
Gudang Pemasok: [Gudang Pusat RM x] | Cari gudang @muted
Hanya gudang STANDARD dengan tipe yang sama yang dapat dipilih. @muted
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Field "Gudang Pemasok" (dialog "Ubah Gudang Pemasok") or "Gudang yang Dipasok" (other dialog) | multi-select of Warehouse `name` and `type`; options: `STANDARD`, not trashed, not this Warehouse, sharing a type with this Warehouse; preselected with the current side | options → `GET /api/app/warehouse?stock_role=STANDARD&take=500` | `warehouse:read` | AC1–AC4 |
| Helper text | "Hanya gudang STANDARD dengan tipe yang sama yang dapat dipilih." | – | – | AC3, AC4 |
| Simpan | – | `PUT /api/app/warehouse/:slug` with only `supplied_from_warehouse_slugs` or only `supplies_to_warehouse_slugs` | `warehouse:update` and `warehouse:read` | AC1–AC5 |
| Batal | – | close; no request | – | – |

## Permission matrix

Roles: the levels of the panel "Gudang" (access-scope `ui.md`). A system position is allowed
everywhere.

| Action (permission) | Semua gudang + Kelola master | Semua gudang + Lihat data | Gudang tertentu B + Lihat data | Tidak ada akses |
|---|---|---|---|---|
| see both lists of B (`warehouse:read` or `warehouse:read:b`) | allow | allow | allow (names as text) | deny |
| see both lists of A (outside the scope of the third Role) | allow | allow | deny (404) | deny |
| change either side (`warehouse:update` and `warehouse:read`) | allow | deny | deny | deny |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Ubah Gudang Pemasok | `supplied_from_warehouse_slugs` | 400 `WAREHOUSE_SUPPLY_INVALID` and 422 → the field; 403 → error toast; 404 → error toast and the detail reloads | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Ubah Gudang yang Dipasok | `supplies_to_warehouse_slugs` | same | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |

## States

- Dipasok dari, empty: "Gudang ini belum punya gudang pemasok."
- Gudang yang Dipasok, empty: "Gudang ini belum memasok gudang lain."
- Dialog options loading: the field shows "Memuat..." and stays disabled; Simpan is disabled
  only while the request runs.
- Dialog options, no Warehouse fits: "Tidak ada gudang lain yang dapat dipilih."
- Save success: toast "Gudang pemasok disimpan." or "Gudang yang dipasok disimpan."; the detail
  reloads.
- Soft delete refused (409 `WAREHOUSE_HAS_SUPPLY`): error toast with the server message, for example
  "Gudang masih terhubung di jaringan pasokan: Gudang Cabang SBY. Keluarkan hubungan itu dulu."
