# Warehouse access scope — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/warehouse/` and
`apps/web/src/features/rbac/`. Routes: `apps/web/src/app/(application)/warehouse/`. QA report
(black box per AC): `docs/qa/<YYYY-MM-DD>-warehouse-access-scope.md`.

This file covers only the screens that the change touches. Endpoints: [api.md](api.md).

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: Gudang"] -->|"warehouse:read or one warehouse key"| list["/warehouse list"]
  list -->|"card"| detail["/warehouse/$slug detail"]
  detail -->|"scroll"| stock["Stok section (warehouse:stock:read)"]
  stock -->|"Periode, Cari, tab FG or RM"| stock
  detail -->|"Hapus"| confirm{{"Hapus Gudang dialog"}}
  confirm -->|"refused: key in use"| detail
  roles["Role sheet (RBAC admin)"] -->|"Hak akses"| editor{{"Role permission editor: panel Gudang"}}
  editor -->|"Cakupan + Level, Simpan"| roles
  editor -->|"refused: Kelola master without Semua gudang (422)"| editor
```

Entry per actor: a Role with a warehouse read key enters at the sidebar. The RBAC administrator
enters at the Role sheet (`docs/modules/rbac/ui.md`).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse` (`app/(application)/warehouse/index.tsx`) | Warehouse list, limited to the actor's scope | `warehouse:read` or one `warehouse:read:<slug>` | create, delete, restore, clean: the action key and `warehouse:read` (BR6, BR7) | implemented (scope); master gate implemented (revision 2026-11-21, [plan](../../../plans/2026-11-20-warehouse-access-scope.md)) |
| `/warehouse/$slug` (`app/(application)/warehouse/$slug/index.tsx`) | Warehouse detail with the new Stok section | `warehouse:read` or `warehouse:read:<slug>` of this Warehouse | edit, delete, restore: the action key and `warehouse:read` (BR6) | implemented (scope, Stok section); master gate implemented (revision 2026-11-21, [plan](../../../plans/2026-11-20-warehouse-access-scope.md)) |
| Role permission editor (dialog of the Role sheet, `features/rbac/role/components/permissions-dialog.tsx`) | Give keys to a Role | `system:role:manage` | save (`system:role:manage`) | panel Gudang implemented (revision 2026-11-21, [plan](../../../plans/2026-11-20-warehouse-access-scope.md)); replaces the two warehouse panels |

## Elements

### List `/warehouse`

Floorplan: list report (existing card grid). The layout does not change. The list shows only
the Warehouses in the actor's scope, and the total counts only those.

```wireframe
Sidebar @sidebar | Gudang @primary
Cari | Tipe | Aktif / Sampah | + Tambah @primary
Card grid @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sidebar item "Gudang" | – | open → `/warehouse` | `warehouse:read` or one `warehouse:read:<slug>` | AC19, AC5 |
| Card | `name`, `slug`, `type`, `stock_role` | open → `/warehouse/$slug` | scope of the actor | AC1, AC2, AC3 |
| Cari, Tipe, Aktif / Sampah | – | filter → `GET /api/app/warehouse` | scope of the actor | AC2 |
| Tambah Gudang | – | → form dialog → `POST /api/app/warehouse` | `warehouse:create` and `warehouse:read` (hidden otherwise) | AC9 |
| Kosongkan Sampah | – | confirm → `DELETE /api/app/warehouse/clean` | `warehouse:delete` and `warehouse:read` (hidden otherwise) | AC29, AC30 |
| Card actions Edit, Hapus, Pulihkan | – | same endpoints as the detail | action key and `warehouse:read` (hidden otherwise) | AC6–AC8 |
| Total | `total` of the scoped list | – | scope of the actor | AC2 |

### Detail `/warehouse/$slug`

Floorplan: object page. The header and the "Outlet Yang Disuplai" section do not change. The
new section "Stok" comes after "Outlet Yang Disuplai". It is read only and has no primary
action. A Warehouse outside the scope shows the standard not-found state.

```wireframe
Kembali ke Daftar @muted
Nama gudang @primary | Edit @muted | Hapus @danger
Alamat | Koordinat | Dibuat | Diperbarui
Outlet Yang Disuplai
Stok | FG tab | RM tab
Periode | Cari kode atau nama | Tampilkan stok nol
Table @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Stok section | hidden without the key | – | `warehouse:stock:read` | AC10, AC11 |
| Tab FG, tab RM | one tab per `type` of the Warehouse, no tab bar for one type | switch `item_type` → `GET /api/app/warehouse/:slug/stock` | `warehouse:stock:read` | AC14 |
| Periode | `period_month`; without it in the URL and before a response, the placeholder "Bulan ini" (the API default) | change month → same endpoint | `warehouse:stock:read` | AC13 |
| Cari kode atau nama | – | `search` → same endpoint | `warehouse:stock:read` | AC13 |
| Tampilkan stok nol | – | `include_zero` → same endpoint | `warehouse:stock:read` | AC13 |
| Summary line | `total_good`, `total_hold` (RM tab), `total_reject` | – | `warehouse:stock:read` | AC13 |
| Table row | `code` (first, bold), `name`, `good_qty`, `hold_qty` (RM tab), `reject_qty`, `total_qty`, `updated_at` | sort by a column → same endpoint | `warehouse:stock:read` | AC13, AC14 |
| Pager | `page`, `take`, `total` | change page → same endpoint | `warehouse:stock:read` | AC13 |
| Hapus | – | `DELETE /api/app/warehouse/:slug`, a refusal shows the server message in an error toast | `warehouse:delete` and `warehouse:read` (hidden otherwise) | AC17, AC18 |
| Edit, Pulihkan | – | `PUT /api/app/warehouse/:slug`, `PATCH /api/app/warehouse/restore/:slug` | action key and `warehouse:read` (hidden otherwise) | AC6, AC7, AC8 |

Numbers align right (DS-T02). The HOLD column shows only on the RM tab: FG rows never use HOLD.

The header also shows "Toleransi SO" with the action "Ubah toleransi" for a `STANDARD` Warehouse; the
stock opname module owns them (`docs/modules/warehouse/stock-opname/ui.md` → Warehouse detail).

### Role permission editor

Status: implemented (revision 2026-11-21, [plan](../../../plans/2026-11-20-warehouse-access-scope.md)). The panel "Gudang" replaces the panels "Warehouse" and "Warehouse — Akses per
Gudang" of the 2026-11-20 design. It writes the same keys (BR16), so no Role data migrates.

Floorplan: dialog of the Role sheet (existing). The panel "Gudang" is one section of the
editor, in the place of the old "Warehouse" panel. The navigation and the search show it as one
entry, "Gudang". It has no "Pilih semua" button and no generic level control: the two choices
below build its keys. Every other panel does not change.

```wireframe
Hak akses Jabatan @primary
Cari izin | Modul
Gudang
Cakupan: Tidak ada akses | Semua gudang | Gudang tertentu
Gudang tertentu: [x] Pusat SBY | [ ] Produksi | [ ] Manukan
Level: Lihat data | Lihat data + stok | Kelola master (hanya Semua gudang) @muted
Disesuaikan saat disimpan: dicabut warehouse:create, warehouse:update @danger
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Cakupan | radio group: "Tidak ada akses" (no `warehouse:*` key), "Semua gudang" (`warehouse:read`), "Gudang tertentu" (`warehouse:read:<slug>` keys) | select | `system:role:manage` | AC32, AC33 |
| Gudang tertentu list | one checkbox per active Warehouse: `description` "Lihat gudang <name>", `key`; shown only for "Gudang tertentu"; list from `GET /api/app/rbac/permissions` | toggle | `system:role:manage` | AC16, AC32 |
| Level | radio group, cumulative: "Lihat data", "Lihat data + stok" (adds `warehouse:stock:read`), "Kelola master" (adds `warehouse:create`, `warehouse:update`, `warehouse:delete`, `warehouse:restore`); disabled for "Tidak ada akses" | select | `system:role:manage` | AC32, AC33 |
| Kelola master, disabled | for "Gudang tertentu": not selectable, with the hint "Kelola master hanya untuk cakupan Semua gudang." | – | – | AC34 |
| Level line per choice | one short line under each level that says what it opens: "Daftar dan detail gudang", "+ Stok FG dan RM per gudang", "+ Tambah, edit, hapus, pulihkan, kosongkan sampah" | – | – | AC32, AC33 |
| Mark "Disesuaikan saat disimpan" | shown when the saved keys match no level (BR18): the chosen scope and level are the nearest ones, and the mark lists each `warehouse:*` key that the save removes | – | – | AC35, AC36 |
| Blocked item | a Warehouse key that the actor may not delegate shows "Tidak bisa didelegasikan" before the tick. Its checkbox is disabled while unticked; a ticked one stays enabled so it can be removed | – | – | AC26 |
| Prerequisite | another module's key that needs `warehouse:read` (the PO write keys) with "Tidak ada akses" selects "Semua gudang", as today. With "Gudang tertentu", a Warehouse key meets that prerequisite and nothing is added (BR14) | – | – | AC23, AC24 |
| Simpan | – | `PUT /api/app/rbac/roles/:id/permissions`; disabled while "Gudang tertentu" has no Warehouse, with the field message "Pilih minimal satu gudang."; disabled while an added key cannot be delegated, with the message "Tidak bisa disimpan. Hapus hak akses yang tidak bisa didelegasikan: <keys>" (a saved key does not block: the server checks only added keys); a refusal shows the server message | `system:role:manage` | AC15, AC16, AC21, AC25–AC28, AC31 |

Rules of the panel:

1. The choices build the `warehouse:*` keys. Each save writes the keys of the shown choices, so
   a Role with a mark loses the listed keys only when the administrator saves (BR18).
2. A change from "Semua gudang" to "Gudang tertentu" with "Kelola master" sets the level to
   "Lihat data + stok" and shows the Kelola master hint.
3. A change to "Tidak ada akses" removes every `warehouse:*` key. The level keeps its last value
   for the next scope choice.
4. `drp:warehouse:read` belongs to the DRP panel, not to this panel.

## Permission matrix

Revision 2026-11-21 (BR6, BR7, BR16, BR17). The columns are the levels of the panel "Gudang".
A system position is allowed everywhere.

| Action (permission) | Semua gudang + Kelola master | Semua gudang + Lihat data + stok | Semua gudang + Lihat data | Gudang tertentu + Lihat data + stok | Gudang tertentu + Lihat data | Tidak ada akses |
|---|---|---|---|---|---|---|
| open the list (`warehouse:read` or one `warehouse:read:<slug>`) | allow, all | allow, all | allow, all | allow, its Warehouses | allow, its Warehouses | deny |
| open a detail (same keys) | allow | allow | allow | allow for its Warehouses, not found for others | allow for its Warehouses, not found for others | deny |
| see the Stok section (`warehouse:stock:read`) | allow | allow | deny | allow for its Warehouses | deny | deny |
| create (`warehouse:create` + `warehouse:read`) | allow | deny | deny | deny | deny | deny |
| edit (`warehouse:update` + `warehouse:read`) | allow | deny | deny | deny | deny | deny |
| delete (`warehouse:delete` + `warehouse:read`) | allow | deny | deny | deny | deny | deny |
| restore (`warehouse:restore` + `warehouse:read`) | allow | deny | deny | deny | deny | deny |
| clean the trash (`warehouse:delete` + `warehouse:read`) | allow | deny | deny | deny | deny | deny |

A Role saved before BR17 with a Warehouse key and a master key is denied every master action
(AC7, AC29). Its editor shows the mark of BR18.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| `/warehouse` list | unchanged (paged) | unchanged | – | unchanged | existing |
| Stok table in the detail | paged | 25, maximum 100 | – | 30 s | 2026-11-20, ASSUMPTION (Q18 not answered; README → Clarifications) |

## List state in the URL (FD04)

Stok section of `/warehouse/$slug`:

| URL param | Control | Default |
|---|---|---|
| `item_type` | tab FG or RM | first `type` of the Warehouse |
| `period_month` | Periode | the current month |
| `search` | Cari kode atau nama | empty |
| `include_zero` | Tampilkan stok nol | off |
| `sortBy`, `sortOrder` | column header | `code`, `asc` |
| `page`, `take` | pager | 1, 25 |

## Forms

No new form. The Role permission editor keeps its form. The panel "Gudang" turns its two
choices into keys, and the editor sends them in the same `permissions` list.

## States

- Stok, loading: a skeleton in the table region only (DS-M04).
- Stok, no row in the period: "Belum ada stok pada periode ini."
- Stok, no match for the search: "Tidak ada item yang cocok dengan pencarian."
- Stok, error: an `Alert` in the section with "Stok gagal dimuat. Coba lagi." and a retry
  button. The rest of the detail stays usable.
- Stok, too many requests (429): the same `Alert` with "Terlalu banyak permintaan stok. Tunggu sebentar,
  lalu coba lagi." The rate limiter message is English, so the section does not show it.
- Detail outside the scope (404): the standard not-found state of the detail.
- List for a Role of one Warehouse: only its cards. No hint about other Warehouses.
- Editor, no active Warehouse: "Gudang tertentu" shows "Belum ada gudang aktif." and Simpan
  stays disabled for that scope.
- Editor, keys match no level: the mark "Disesuaikan saat disimpan" with the keys to remove
  (BR18).
- Editor, save refused by BR17 (422): the server message in the editor, for example "Kelola
  master gudang butuh cakupan Semua gudang."
- Master action refused (403) after a Role change in another session: error toast with the
  server message. The button is hidden at the next load of the permissions.
- Delete refused (409): error toast with the server message, for example "Gudang masih
  menjadi akses Jabatan: Kepala Gudang Pusat. Pindahkan hak akses gudang itu dulu."
