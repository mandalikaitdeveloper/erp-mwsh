# Master unit conversion — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/master/` (unit and unit
conversion) and `apps/web/src/features/item/` (the item side panels). Route:
`apps/web/src/app/(application)/master/unit/index.tsx`. QA report (black box per AC):
`docs/qa/<YYYY-MM-DD>-uom-conversion.md`.

The user wants one page for units and conversions (Clarifications D1). The page `/master/unit`
gets two tabs: "Satuan" (today's unit list) and "Konversi" (new).

## Screen flow

```mermaid
flowchart LR
  S[Sidebar: Data master → Satuan UOM] --> U["/master/unit tab Satuan"]
  U -->|tab Konversi| K["/master/unit tab Konversi"]
  K -->|Tambah Konversi| P[Konversi side panel]
  K -->|row: Ubah or Lihat| P
  P -->|Tambah or Simpan| K
  P -->|Cek hitung| P
  K -->|row: Hapus| D{{Hapus confirm}}
  D -->|Hapus| K
  I[Item side panel: RM form or FG Builder] -->|pick Konversi| I
```

Entry: the sidebar entry "Satuan UOM" (`master:unit:read`) for the unit reader and the unit
editor. The item editor reaches the "Konversi" field from the item lists "Finish Goods" and
"Raw Material" (`item:fg:write`, `item:rm:write`).

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/master/unit?tab=unit` (`app/(application)/master/unit/index.tsx`) | Unit list (today's screen, unchanged) | `master:unit:read` | as today | implemented |
| `/master/unit?tab=conversion` | Conversion list | `master:unit:read` | create (`master:unit:create`); delete (`master:unit:delete`) | implemented |
| `/master/unit?tab=conversion&panel=create` or `&panel=edit&id=<id>` (side panel on the conversion tab) | Create, edit, or view one conversion; "Cek hitung" | `master:unit:read` | save (`master:unit:create` or `master:unit:update`) | implemented |
| `/item/rm` and `/item/fg` side panels | Field "Konversi" and its unit lines | `item:rm:write`, `item:fg:write` | save (as today) | implemented |

## Screen design decisions (frontend-design, 2026-12-01)

| Screen | Decision | Rules |
|---|---|---|
| Unit page | Task: a unit editor keeps units and their conversions, a few times per month. Floorplan: list report with two tabs, one table per tab. Tab state in the URL (`tab`). The header primary action follows the tab: "Tambah Satuan" or "Tambah Konversi" | DS-F01, F02, B01 |
| Conversion list | Search box, then the table. Infinite scroll (user, Q13). Row menu: "Ubah" (or "Lihat" without `master:unit:update`), "Hapus" | DS-F02, FD04, B03 |
| Conversion side panel | Object page in a side panel (`Sheet`), one column (user, D2). URL state `panel=create` or `panel=edit&id=<id>`, so a reload reopens it. Title "Tambah Konversi Satuan" or "Ubah Konversi <nama>". Fields: Nama, Satuan dasar, then the level rows, then "Cek hitung" (edit only). Footer "Batal" and "Tambah" or "Simpan", success variant. With changed data, a close asks "Buang perubahan?" ("Buang", "Batal"). Without `master:unit:update`, the panel is read-only and keeps "Cek hitung" | DS-F04, O01, O03, O05, W01, B01 |
| Level row | One row is one level: `[angka] [satuan induk] = [angka] [satuan anak] [hapus baris]`. The parent select lists the base unit and the child units of the rows above. The child select lists the master units that are not yet in the conversion. "+ Tambah tingkat" adds a row. A row whose child unit is the parent of another row cannot be removed: the remove control is disabled with the reason as visible text (BR10) | DS-N01, O02, W01 |
| Cek hitung | Section in the side panel, below the levels (user, D3). It converts with the stored conversion, not the unsaved rows. With unsaved changes it shows "Simpan dulu untuk cek hitung dengan data baru". Inputs: Jumlah, Dari, Ke. The result shows in a read-only line, 6 decimals | DS-O02, M03, W01 |
| Item side panel | Field "Konversi" after "Satuan" in the RM form and in the FG Builder step Identitas (user, D4). It lists only conversions whose base unit is the selected unit, plus "Tanpa konversi". A change of "Satuan" clears "Konversi" when the base unit differs. Below the field, read-only lines "1 <unit> = <value> <base unit>". The FG Builder step Tinjau repeats the field and the lines | DS-F04, O01, W01 |
| Delete | Confirm dialog "Hapus konversi <nama>?" with "Hapus" (destructive) and "Batal". A 409 shows the server message in a toast and keeps the row | DS-M05, M02, B04 |

## Elements

### Tab Konversi `/master/unit?tab=conversion`

Floorplan: list report (tab of the unit page).

```wireframe
Sidebar @sidebar | Satuan UOM @primary | Tambah Konversi @primary
[Satuan] [Konversi] @tabs
Search nama konversi
Table @table
(scroll: next page loads) @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Table row | `name`, base unit `name`, `unit_count`, `item_count`, `updated_at` | list → `GET /api/app/master/unit-conversion?search&page&take` (infinite: `nextListPage`) | `master:unit:read` (route) | AC18 |
| Search | – | filter → `search` param | `master:unit:read` | AC18 |
| Tambah Konversi | – | → side panel `panel=create` | `master:unit:create` | AC1 |
| Ubah / Lihat (row menu) | – | → side panel `panel=edit&id=<id>` | `master:unit:read` (Lihat), `master:unit:update` (Ubah) | AC12 |
| Hapus (row menu) | – | confirm → `DELETE /api/app/master/unit-conversion/:id` | `master:unit:delete` | AC15 |

### Konversi side panel

Floorplan: object page in a side panel (DS-F04).

```wireframe
Tambah Konversi Satuan | Ubah Konversi <nama>
Nama
Satuan dasar (select master unit)
Tingkat:
[5000] [KG] = [150] [PACK] (x)
[1] [PACK] = [100] [LEMBAR] (x)
[1] [LEMBAR] = [232] [PCS KTP] (x)
[1] [LEMBAR] = [256] [PCS KTL] (x)
+ Tambah tingkat @muted
Cek hitung: [Jumlah] [Dari] ke [Ke] = <hasil> @muted
Batal @muted | Tambah or Simpan @success
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Load (edit) | `name`, base unit, levels (`parent_quantity`, parent unit, `child_quantity`, child unit), `item_count` | `GET /api/app/master/unit-conversion/:id` | `master:unit:read` | AC1, AC12 |
| Nama | `name` | – | create or update | AC1, AC2 |
| Satuan dasar | master unit list | lookup → `GET /api/app/master/unit` (global lookup read) | create or update | AC1, AC14 |
| Level rows | per row: two quantities and two units | – | create or update | AC1, AC3, AC13, AC19 |
| Tambah (create) | – | `POST /api/app/master/unit-conversion` | `master:unit:create` | AC1, AC2, AC3, AC19 |
| Simpan (edit) | – | `PUT /api/app/master/unit-conversion/:id` | `master:unit:update` | AC12, AC13, AC14 |
| Cek hitung | `quantity`, from unit, to unit; result `value` (6 decimals) | `GET /api/app/master/unit-conversion/:id/convert?quantity&from_unit_id&to_unit_id` | `master:unit:read` | AC4, AC5, AC6, AC7 |
| Field errors | server `details` per field (name, levels row index) | – | – | AC2, AC3, AC19 |

### Hapus confirm

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Message | `name` | – | `master:unit:delete` | AC15 |
| Hapus | – | `DELETE /api/app/master/unit-conversion/:id`; 409 → toast with the server message | `master:unit:delete` | AC15 |

### Item side panels (RM form, FG Builder) — delta

```wireframe
Satuan: KG
Konversi: Absorb 0.6MM (pilih) | Tanpa konversi
1 PACK = 33,333333 KG @muted
1 LEMBAR = 0,333333 KG @muted
1 PCS KTP = 0,001437 KG @muted
1 PCS KTL = 0,001302 KG @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Konversi select | conversions with base unit = the item unit: `id`, `name`, base unit | lookup → `GET /api/app/master/unit-conversion?base_unit_id=<id>` (global lookup read, user Q14) | `item:rm:write`, `item:fg:write` | AC8, AC9, AC10 |
| Unit lines | per unit: `name`, value in the base unit (6 decimals) | `GET /api/app/master/unit-conversion/:id` (A6: also readable with an item write key) | `item:rm:write`, `item:fg:write` | AC8 |
| Simpan | `unit_conversion_id` in the item body | `POST`, `PUT /api/app/item/{fg,rm}` (as today) | `item:rm:write`, `item:fg:write` | AC8, AC9, AC10, AC17 |
| Field errors | `unit_conversion_id`, `unit` | – | – | AC9, AC17 |

### Tab Satuan — delta

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Hapus (row, bulk) | – | `DELETE /api/app/master/unit/:id`, bulk delete; 409 → toast with the server message (items and conversions now count) | `master:unit:delete` | AC16 |

## Permission matrix

| Action (permission) | Unit reader | Unit editor | Item editor | Any active account |
|---|---|---|---|---|
| Open the unit page and the Konversi tab (`master:unit:read`) | allow | allow | deny | deny |
| Read one conversion and "Cek hitung" (`master:unit:read`) | allow | allow | allow (detail only, A6) | deny |
| Create a conversion (`master:unit:create`) | deny | allow | deny | deny |
| Change a conversion (`master:unit:update`) | deny | allow | deny | deny |
| Delete a conversion (`master:unit:delete`) | deny | allow | deny | deny |
| Read the conversion picker list (no key, global lookup read) | allow | allow | allow | allow |
| Select a conversion on an item (`item:rm:write`, `item:fg:write`) | deny | deny | allow | deny |

"Unit editor" holds the `master:unit:*` keys; a role can hold only some of them.

## List loading mode (user decision, FD04)

| Screen | Mode | Page size | `maxPages` | `staleTime` | Decided |
|---|---|---|---|---|---|
| Tab Konversi | infinite scroll | 20 | 10 | 30 s | 2026-12-01, user (Q13) |
| Tab Satuan | as today | as today | – | as today | unchanged |

## List state in the URL (FD04)

| URL param | Control | Default |
|---|---|---|
| `tab` | tabs | `unit` |
| `search` | search input (tab Satuan, as today) | empty |
| `conversion_search` | search input (tab Konversi), debounced; separate from `search` so the Satuan loader does not rerun (CODE fe r1 S2-F1) | empty |
| `panel`, `id` | side panel | closed |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Konversi create and edit | `name`, `base_unit_id`, `levels[]` (`parent_unit_id`, `parent_quantity`, `child_unit_id`, `child_quantity`) | 409 name → `name`; 422 → `name`, `levels.<i>.*`; 409 base unit in use → `base_unit_id`; 409 level with children → toast | implemented |
| Cek hitung | `quantity`, `from_unit_id`, `to_unit_id` | 422 → the field | implemented |
| Item RM form, FG Builder | `unit_conversion_id` (new, optional, nullable) | 422 → `unit_conversion_id`; 422 unit mismatch → `unit` | implemented |

## States

- Konversi tab empty: "Belum ada konversi satuan." with "Tambah Konversi" (only with `master:unit:create`).
- Search without match: "Konversi tidak ditemukan."
- Side panel loading: skeleton of the fields. Load error: Alert in the panel with "Coba lagi".
- Cek hitung busy: the result line shows a spinner; error 422 shows under its field.
- Item "Konversi" select without a match for the unit: the select shows only "Tanpa konversi"
  and the hint "Belum ada konversi dengan satuan dasar <unit>."
