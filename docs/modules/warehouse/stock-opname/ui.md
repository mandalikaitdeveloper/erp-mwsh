# Warehouse stock opname — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/warehouse/stock-opname/`.
Routes: `apps/web/src/app/(application)/warehouse/stock-opname/`. QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-warehouse-stock-opname.md`. Endpoints: [api.md](api.md). States and
guards: [flow.md](flow.md).

Status of every item in this file: implemented ([plan](../../../plans/2026-11-22-stock-opname-gudang.md)).

## Screen flow

```mermaid
flowchart LR
  menu["Sidebar: Stock Opname"] -->|"warehouse:opname:read"| list["/warehouse/stock-opname list"]
  list -->|"Rencanakan Opname"| plan{{"Plan dialog"}}
  plan -->|"Simpan"| detail["/warehouse/stock-opname/$slug"]
  list -->|"row"| detail
  detail -->|"Mulai hitung, Posting, Approve"| confirm{{"Confirm dialog"}}
  confirm -->|"Konfirmasi"| detail
  detail -->|"Upload CSV"| upload{{"Upload CSV dialog: preview"}}
  upload -->|"Terapkan"| detail
  detail -->|"Kembalikan, Batalkan"| note{{"Note dialog"}}
  note -->|"Kirim"| detail
  wh["/warehouse/$slug detail"] -->|"Ubah toleransi"| tol{{"Toleransi dialog"}}
  tol -->|"Simpan"| wh
```

Entry per actor: the planner, the PJ, and the approver enter at the sidebar item "Stock Opname",
a child of the group "Gudang" after "Daftar Gudang" and "Transfer Stok" (decision 2026-11-22). The tolerance administrator enters at the Warehouse detail. The RBAC
administrator gives the keys in the Role permission editor (`docs/modules/rbac/ui.md`).

## Screens

| Route | Purpose | Read permission | Actions (permission) |
|---|---|---|---|
| `/warehouse/stock-opname` (`app/(application)/warehouse/stock-opname/index.tsx`) | Opname list, limited to the actor's Warehouses | `warehouse:opname:read` | create plan (`warehouse:opname:write`) |
| `/warehouse/stock-opname/$slug` (`.../stock-opname/$slug/index.tsx`) | One opname: plan, count, review, approval, result | `warehouse:opname:read` | by status, see the detail section |
| `/warehouse/$slug` (existing) | Warehouse detail: new tolerance line | existing | change tolerance (`warehouse:opname:tolerance`) |
| `/inventory/fg/stock/import`, `/inventory/rm/stock/import` (existing) | Stock CSV import | existing | removed (BR25) |
| Role permission editor (existing dialog) | New group "Stock Opname" with the four keys | `system:role:manage` | save (`system:role:manage`) |

The static route `/warehouse/stock-opname` ranks above `/warehouse/$slug` in TanStack Router.
The Warehouse slug `stock-opname` is reserved (data.md → Data rules), so no Warehouse is hidden.

## Elements

### List `/warehouse/stock-opname`

Revised 2026-11-29 by [ux-flow](../ux-flow/ui.md) slice 2: tabs "Perlu Tindakan Saya" and "Semua" above the filters, the column
"Langkah Berikutnya", and the button "Rencanakan Opname".

Task: a planner, PJ, or approver finds the opnames of its Warehouses and opens one; daily to
monthly. Floorplan: list report. Loading mode: paged, 25 per page (user, Q16).

```wireframe
Sidebar @sidebar | Stock Opname @primary
Cari nomor | Gudang | Status | Periode stok | Rencanakan Opname @primary
Table @table
< 1 2 3 > @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Sidebar item "Stock Opname" | – | open → `/warehouse/stock-opname` | `warehouse:opname:read` | AC2 |
| Table row | `document_number` (first, bold), `warehouse.name`, `status` (pill), `scheduled_on`, `stock_period`, `pj.name`, `accuracy_pct` (after "Selesai hitung", else "–"), `updated_at` | open → `/warehouse/stock-opname/$slug`; list → `GET /api/app/warehouse/stock-opname` | `warehouse:opname:read` | AB4 |
| Cari nomor, Gudang, Status, Periode stok | Gudang lists only the actor's `STANDARD` Warehouses | filter → same endpoint | `warehouse:opname:read` | AB4 |
| Rencanakan Opname (button label as built; earlier text "+ Buat plan") | – | → Plan dialog | `warehouse:opname:write` (hidden otherwise) | AC1 |
| Pager | `page`, `take`, `total` | change page → same endpoint | `warehouse:opname:read` | – |

Status pill text: "Direncanakan", "Sedang dihitung", "Selesai dihitung", "Menunggu approval",
"Diposting", "Dibatalkan".

### Plan dialog (create and edit)

Dialog test: 5 fields, one group, no line items → dialog (DS-F04). Edit opens the same dialog
from the detail header while the status is "Direncanakan".

```wireframe
Buat plan stock opname @primary
Gudang
Tanggal jadwal
Periode stok: Bulan hitung | Bulan berikutnya
PJ SO
Toleransi: 2,00 % (dari pengaturan gudang) @muted
Batal @muted | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Gudang | select of the actor's `STANDARD` Warehouses (`GET /api/app/warehouse` with the scope); disabled on edit | – | `warehouse:opname:write` | AC1, AC2 |
| Tanggal jadwal | `scheduled_on` (date) | – | – | AC9 |
| Periode stok | `stock_period`: radio "Bulan hitung" (the month of `scheduled_on`) or "Bulan berikutnya"; the label shows the month name | – | – | AC4, AC39 |
| PJ SO | combobox of the PIC options (`name`, `email`) | search → `GET /api/app/warehouse/stock-opname/pic-options?warehouse=<slug>` | `warehouse:opname:write` | AC3 |
| Toleransi | `opname_tolerance_pct` of the Warehouse, read only; on edit the copied `tolerance_pct` | – | – | AC5 |
| Simpan | – | create `POST /api/app/warehouse/stock-opname` with `idempotency_key` per dialog open; edit `PUT /api/app/warehouse/stock-opname/:slug`; 422 → field, 409 → error toast | `warehouse:opname:write` | AC3, AC4, AC6 |

### Detail `/warehouse/stock-opname/$slug`

Revised 2026-11-29 by [ux-flow](../ux-flow/ui.md) slice 2: a stepper and the card "Menunggu" below the header hold the step
buttons (Mulai hitung, Selesai hitung, Posting, Approve, Kembalikan); the header keeps Edit plan and Batalkan.

Task: the PJ runs one opname from start to posting; the approver decides it. Floorplan: object
page. One layout for every status; the status selects the header actions and the item columns.

```wireframe
Kembali ke Daftar @muted
SO-202611-00001 | Menunggu approval @primary | Approve @primary | Kembalikan @muted | Batalkan @danger
Gudang | Tanggal jadwal | Periode stok | Bulan hitung | PJ SO | Toleransi
Alert: catatan pengembalian @muted
Ringkasan: Item | Sudah dihitung | Di luar toleransi | Akurasi
Cari kode atau nama | Hanya di luar toleransi | Belum dihitung | Unduh template | Upload CSV | Simpan hitungan
Table @table
Riwayat keputusan
```

Header actions per status (at most one primary, DS-B01). A hidden action is absent, not
disabled (DS-O):

| Status | Primary | Other actions | Shown to |
|---|---|---|---|
| Direncanakan | Mulai hitung (from `scheduled_on`; before it, disabled with "Bisa dimulai mulai <tanggal>") | Edit plan, Batalkan | Mulai hitung: the PJ. Edit, Batalkan: a write holder (the PJ or a planner) |
| Sedang dihitung | Selesai hitung | Batalkan | the PJ; Batalkan also an approver |
| Selesai dihitung | Posting | Batalkan | the PJ; Batalkan also an approver |
| Menunggu approval | Approve | Kembalikan, Batalkan | an approver who is not the PJ; Batalkan also the PJ |
| Diposting, Dibatalkan | – | – | – |

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | `document_number`, `status`, `warehouse.name`, `scheduled_on`, `stock_period`, `count_month`, `pj.name`, `tolerance_pct`, `started_at`, `posted_at`, `cancel_reason` | load → `GET /api/app/warehouse/stock-opname/:slug` | `warehouse:opname:read` | AC5, AB4 |
| Mulai hitung | confirm: "Mulai hitung SO-…? Stok Gudang <nama> dibekukan sampai SO diposting atau dibatalkan." Button "Mulai hitung" | `POST .../:slug/start`; 409 → error toast with the server message | `warehouse:opname:write`, PJ | AC7, AC8, AC9, AC11 |
| Edit plan | – | → Plan dialog (edit) | `warehouse:opname:write` | AC6 |
| Alert "Dikembalikan" | last `decisions` row of type return: `note`, `decided_by.name`, `decided_at` | – | `warehouse:opname:read` | AC28 |
| Ringkasan | `item_count`, `counted_count`; after the first "Selesai hitung": `outside_count`, `accuracy_pct` | – | `warehouse:opname:read` | AC18, AC23 |
| Item table | `code` (first, bold), `name`, `entity_type` (only when the opname has FG and RM), `counted_qty`; after the first "Selesai hitung": `system_qty`, `difference`, `difference_pct`, `within_tolerance` (badge "Dalam toleransi" / "Di luar toleransi") | load → `GET .../:slug/items` (infinite, virtual) | `warehouse:opname:read` | AC11, AC14, AC19–AC22 |
| Cari, Hanya di luar toleransi, Belum dihitung | the toleransi filter shows only after the first "Selesai hitung" | `search`, `outside_only`, `uncounted_only` → same endpoint | `warehouse:opname:read` | AC18 |
| Counted cell (status "Sedang dihitung") | number input per row: FG whole number, RM two decimals; a changed row shows the mark "Belum disimpan" | – | `warehouse:opname:write`, PJ | AC17 |
| Simpan hitungan | count of changed rows | `PUT .../:slug/counts` with the changed rows; 422 → the row field | `warehouse:opname:write`, PJ | AC15, AC17 |
| Unduh template | – | `GET .../:slug/count-template` (CSV: `sku`, empty `counted_qty`; barcode-less RM omitted) | `warehouse:opname:write` | AC14, AB8 |
| Upload CSV | – | → Upload CSV dialog | `warehouse:opname:write`, PJ | AC15, AC16 |
| Selesai hitung | blocked while rows are unsaved: "Simpan hitungan dulu." Confirm: "Selesai hitung SO-…? Saldo sistem dan selisih akan tampil." | `POST .../:slug/finish`; 422 → Alert with the uncounted items | `warehouse:opname:write`, PJ | AC18, AC24, AC25 |
| Posting | confirm: "Posting SO-…? Selisih <n> item masuk ke stok <bulan hitung>." One `idempotency_key` per dialog open, reset after success (FS10) | `POST .../:slug/post` | `warehouse:opname:write`, PJ | AC24, AC29, AC30 |
| Approve | confirm: "Approve dan posting SO-…? <n> item di luar toleransi." One `idempotency_key` per dialog open, reset after success (FS10) | `POST .../:slug/approve` | `warehouse:opname:approve`, not the PJ | AC26, AC27 |
| Kembalikan | Note dialog, "Catatan" required | `POST .../:slug/return` | `warehouse:opname:approve`, not the PJ | AC28 |
| Batalkan | Note dialog, "Alasan" required, destructive button "Batalkan SO"; with unsaved counts the dialog adds "Hitungan yang belum disimpan akan hilang." (DS-M03) | `POST .../:slug/cancel` | write or approve, by status (table above) | AC31, AC32 |
| Riwayat keputusan | `decisions`: `type` ("Approve" / "Dikembalikan"), `note`, `decided_by.name`, `decided_at` | – | `warehouse:opname:read` | AC27, AC28 |

Rules of the page:

1. Before the first "Selesai hitung" (round 1, blind count), the page shows no system quantity,
   no difference, no %, no accuracy, and no toleransi filter (BR10). After a return the PJ sees
   them (ASSUMPTION A2).
2. The page warns before it loses unsaved counts (DS-O, long page form).
3. Numbers align right (DS-T02). A negative difference shows with a minus sign.
4. A 409 `STOCK_OPNAME_STATUS_CONFLICT` reloads the header: another user changed the status.

### Upload CSV dialog

```wireframe
Upload hitungan CSV @primary
Peringatan SKU Excel: Data > Dapatkan Data > Dari File > Dari Teks/CSV; pilih Jangan deteksi tipe data @warning
Jangan membuka CSV dengan klik dua kali. Preview tidak dapat mengenali SKU yang nol awalnya hilang dan kebetulan cocok dengan item lain @warning
Pilih file
Preview: 448 baris valid | 3 baris ditolak @muted
Table baris ditolak: Baris | Kode | Alasan @table
Batal @muted | Terapkan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Petunjuk SKU Excel | Impor melalui Data > Dapatkan Data > Dari File > Dari Teks/CSV; pilih Jangan deteksi tipe data. Jangan membuka CSV dengan klik dua kali. Jika nol awal hilang dan hasilnya cocok dengan SKU lain, preview tidak dapat mengenali perubahan itu. | – | – | AC16 |
| Pilih file | – | `POST .../:slug/counts/preview` (multipart, no write) | `warehouse:opname:write`, PJ | AC16, AB8 |
| Preview | `valid_count`, `rejected` rows (`line`, `code`, `reason`) | – | – | AC16 |
| Terapkan | – | `PUT .../:slug/counts` with the `valid` rows of the preview; then the table reloads | `warehouse:opname:write`, PJ | AC15, AC16 |

### Warehouse detail `/warehouse/$slug` (changed)

Revised 2026-11-29 by [ux-flow](../ux-flow/ui.md) slice 2: the tab "Stock Opname" (BR22).

The header gets one line "Toleransi SO: <n> %" for a `STANDARD` Warehouse. The action "Ubah
toleransi" sits next to it.

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Toleransi SO | `opname_tolerance_pct` | load → `GET /api/app/warehouse/:slug` (existing, additive field) | warehouse read access | AC34 |
| Ubah toleransi | dialog: "Toleransi (%)", 0–100, two decimals; hint "Plan yang sudah dibuat tetap memakai toleransi lamanya." | `PUT /api/app/warehouse/:slug/opname-tolerance` | `warehouse:opname:tolerance` (hidden otherwise) | AC5, AC33, AB9 |

### Inventory stock screens (changed)

The import pages `/inventory/fg/stock/import` and `/inventory/rm/stock/import`, their sidebar
links, and every link to them leave the app (BR25, AC35). A bookmarked URL shows the standard
not-found page. Adjust and reject stay.

### Role permission editor (changed)

Revised 2026-11-29 by [ux-flow](../ux-flow/ui.md) slice 2: the opname keys are part of "Peran Gudang" in the panel "Gudang";
`warehouse:opname:tolerance` is set only through "Kustom".

The four keys show as one group "Stock Opname". The group uses the generic level control of the
RBAC editor: Lihat = `warehouse:opname:read`, Kelola = `+ warehouse:opname:write`, Penuh =
`+ warehouse:opname:approve`, `warehouse:opname:tolerance` (BR26, `docs/modules/rbac/README.md`
BR1–BR3). The Warehouse panel "Gudang" does not change. A Warehouse key meets the prerequisite
`warehouse:read` (RBAC BR7, AC36). As for the transfer keys (transfer BR32, BR33), the editor never adds
`warehouse:read` for an opname key: step 1 is the Warehouse access in the panel "Gudang", step 2 the
opname level. Without Warehouse access the opname controls are disabled, with the warning of the transfer group.

## Permission matrix

Columns are RBAC levels of the group "Stock Opname". Every column also has a Warehouse scope;
a Warehouse outside it answers not found. A system position is allowed everywhere.

| Action (permission) | Penuh | Kelola | Lihat | No key |
|---|---|---|---|---|
| open the list and a detail (`warehouse:opname:read`) | allow | allow | allow | deny |
| create, edit plan (`warehouse:opname:write`) | allow | allow | deny | deny |
| start, count, upload CSV, finish, post (`warehouse:opname:write`, PJ only) | allow as PJ | allow as PJ | deny | deny |
| download template (`warehouse:opname:write`) | allow | allow | deny | deny |
| cancel a plan (`warehouse:opname:write`) | allow | allow | deny | deny |
| cancel a started opname (PJ with write, or `warehouse:opname:approve`) | allow | allow as PJ | deny | deny |
| approve, return (`warehouse:opname:approve`, not the PJ) | allow, not as PJ | deny | deny | deny |
| change tolerance (`warehouse:opname:tolerance`) | allow | deny | deny | deny |

A Role may hold `warehouse:opname:approve` without `warehouse:opname:tolerance`: the editor
lets the administrator untick one key of a level (AC33).

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Opname list | paged | 25 | – | 30 s | 2026-11-22, user (Q16) |
| Item table of the detail | infinite + virtual | 100 | 10 | 0 s while "Sedang dihitung", else 30 s | 2026-11-22, user (Q16) |

## List state in the URL (FD04)

| Screen | URL param | Control | Default |
|---|---|---|---|
| list | `search` | Cari nomor | empty |
| list | `warehouse` | Gudang | all of the scope |
| list | `status` | Status | all |
| list | `stock_period` | Periode stok | all |
| list | `page` | pager | 1 |
| list | `view` | tabs "Perlu Tindakan Saya" (`my_tasks`) and "Semua" (no value) (ux-flow slice 2) | none; the menu link adds `my_tasks` while its badge shows |
| Detail Gudang, tab Stock Opname | `opname_page` | history pager (ux-flow slice 2) | 1 |
| detail | `search`, `outside_only`, `uncounted_only` | item filters | empty, false, false |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped |
|---|---|---|
| plan create, edit | `warehouse_slug`, `scheduled_on`, `stock_period`, `pic_account_id`, `idempotency_key` (create) | 422 → field, 409 → toast |
| post, approve (confirm dialogs) | `idempotency_key` | 409 → toast and reload |
| counts | `items[]`: `item_id`, `entity_type`, `counted_qty` | 422 → row field |
| return, cancel | `note` / `reason` | 422 → field |
| tolerance | `opname_tolerance_pct` | 422 → field |

## States

- List: the four empty cases (DS-G06): no opname yet "Belum ada stock opname. Buat plan
  pertama."; no result for the filter; no Warehouse in the scope; no permission (route guard).
- Detail: not found for an opname outside the scope; loading skeleton for the header and the
  table separately.
- Busy: each header action shows its spinner on its own button; the table stays readable.
- A frozen Warehouse on another screen (adjust, reject, QC handover) shows the 409 message of
  the server in the error channel of that screen. The adjust and reject dialogs show it in their
  error Alert (DS-M01): "<nama Gudang> sedang stock opname <nomor>. …" (BR9).

## Revision 2026-12-28: count upload review and extreme differences (implemented)

Sources: README BR28–BR32, AC41–AC49, AB10–AB12, Clarifications Session 2026-12-28. Status: implemented
([plan](../../../plans/2026-12-28-so-upload-review.md)). Both domains (ITEM and LEGACY) follow it.

### Screen design decisions

| Decision | Choice | Rule |
|---|---|---|
| Floorplans | Unchanged: detail = object page; upload and approve stay dialogs | DS-F, `frontend-design` |
| Preview rows | A table of every valid row inside the upload dialog, with a client-side search box; the dialog body scrolls, the footer stays | DS-M, user Q-R4 |
| Extreme list | Inside the approve dialog; loads every extreme item, 100 per page, largest absolute difference first, with "Muat lagi" until all are loaded; the list query keeps every loaded page (no page cap) | user Q-D1 |
| Confirmation | One required checkbox; enabled after every extreme item is loaded; "Approve" is disabled until it is ticked | user Q-R3, Q-D1; DS-M |
| Item table | Badge "Ekstrem" and filter "Hanya selisih ekstrem", shown with the toleransi filter (after the first finish); summary card "Selisih ekstrem" | user Q-D2; BR10 |
| Messages | 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED` on approve → error toast and reload of the summary and the list | DS-O |

### Screen flow (changed part)

```mermaid
flowchart LR
  detail["Detail SO"] -->|"Upload CSV"| upload{{"Upload CSV dialog: preview table"}}
  upload -->|"Terapkan"| detail
  detail -->|"Approve (approver)"| approve{{"Approve dialog: extreme list + checkbox"}}
  approve -->|"Approve"| detail
  detail -->|"Hanya selisih ekstrem"| detail
```

### Upload CSV dialog (changed)

```wireframe
Upload hitungan CSV @primary
Petunjuk SKU Excel @warning
Pilih file
Preview: 448 baris valid | 3 baris ditolak @muted
Cari SKU atau nama
Table baris valid: Baris | SKU | Nama | Dihitung | (ronde 2+: Sistem | Selisih | Ekstrem) @table
Table baris ditolak: Baris | SKU | Alasan @table
Batal @muted | Terapkan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Valid rows table | `valid[].line`, `sku` (ITEM) or `code` (LEGACY), `name`, `counted_qty`; when the result is visible: `system_qty`, `difference`, `is_extreme` (badge "Ekstrem") | from `POST .../:slug/counts/preview` | `warehouse:opname:write`, PJ | AC41, AC46 |
| Cari SKU atau nama | filters the valid rows table on the client; "Terapkan" still sends every valid row | – | – | AC42 |
| Rejected rows table | unchanged | – | – | AC16 |

Rule: in COUNTING round 1 the table has no system, difference, or extreme column (BR10, AB10).

### Detail (changed)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Ringkasan | adds `extreme_count` ("Selisih ekstrem"), null and absent while the result is hidden | `GET .../:slug` | `warehouse:opname:read` | AC47 |
| Item table | adds `is_extreme` (badge "Ekstrem"), null while the result is hidden | `GET .../:slug/items` | `warehouse:opname:read` | AC43 |
| Hanya selisih ekstrem | shown with "Hanya di luar toleransi" (after the first finish) | `extreme_only=true` → same endpoint | `warehouse:opname:read` | AC43 |

### Approve dialog (changed)

```wireframe
Approve dan posting SO-202612-00001? @primary
Selisih 206 item masuk ke stok GOOD sekarang. 206 item di luar toleransi.
Alert: 12 item selisih ekstrem. Periksa setiap item sebelum approve. @warning
Table: SKU | Nama | Sistem | Dihitung | Selisih @table
Muat lagi (12 dari 40 termuat) @muted
Checkbox: Saya sudah memeriksa 12 item selisih ekstrem
Batal @muted | Approve @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Extreme list | `sku`/`code`, `name`, `system_qty`, `counted_qty`, `difference` | `GET .../:slug/items?extreme_only=true&sortBy=abs_difference&sortOrder=desc&take=100&page=n` | `warehouse:opname:read` | AC49 |
| Checkbox | "Saya sudah memeriksa <extreme_count> item selisih ekstrem"; disabled until every page is loaded | – | – | AC49 |
| Approve | sends `idempotency_key` and `extreme_confirmed_count` = `summary.extreme_count`; 422 → error toast, reload | `POST .../:slug/approve` | `warehouse:opname:approve` | AC47, AC48 |

With `extreme_count` 0 the dialog is unchanged: no alert, no list, no checkbox; it sends `extreme_confirmed_count` 0.

Permission matrix: unchanged (the existing keys and actors of the actions above).
