# Purchase — Draft PO move panel — UI

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/`. Routes:
`apps/web/src/app/(application)/purchase/po/`. QA report (black box per AC): `docs/qa/2026-12-31-purchase-draft-move-panel.md`.

Status of every item in this file: `implemented` on `feature/po-change-supplier-sheet` ([plan](../../../plans/2026-12-31-draft-move-panel.md)), unless a row says another status.
Rules and examples: [README](README.md). Endpoints: [api.md](api.md). Flow: [flow.md](flow.md).
The base screens are PU2 ([draft-flexibility ui.md](../draft-flexibility/ui.md)). This file lists only what changes.

## Screen design decisions

| ID | Decision | Choice | Alternatives | Rule or source |
|---|---|---|---|---|
| U1 | Task | Purchase staff regroup open drafts before submit, a few times per day per buyer | – | README Purpose |
| U2 | Container of both forms | A centered dialog (`Dialog`, at most 896 px wide and 90% of the screen high, with a 16 px side margin; the whole screen on a phone). The header and the footer stay visible, and the body scrolls. "Panel" in this file means this dialog | The PU2 pages; a side panel (until 2027-01-01) | user 2027-01-01. Deviation from DS-F04, see Known deviations |
| U3 | Row actions | One `DropdownMenu` with the tooltip "Pilih aksi" on a `DRAFT` row that the user may write. Every other row keeps the direct detail arrow | Three buttons per row | DS-G04, BR1, BR2 |
| U4 | Panel state | React state of the screen that opens the panel. The URL does not change, so the list keeps its search and tab (AC3) | A URL param | BR3 |
| U5 | Start values | From a menu: every line checked with its full quantity, no supplier. From an item row: only that line, or no line when it left the draft | No line checked | PU2 page behavior; ASSUMPTION-3 |
| U6 | Supplier picker | One combobox. The first option is the current supplier with the text "Supplier saat ini". The linked suppliers follow (PU2 BR3) | A switch "Ganti supplier" | BR5 |
| U7 | Destination | Radio group: "Draft baru" and "Draft yang ada". The second one shows a combobox of the drafts. A blocked draft is disabled with its cause | A radio per draft (PU2): up to 50 rows | DS-O02, BR6 |
| U8 | Destination of a whole-draft change | The section "Tujuan" is hidden, because the draft keeps its slug (BR8) | A disabled section | DS-O03 |
| U9 | Preview | The PU2 preview: 300 ms after the last input change, the last answer wins, nothing is written | A preview button | PU2 U6 |
| U10 | Primary action | "Simpan" (`success`) in the panel footer. A refusing cause disables it, with the reason beside it | "Ganti Supplier" | DS-B01, DS-B02, DS-W01, AC10 |
| U11 | MOQ | A row in the warning strip. It never disables "Simpan" | A message at the quantity field | BR9, DS-M01 |
| U12 | After a save | The panel closes, the screen stays, and a toast names the destination | Open the destination | ASSUMPTION-2 |
| U13 | Unsaved input | `usePanelGuard`, mounted in a child that unmounts with the panel (L511) | – | DS-O05, AC19 |
| U14 | Lost answer | DS-M07 in the panel. One key per panel open, as PU2 U10 | An error toast | DS-M07, FS10, FS12 |
| U15 | Merge confirmation | The PU2 confirm dialog stays. It opens over the panel | No dialog | DS-M03 |

### Known deviations

DS-F04: both forms hold line items, and a `Dialog` is not for forms. The user chose a container over the current screen (2026-12-31)
and a centered dialog (2027-01-01). `docs/DESIGN.md` → Known Deviations has one row for both.

DS-O05: both dialogs ask "Buang perubahan?" before a close, because they hold line items.

## Screen flow

Purchase staff (`purchase:po:<category>:read`, `:write`). Entry point: `/purchase/po`, tab "Draft" or "Revision", or a draft detail.

```mermaid
flowchart LR
  list["/purchase/po (tab Draft or Revision)"] -->|"Pilih aksi, Detail"| detail["/purchase/po/$slug (DRAFT)"]
  list -->|"Pilih aksi, Ubah Supplier"| move[/"Panel Ubah Supplier"/]
  list -->|"Pilih aksi, Gabung Draft"| merge[/"Panel Gabung Draft"/]
  list -->|"Gabungkan (n)"| merge
  detail -->|"Lainnya or item row, Ubah Supplier"| move
  detail -->|"Lainnya, Gabung Draft"| merge
  detail -->|"Lainnya, Pisah Priority"| priority["/purchase/po/$slug/split?kind=priority (existing)"]
  move -->|"Simpan"| opener["The screen that opened the panel"]
  merge -->|"Gabungkan"| confirm{{"Gabungkan dialog"}}
  confirm -->|"Gabungkan"| opener
```

One exception: a merge from a detail can remove the PO of that detail, when the user picks another main draft. The screen then
opens the detail of the main draft.

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po` (existing) | Row menu "Pilih aksi"; both panels; "Gabungkan (n)" opens the panel | `purchase:po:<category>:read` | Ubah Supplier, Gabung Draft (`:write`) | implemented |
| `/purchase/po/$slug` (existing) | Menu "Lainnya" and the item row button open the panels | `purchase:po:<category>:read` | Ubah Supplier, Gabung Draft (`:write`) | implemented |
| `/purchase/po/$slug/split` (existing) | "Pisah Priority" only. Any other `kind` redirects to `/purchase/po/$slug` | `purchase:po:<category>:read` | Pisahkan (`:write`) | implemented |
| `/purchase/po/$slug/supplier` | Old address: redirects to `/purchase/po/$slug` | as the target | none | implemented (page removed) |
| `/purchase/po/merge` | Old address: redirects to `/purchase/po` | as the target | none | implemented (page removed) |

## Elements

### PO list `/purchase/po` (delta)

Floorplan: list report (unchanged). List loading mode: infinite (kept).

```wireframe
Draft | Waiting Approval | Revision | Ordered | Cancelled
PO (12) | 2 terpilih [x] | Ajukan Persetujuan (2) | Gabungkan (2) | Tampilan
Table @table
Pilih aksi: Detail | Ubah Supplier | Gabung Draft
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Column "Aksi", menu "Pilih aksi" (`aria-label` "Pilih aksi untuk <label>") | shown on a row with `status` = `DRAFT` when the user holds `:write` of `category` | opens the menu | `purchase:po:<category>:write` | AC1 |
| Menu item "Detail" | – | → `/purchase/po/$slug` | `:read` | AC1 |
| Menu item "Ubah Supplier" | – | → panel "Ubah Supplier" of the row | `:write` | AC1, AC3 |
| Menu item "Gabung Draft" | – | → panel "Gabung Draft", the row is the main draft | `:write` | AC1, AC16 |
| Detail arrow (existing) | every other row | → `/purchase/po/$slug` | `:read` | AC2 |
| PO card below `lg` (existing) | the same menu or arrow at the same place | as above | as above | AC1, AC2 |
| Gabungkan (<n>) (existing toolbar action) | label, limits, and reasons as PU2 | → panel "Gabung Draft" with the selected rows; the first row in list order is the main draft | `:write` of each row category | AC17 |

The column header reads "Aksi" on the tabs "Draft" and "Revision", and "Detail" on the other tabs. A merge clears the row selection.

### PO detail `/purchase/po/$slug` (delta)

Floorplan: object page in display mode (unchanged).

```wireframe
Kembali | DPO-001 | Draf @muted | Ajukan Persetujuan @primary | Ubah Draf | Lainnya
Lainnya: Ubah Supplier | Gabung Draft | Pisah Priority | --- | Hapus Draf @destructive
Item PO: Table @table | Ubah Supplier (per baris)
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Menu "Lainnya" → Ubah Supplier | replaces "Ganti Supplier" and "Pisah Draft"; hidden on a draft without lines; disabled on `PENDING_APPROVAL` with "PO sedang dalam proses Approval" (existing) | → panel "Ubah Supplier" | `:write` | AC18 |
| Menu "Lainnya" → Gabung Draft | shown on a `DRAFT` (existing) | → panel "Gabung Draft", this PO is the main draft | `:write` | AC16, AC18 |
| Item row button "Ubah Supplier" | shown on a `DRAFT` (existing place) | → panel "Ubah Supplier" with that line checked | `:write` | AC18 |
| Blocker strip, cause `SUPPLIER_INACTIVE` | action text "Ubah Supplier" | → panel "Ubah Supplier" | `:write` | AC18 |

The section "Perubahan Supplier" and the history texts of PU2 do not change. A move with the current supplier shows the
existing history text "Draft dipisah".

### Panel "Ubah Supplier"

Floorplan: dialog form (U2).

```wireframe
Ubah Supplier @primary | DPO-001 · HELICONIA · IDR @muted | Tutup
Item yang dipindah: [x] Semua item (2)
[x] Box UK S | Dipesan 7.000 Pcs | Qty pindah: 3.000 | Sisa 4.000 Pcs
[ ] Box UK L | Dipesan 2.000 Pcs @muted
Supplier: SINAR · LOCAL · IDR · Mendukung 1 dari 1 item
Tujuan: (o) Draft baru | ( ) Draft yang ada: DPO-009
Dampak: Table @table
Ringkasan: DPO-001 Rp10.000.000 → Rp7.000.000 | Draft baru Rp2.700.000
Alert: Qty di bawah MOQ supplier: Box UK S. Qty 3.000 Pcs, MOQ 5.000 Pcs. @warning
Catatan perubahan: Harga lebih murah
Batal | Simpan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | title "Ubah Supplier"; draft label, `supplier.name`, `currency` | read → `GET /api/app/purchase/po/:slug` | `:read` | AC3 |
| Semua item, checkbox per line | item name, `ordered_qty`, unit, Priority badge | – | `:write` | AC4 |
| Qty pindah (per checked line) | starts at `ordered_qty`; "Sisa <n> <unit>" beside it; a value above `ordered_qty` or 0 shows a message at the field | sent as `lines[].quantity` | `:write` | AC4, AC5, AC6 |
| Supplier (required) | first option: the current supplier with "Supplier saat ini"; then `suppliers[]` with `name`, `category`, `currency`, `covered_line_count` of `line_count`, and the preferred text | read → `GET /api/app/purchase/po/:slug/supplier-options?line_slugs=…` | `:write` | AC4, AC7 |
| Tujuan | "Draft baru" (default) and "Draft yang ada"; the combobox shows `targets[]`: `label`, and the text of `blocked_cause` on a disabled draft. Without a draft, the second choice is disabled with "Belum ada draft lain dari supplier ini". Hidden on a whole-draft change (U8) | sent as `target` | `:write` | AC8, AC9, AC11 |
| Dampak (table) | per moved line: item, moved quantity, price before → after, line total, WO, Priority | read → `POST /api/app/purchase/po/:slug/supplier-change/preview` | `:write` | AC4, AC7, AC8 |
| Ringkasan | per touched draft: `label`, `total_before`, `total_after`, category, currency (PU2 text) | same | `:write` | AC4, AC11 |
| Warning strip | `warnings[]`, with the MOQ row "Qty di bawah MOQ supplier: <item>" and "Qty <n> <unit>, MOQ <m> <unit>" | same | – | AC12, AC13 |
| Blocker strip | `blockers[]` (PU2 rows and the row "Tidak ada qty yang tersisa di draft asal") | same | – | AC9, AC10, AC15 |
| Catatan perubahan | required with another supplier; the label ends with "(opsional)" with the current supplier | sent as `note` | `:write` | AC7, AC14 |
| Batal | asks "Buang perubahan?" when an input changed | closes the panel | – | AC19 |
| Simpan (primary) | the whole panel | `POST /api/app/purchase/po/:slug/supplier-change` | `:write` of the PO category and the supplier category | AC4, AC7, AC8, AC11, AC12 |

Toasts. A new draft: "<n> item dipindah ke <label> (draft baru)". An existing draft: "<n> item dipindah ke <label>". A
whole-draft change: "Supplier <label> diubah ke <supplier>". `<label>` comes from `formatPoNumberLabel`.

Messages. They follow PU2 → Ganti Supplier: 403, 409, and 422 in the panel. A refusal and a lost answer show above the footer buttons, so a
scrolled form cannot hide them (DS-M01). The panel "Gabung Draft" does the same. A 400 goes to its field: `note`, `supplier_slug`,
or `lines.<n>.quantity`. A change of the lines or the supplier sets the destination back to "Draft baru".

### Panel "Gabung Draft"

Floorplan: dialog form (U2). The parts and the texts are the PU2 page "Gabung Draft"
([PU2 ui.md](../draft-flexibility/ui.md#gabung-draft-purchasepomergedraftsslugmainslug)). These points change:

```wireframe
Gabung Draft @primary | HELICONIA · IDR @muted | Tutup
Draft yang digabung: Tambah draft (combobox) @muted
Table @table
Perbedaan | Hasil: Table @table
Alasan (opsional)
Batal | Gabungkan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Selection | the drafts and the main draft live in the panel, not in the URL | read → `GET /api/app/purchase/po/:slug` per draft | `:read` | AC16, AC17 |
| Tambah draft | as PU2 | read → `GET /api/app/purchase/po?tab=draft&supplier_slug=…` | `:read` | AC16 |
| Draft table, Perbedaan, Hasil | as PU2; a wide table scrolls inside its own region (DS-L05) | read → `POST /api/app/purchase/po/merge/preview` | `:write` | AC16, AC17 |
| Batal | asks "Buang perubahan?" when the selection, the main draft, or the reason changed | closes the panel | – | – |
| Gabungkan (primary) | as PU2 | → Gabungkan dialog (existing) → `POST /api/app/purchase/po/merge` | `:write` | AC17 |

## Permission matrix

Roles come from the PU2 matrix. A system position passes every check. The actions are allowed under act-as, as in PU2.

| Action (permission) | Staff Purchase (`<category>:read`, `:write`) | Approver PO (`<category>:read`, `:approve`) | Purchase read only (`<category>:read`) |
|---|---|---|---|
| see the menu "Pilih aksi" with "Ubah Supplier" and "Gabung Draft" (`:write`) | allow | deny | deny |
| see the direct detail link or "Detail" (`:read`) | allow | allow | allow |
| move lines within one category (`:write`) | allow | deny | deny |
| move lines to a supplier of another category (`:write` of both) | allow when both keys are held | deny | deny |
| merge drafts (`:write`) | allow | deny | deny |

## List loading mode (user decision, FD04)

No new list screen. `/purchase/po` keeps mode infinite.

## List state in the URL (FD04)

`/purchase/po` keeps its params. The params of the removed pages (`lines`, `drafts`, `main`) disappear with them.

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Ubah Supplier | `expected_version`, `supplier_slug`, `lines[]` (`line_slug`, `quantity`), `target`, `note`, `idempotency_key` | 400 → field; 403, 404, 409 → panel `Alert` (stale version with "Muat Ulang"); 422 `PO_ACTION_BLOCKED` → blocker strip; other 422 → panel `Alert` | implemented |
| Gabung Draft | as PU2 | as PU2 | implemented (container only) |

## States

| Screen | Loading | Empty | Error | No permission |
|---|---|---|---|---|
| Panel "Ubah Supplier" | `Skeleton` while the draft loads; the preview region has its own `Skeleton` (DS-M04) | no other linked supplier: the picker holds the current supplier and the text "Belum ada supplier lain yang terhubung dengan item ini. Tambahkan di master item." | draft read: panel `Alert` with "Coba Lagi"; preview: section `Alert` with "Coba Lagi" | "Anda tidak memiliki akses untuk mengubah draft ini" |
| Panel "Gabung Draft" | as above | fewer than 2 drafts: "Pilih minimal 2 draft untuk digabung" and the picker | as above | as above |
| Either panel, PO not a `DRAFT` | – | – | panel `Alert` "Hanya draft yang dapat diubah" | – |
| Save confirmed, refresh failed | – | – | success toast and the DS-M07 notice "PO tersimpan. Data terbaru gagal dimuat." on the screen that stays | – |
