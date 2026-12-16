# Warehouse supply — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/warehouse/`. Route:
`apps/web/src/app/(application)/warehouse/$slug/index.tsx` (unchanged). QA report (black box per
AC): [`docs/qa/2026-11-22-warehouse-transfer.md`](../../../qa/2026-11-22-warehouse-transfer.md).
Every item below is implemented (plan `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`).

The transfer form side of the relation (Gudang tujuan options and the empty text) is in
[transfer/ui.md](../transfer/ui.md) → Revision 2026-11-22.

Design decisions (`frontend-design` steps 1–8):

- Task: the master data owner sets which Warehouses supply which, a few times per year; every
  reader checks it before a transfer.
- Floorplan: Detail Gudang stays an object page (DS-F01). The relation is its tab "Jaringan Pasokan".
- Create or edit: a dialog. One field, one group, no line items (DS-F04).
- Control: a multi-select combobox, because the option count is about 5–50 Warehouses (DS-O02).
- Actions: each section has one text button "Ubah" in its header; the dialog has one primary
  action "Simpan" (DS-B01). No confirm: the change destroys no document (DS-M03).
- Messages: success is a toast; a 400 or 422 goes to the field; a 403 is an error toast (DS-M01).

Revision 2026-11-28 ([ux-flow](../ux-flow/ui.md), implemented): "Dipasok dari" has no "Ubah" and the dialog "Ubah Gudang Pemasok" is gone; "Outlet yang Disuplai" gets its own "Ubah" dialog. The rows below that name the "Dipasok dari" edit are history.

Revision 2026-12-15 (S4-2 scope addition, requirements, SA part A; Ready PENDING; README BR9–BR13):

- Detail Gudang header: a badge "Gudang Utama RM" or "Gudang Utama FG" next to the status for the holder (AC16).
- Detail Gudang header action "Jadikan Gudang Utama" for a user with `warehouse:update` and `warehouse:read`
  (hidden otherwise, AC19). It shows only for a live `STANDARD` Warehouse without a mark. It opens a dialog with one
  choice, RM or FG, limited to the types of the Warehouse (BR9). When another Warehouse holds the chosen mark, the
  dialog names it and says the mark moves (BR10). One primary action "Simpan". A 409 `WAREHOUSE_HAS_SUPPLY` shows
  the supplier names in the dialog (BR12, AC21).
- The Gudang list shows the badge in the name column, so the administrator finds the main Warehouses (AC16).
- Tab "Jaringan Pasokan" of a main Warehouse: "Dipasok dari" shows the text "Gudang utama tidak dipasok gudang lain"
  instead of a list (BR12). The dialog "Ubah Gudang yang Dipasok" of another Warehouse does not offer a main
  Warehouse (AC20).
- "Hapus" and the type or role edit of a main Warehouse show the 409 message "Pindahkan gudang utama dulu" (BR13, AC23).
- List loading mode: no new list screen.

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
| `/warehouse/$slug` (tab "Jaringan Pasokan") | Show and change the relation of one Warehouse | warehouse read access of the Warehouse (access-scope) | change either side (`warehouse:update` and `warehouse:read`) | implemented |

## Elements

### Detail Gudang `/warehouse/$slug` — tab "Jaringan Pasokan"

Floorplan: object page with tabs (revision 2026-11-27, plan
`docs/plans/2026-11-27-warehouse-list-detail-layout.md`). The header holds the title, the status,
"Ubah" and "Hapus" (Trash: "Pulihkan"), and the key facts Tipe, Peran Stok, and Toleransi SO. The
tabs are Stok, Transfer Stok, Jaringan Pasokan, and Informasi; `?tab=` keeps the active tab in the
URL. A hidden tab in the URL falls back to the first visible tab.

The tab "Jaringan Pasokan" reads upstream to downstream: "Dipasok dari", then this Warehouse, then
"Gudang yang Dipasok" and "Outlet yang Disuplai" (README BR7). The two Warehouse groups show only
for a Warehouse with the `STANDARD` stock role that is not in the trash; the outlet group always
shows.

```wireframe
Gudang RM Utama [Aktif] | Ubah @muted | Hapus @muted
Tipe: Raw Material | Peran Stok: Standard | Toleransi SO: 2 % Ubah Toleransi @muted
Stok | Transfer Stok | Jaringan Pasokan @primary | Informasi
Dipasok dari (1) | Ubah @muted
Gudang Pusat RM @muted
→ Gudang RM Utama → @primary
Gudang yang Dipasok (2) | Ubah @muted
Gudang Produksi | Gudang Cabang SBY @muted
Outlet yang Disuplai (0) @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Dipasok dari (count) | `supplied_from[]`: `name`, `type` as a badge, sorted by name; each name links to `/warehouse/<slug>` only for a reader with `warehouse:read` (all scope), else plain text | read → `GET /api/app/warehouse/:slug` | warehouse read access | AC1, AC9 |
| Gudang yang Dipasok (count) | `supplies_to[]`: same fields | same read | warehouse read access | AC1, AC2, AC8 |
| Ubah (Dipasok dari) | – | → Dialog Ubah Gudang Pemasok | `warehouse:update` and `warehouse:read` (hidden otherwise) | AC1, AC5, AC9 |
| Ubah (Gudang yang Dipasok) | – | → Dialog Ubah Gudang yang Dipasok | `warehouse:update` and `warehouse:read` (hidden otherwise) | AC2, AC5 |
| Outlet yang Disuplai | `outlets[]`: `name`, `code`, `type`, `priority` | same read | warehouse read access | AC8 |

### Dialog "Ubah Gudang Pemasok" and dialog "Ubah Gudang yang Dipasok"

Floorplan: dialog with one field (DS-F04). The two dialogs have the same layout; only the title, the
field label, and the request field differ.

```wireframe
Ubah Gudang Pemasok
Gudang Pemasok: [Gudang Pusat RM x] | Cari gudang @muted
Hanya gudang STANDARD yang dapat dipilih. @muted
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Field "Gudang Pemasok" (dialog "Ubah Gudang Pemasok") or "Gudang yang Dipasok" (other dialog) | multi-select of Warehouse `name` and `type`; options: `STANDARD`, not trashed, not this Warehouse, of every type (decision l, 2026-12-04); preselected with the current side | options → `GET /api/app/warehouse?stock_role=STANDARD&take=500` | `warehouse:read` | AC1–AC4 |
| Helper text | "Hanya gudang STANDARD yang dapat dipilih." (decision l, 2026-12-04) | – | – | AC3, AC4 |
| Simpan | – | `PUT /api/app/warehouse/:slug` with only `supplied_from_warehouse_slugs` or only `supplies_to_warehouse_slugs` | `warehouse:update` and `warehouse:read` | AC1–AC5 |
| Batal | – | close; no request | – | – |

### Detail Gudang and Gudang list — main mark (S4-2, Revision 2026-12-15)

Status: implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)).

Floorplan: object page (unchanged). One header action and one dialog with one field (DS-F04).

```wireframe
Gudang RM Utama [Aktif] [Gudang Utama RM] | Jadikan Gudang Utama @muted | Ubah @muted | Hapus @muted
Jadikan Gudang Utama
Tipe gudang utama: ( ) RM  ( ) FG
"Gudang Utama RM sekarang: Gudang Pusat RM. Tanda pindah ke gudang ini." @muted
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Badge "Gudang Utama RM" or "Gudang Utama FG" (Detail Gudang header and Gudang list name column) | `main_kind` (null: no badge) | read → `GET /api/app/warehouse/:slug`, `GET /api/app/warehouse` | warehouse read access | AC16 |
| "Jadikan Gudang Utama" (header) | shown only for a live `STANDARD` Warehouse without a mark | → dialog | `warehouse:update` and `warehouse:read` (hidden otherwise) | AC16, AC19 |
| Dialog field "Tipe gudang utama" | RM or FG, only the types in the Warehouse type list (BR9); the name of the current holder of the chosen mark, with the text that the mark moves (BR10) | form state; holder from `GET /api/app/warehouse` (`main_kind`) | `warehouse:read` | AC16, AC17 |
| Dialog "Simpan" | `main_kind`; 422 `WAREHOUSE_MAIN_INVALID` → the field; 409 `WAREHOUSE_HAS_SUPPLY` → the supplier names in the dialog; 409 `CONFLICT` → error toast "Gudang utama sedang berubah, coba lagi" | `POST /api/app/warehouse/:slug/main` | `warehouse:update` and `warehouse:read` | AC16–AC19, AC21 |
| "Dipasok dari" of a main Warehouse | the text "Gudang utama tidak dipasok gudang lain" instead of a list (BR12) | read → `GET /api/app/warehouse/:slug` | warehouse read access | AC20 |
| Options of "Ubah Gudang yang Dipasok" | a main Warehouse is not offered (BR12) | options → `GET /api/app/warehouse?stock_role=STANDARD&take=500` | `warehouse:read` | AC20 |
| "Hapus", type or role edit of a main Warehouse | 409 `WAREHOUSE_MAIN_LOCKED` → error toast "Pindahkan gudang utama dulu" (BR13) | `DELETE /api/app/warehouse/:slug`, `PUT /api/app/warehouse/:slug` | `warehouse:delete`, `warehouse:update` (existing) | AC23 |
| Gudang create and edit form ("Simpan" with "Peran stok" = Gudang QC) | 409 `WAREHOUSE_QC_INCOMING_EXISTS` → field error on "Peran stok": "Gudang QC sudah ada" (po-qc-items BR35); the form stays open | `POST /api/app/warehouse`, `PUT /api/app/warehouse/:slug` | `warehouse:create`, `warehouse:update` (existing) | po-qc-items AC47 |

## Permission matrix

Roles: the levels of the panel "Gudang" (access-scope `ui.md`). A system position is allowed
everywhere.

| Action (permission) | Semua gudang + Kelola master | Semua gudang + Lihat data | Gudang tertentu B + Lihat data | Tidak ada akses |
|---|---|---|---|---|
| see both lists of B (`warehouse:read` or `warehouse:read:b`) | allow | allow | allow (names as text) | deny |
| see both lists of A (outside the scope of the third Role) | allow | allow | deny (404) | deny |
| change either side (`warehouse:update` and `warehouse:read`) | allow | deny | deny | deny |
| set the main mark (`warehouse:update` and `warehouse:read`, all scope) | allow | deny | deny | deny |
| see the main badge (warehouse read access) | allow | allow | allow | deny |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Ubah Gudang Pemasok | `supplied_from_warehouse_slugs` | 400 `WAREHOUSE_SUPPLY_INVALID` and 422 → the field; 403 → error toast; 404 → error toast and the detail reloads | implemented |
| Ubah Gudang yang Dipasok | `supplies_to_warehouse_slugs` | same | implemented |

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
