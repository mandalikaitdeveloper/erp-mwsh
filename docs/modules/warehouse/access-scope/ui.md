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
  roles["Role sheet (RBAC admin)"] -->|"Hak akses"| editor{{"Role permission editor"}}
  editor -->|"Simpan"| roles
```

Entry per actor: a Role with a warehouse read key enters at the sidebar. The RBAC administrator
enters at the Role sheet (`docs/modules/rbac/ui.md`).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/warehouse` (`app/(application)/warehouse/index.tsx`) | Warehouse list, limited to the actor's scope | `warehouse:read` or one `warehouse:read:<slug>` | create (`warehouse:create`), delete (`warehouse:delete`), restore (`warehouse:restore`), clean (`warehouse:delete`): unchanged | implemented (scope) |
| `/warehouse/$slug` (`app/(application)/warehouse/$slug/index.tsx`) | Warehouse detail with the new Stok section | `warehouse:read` or `warehouse:read:<slug>` of this Warehouse | edit (`warehouse:update`), delete (`warehouse:delete`), restore (`warehouse:restore`): unchanged keys, now scoped | implemented (scope, Stok section) |
| Role permission editor (dialog of the Role sheet, `features/rbac/role/components/permissions-dialog.tsx`) | Give keys to a Role | `system:role:manage` | save (`system:role:manage`) | implemented (new scope panel) |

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
| Tambah Gudang | – | → form dialog → `POST /api/app/warehouse` (unchanged) | `warehouse:create` | AC9 |
| Kosongkan Sampah | – | confirm → `DELETE /api/app/warehouse/clean` (unchanged) | `warehouse:delete` | – |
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
| Periode | `period_month` | change month → same endpoint | `warehouse:stock:read` | AC13 |
| Cari kode atau nama | – | `search` → same endpoint | `warehouse:stock:read` | AC13 |
| Tampilkan stok nol | – | `include_zero` → same endpoint | `warehouse:stock:read` | AC13 |
| Summary line | `total_good`, `total_hold` (RM tab), `total_reject` | – | `warehouse:stock:read` | AC13 |
| Table row | `code` (first, bold), `name`, `good_qty`, `hold_qty` (RM tab), `reject_qty`, `total_qty`, `updated_at` | sort by a column → same endpoint | `warehouse:stock:read` | AC13, AC14 |
| Pager | `page`, `take`, `total` | change page → same endpoint | `warehouse:stock:read` | AC13 |
| Hapus | – | `DELETE /api/app/warehouse/:slug`, a refusal shows the server message in an error toast | `warehouse:delete` and scope | AC17, AC18 |
| Edit, Pulihkan | – | `PUT /api/app/warehouse/:slug`, `PATCH /api/app/warehouse/restore/:slug` | key and scope | AC6, AC7, AC8 |

Numbers align right (DS-T02). The HOLD column shows only on the RM tab: FG rows never use HOLD.

### Role permission editor

Floorplan: dialog of the Role sheet (existing). The change adds one scope panel,
"Warehouse — Akses per Gudang", after the "Warehouse" panel. It lists one checkbox per active
Warehouse.

```wireframe
Hak akses Jabatan @primary
Cari izin | Modul
Warehouse: Lihat data gudang | Tambah | Edit | Hapus | Restore | Lihat stok gudang
Warehouse — Akses per Gudang: Lihat gudang Pusat SBY | Lihat gudang Produksi
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Panel "Warehouse" | static keys, with the new "Lihat stok gudang" (`warehouse:stock:read`) | toggle | `system:role:manage` | AC10, AC11 |
| Panel "Warehouse — Akses per Gudang" | one item per active Warehouse: `description` "Lihat gudang <name>", `key` `warehouse:read:<slug>` | toggle; list from `GET /api/app/rbac/permissions` | `system:role:manage` | AC16 |
| Panel note | "Lihat data gudang memberi akses ke semua gudang. Pilih gudang di sini hanya untuk Jabatan yang dibatasi." | – | – | AC1, AC2 |
| Prerequisite | a selected Warehouse key meets the `warehouse:read` prerequisite of every key that needs it (the `warehouse:*` keys and the PO write keys), so the editor does not add `warehouse:read`. Without a Warehouse key, the editor adds `warehouse:read` as today | – | – | AC23, AC24 |
| Blocked item | a Warehouse key that the actor may not delegate shows "Tidak bisa didelegasikan" (existing pattern) | – | – | AC26 |
| Simpan | – | `PUT /api/app/rbac/roles/:id/permissions`, a refusal shows the server message | `system:role:manage` | AC15, AC16, AC21, AC25–AC28 |

## Permission matrix

| Action (permission) | Role with all-warehouse access | Role of one Warehouse | Role without a warehouse key |
|---|---|---|---|
| open the list (`warehouse:read` or one `warehouse:read:<slug>`) | allow, all Warehouses | allow, its Warehouses | deny |
| open a detail (same keys) | allow | allow for its Warehouses, not found for others | deny |
| see the Stok section (`warehouse:stock:read`) | allow with the key, deny without it | allow with the key for its Warehouses, deny without it | deny |
| edit (`warehouse:update`) | allow with the key, deny without it | allow with the key for its Warehouses, deny without it | deny |
| delete (`warehouse:delete`) | allow with the key, deny without it | allow with the key for its Warehouses, deny without it | deny |
| restore (`warehouse:restore`) | allow with the key, deny without it | deny: a Warehouse in the trash has no key | deny |
| create (`warehouse:create`) | allow with the key, deny without it | allow with the key, deny without it | deny: the screen needs a read key |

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

No new form. The Role permission editor keeps its form; it sends the Warehouse keys in the same
`permissions` list.

## States

- Stok, loading: a skeleton in the table region only (DS-M04).
- Stok, no row in the period: "Belum ada stok pada periode ini."
- Stok, no match for the search: "Tidak ada item yang cocok dengan pencarian."
- Stok, error: an `Alert` in the section with "Stok gagal dimuat. Coba lagi." and a retry
  button. The rest of the detail stays usable.
- Stok, too many requests (429): the same `Alert` with the server message.
- Detail outside the scope (404): the standard not-found state of the detail.
- List for a Role of one Warehouse: only its cards. No hint about other Warehouses.
- Editor, no active Warehouse: the "Akses per Gudang" panel shows "Belum ada gudang aktif."
- Delete refused (409): error toast with the server message, for example "Gudang masih
  menjadi akses Jabatan: Kepala Gudang Pusat. Pindahkan hak akses gudang itu dulu."
