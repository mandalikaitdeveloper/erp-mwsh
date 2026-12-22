# QC special test required per item — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/item/` (RM side panel, FG Builder) and
`apps/web/src/features/qc/incoming/` ("Cek Kualitas"). Routes: `apps/web/src/app/(application)/item/`,
`apps/web/src/app/(application)/qc/incoming/`. QA report (black box per AC): the joint report of branch
`feature/item-s12d-followups` in `docs/qa/`.

This change adds no route and no screen. It adds one field to the RM side panel and the FG Builder, and it locks the
tick "Ada uji khusus" in the "Cek Kualitas" dialog for a flagged item (README BR2, BR5).

## Screen flow

```mermaid
flowchart LR
  rmlist["/item/rm (entry: item editor)"] -->|"+ Tambah / Ubah"| rmsheet{{"RM side panel"}}
  rmsheet -->|"Simpan"| rmlist
  fglist["/item/fg (entry: item editor)"] -->|"+ Tambah / Ubah"| builder["FG Builder"]
  builder -->|"Simpan"| fglist
  detail["/qc/incoming/$slug (entry: QC staff)"] -->|"Cek Kualitas"| check{{"Cek Kualitas dialog"}}
  check -->|"Simpan"| detail
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/item/rm` (RM side panel) | Create and edit an RM item | `item:rm:read` | Simpan (`item:rm:write`) | implemented (field) |
| `/item/fg` (FG Builder) | Create and edit an FG item | `item:fg:read` | Simpan (`item:fg:write`) | implemented (field) |
| `/qc/incoming/$slug` ("Cek Kualitas" dialog) | Save the check of a lot | `qc:incoming:read` + PO category scope | Simpan (`qc:incoming:decide`) | implemented (locked tick) |

## Screen design decisions (frontend-design, 2026-12-22)

| Decision | Choice | Rule |
|---|---|---|
| Task | An item editor marks an item once; QC meets the lock on every check of that item. Rare edit, frequent check | – |
| Floorplan | No new floorplan. The RM side panel stays a one-column side panel; the FG Builder keeps its steps; "Cek Kualitas" stays a dialog (special-test ui.md, DS-F04 deviation) | DS-O01, DS-F04 |
| Field placement | RM side panel: the checkbox "Wajib uji khusus" below "Others". FG Builder, Pembelian step: the checkbox below "Rencanakan Pembelian", shown only while that box is on; the Review step lists it in the Pembelian block. Changed by live QA (2026-12-22): the Detail step held the checkbox, but "Rencanakan Pembelian" is on the later Pembelian step, so a new FG never showed it | DS-O01 |
| Field help | Help text under the checkbox: "QC wajib mencatat uji khusus saat Cek Kualitas item ini." | DS-M01 |
| Dependent field | Turning "Rencanakan Pembelian" off hides "Wajib uji khusus" and clears it; no confirmation, because the save is still open | BR2 |
| Locked tick | "Ada uji khusus" shows on and disabled, with the hint "Item ini wajib uji khusus" under it. The first special test card opens at once. "Keluarkan" of the last card is hidden | BR5 |
| Messages | The 422 of BR6 and BR8 shows as the existing Alert above "Simpan" with the server message. A 422 after a flag change (BR9) reloads the lot so the tick shows locked | DS-M02 |
| Item list | No new column and no filter (ASSUMPTION A1) | – |

## Elements

### RM side panel (delta of `docs/modules/item/ui.md` → RM side panel)

Floorplan: side panel (one column).

```wireframe
Ubah Item RM @primary
SKU | Nama | Kategori | Satuan | Status | Min Stok
[ ] Others
[ ] Wajib uji khusus
QC wajib mencatat uji khusus saat Cek Kualitas item ini. @muted
Batal | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Checkbox "Wajib uji khusus" | `special_test_required` | Simpan → `POST /api/app/item/rm`, `PUT /api/app/item/rm/:id` | `item:rm:write` | AC1 |
| Activity log entry | old and new `special_test_required` | – (item activity log) | `item:rm:read` | AC4 |

### FG Builder, Pembelian and Review steps (delta of `docs/modules/item/ui.md` → FG Builder)

Floorplan: wizard (existing).

```wireframe
Pembelian @primary
[x] Rencanakan Pembelian
[ ] Wajib uji khusus
QC wajib mencatat uji khusus saat Cek Kualitas item ini. @muted
Supplier (n/5) | + Tambah Supplier
Kembali | Tinjau @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Checkbox "Wajib uji khusus" (only with `plan_purchase`) | `special_test_required`, `plan_purchase` | Simpan → `POST /api/app/item/fg`, `PUT /api/app/item/fg/:id` | `item:fg:write` | AC2, AC3 |
| Review row "Wajib uji khusus: Ya / Tidak" (Pembelian block) | `special_test_required` | – | `item:fg:read` | AC3 |

### Item CSV import and export (delta of the item report keys)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column `SPECIAL TEST REQUIRED` (`Ya` / `Tidak`) | `special_test_required` | export and import of `/item/rm`, `/item/fg` (existing endpoints) | `item:rm:write`, `item:fg:write` (import); read keys (export) | AC5 |

### Cek Kualitas dialog (delta of `../special-test/ui.md` → Cek Kualitas dialog)

Floorplan: dialog (known deviation of DS-F04).

```wireframe
Cek Kualitas @primary | Cek ke-1 @muted
Uji Visual @primary
[x] Ada uji khusus (terkunci)
Item ini wajib uji khusus @muted
Uji Khusus 1 @card
Tambah Uji Khusus
Rekomendasi | Kelanjutan lot
Batal | Simpan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Tick "Ada uji khusus", locked, with the hint | the lot field `special_test_required` of the Incoming detail | – | `qc:incoming:decide` | AC6 |
| Simpan | the check with `special_tests` | `POST /api/app/qc/incoming/:slug/decisions` | `qc:incoming:decide` | AC7, AC8, AC9, AC10 |
| Alert above "Simpan" | the 422 message (`QC_SPECIAL_TEST_REQUIRED`, BR8 message) | – | – | AC7, AC11, AC12 |

## Permission matrix

| Action (permission) | Item editor RM | Item editor FG | QC staff | Kepala QC |
|---|---|---|---|---|
| set the flag on an RM item (`item:rm:write`) | allow | deny | deny | deny |
| set the flag on an FG item (`item:fg:write`) | deny | allow | deny | deny |
| see the locked tick and save a check (`qc:incoming:decide`) | deny | deny | allow | allow |

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| RM side panel | `special_test_required` (added) | 422 → field | implemented |
| FG Builder | `special_test_required` (added, depends on `plan_purchase`) | 422 → field | implemented |
| Cek Kualitas | `special_tests` (existing); the form field `has_special_tests` is forced on for a flagged lot | 422 `QC_SPECIAL_TEST_REQUIRED` → Alert | implemented |
