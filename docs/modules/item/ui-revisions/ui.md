# Item UI revisions — UI

Delta on the item screens of slice 1 ([../ui.md](../ui.md)), S1b ([../issuance/ui.md](../issuance/ui.md)), S2 ([../purchase/ui.md](../purchase/ui.md)), and S2B ([../purchase-csv/ui.md](../purchase-csv/ui.md)), and on the shared report toolbar. Every element that this file does not name stays. Status of every row: implemented ([plan](../../../plans/2026-11-30-item-ui-revisions.md)).

## Screen flow

```mermaid
flowchart LR
  L[FG / RM item list] -->|Filter| FD[Filter dialog: Terapkan]
  FD --> L
  L -->|CSV / Print PDF| R[File or print window: visible columns]
  L -->|select rows: Aksi| M[Selection menu: bulk actions only]
  L -->|select rows: CSV n / Print PDF n| R
  L -->|Lainnya: Import| IM[Item import page]
  L -->|Tambah / Ubah| SP[FG Builder / RM side panel: one column]
  IL[Issuance list / rekap] -->|Catat or row Catat| CP[Catat side panel]
  CP -->|Simpan| IL
  IL -->|Lainnya: Import| II[Issuance import page]
  II -->|Unduh Template| T[CSV with every eligible SKU]
```

Entry: unchanged. The FG item list needs `item:fg:read`; the RM item list needs `item:rm:read`; the issuance list needs the `read` key of its type (parent BR13, BR14; issuance BR16).

## Screen design decisions (frontend-design, 2026-11-30)

These decisions follow `docs/DESIGN.md` → Screen Patterns and the earlier item decisions. They come before the Elements tables (L326). Three of them are ERP decisions of the user that `docs/DESIGN.md` records in the same change: plan task T5 and note N2 ([plan](../../../plans/2026-11-30-item-ui-revisions.md)) write DS-G01, DS-F04, and DS-B02 before any `fe` task starts.

| Screen | Decision | Rules |
|---|---|---|
| FG and RM item lists | Floorplan stays list report. The filter area holds the search box (live, debounced) and one "Filter" button. The button uses `variant="default"` and a count badge while a filter is active, as `ForecastFilterDialog`. No other filter control stays in the row. "Atur Ulang" leaves the row; "Reset Semua" in the dialog clears the filters (README BR1) | DS-F02, G01 (ERP note) |
| Filter dialog | A `Dialog` (`sm:max-w-2xl`) with the `SelectFilter` controls and the supplier combobox in two columns when the dialog body is at least 28rem wide (container query `@md:grid-cols-2`; one column on a phone), in the old row order (user, 2026-11-30, after the live QA in a 536 px pane). Footer: "Reset Semua" (left, ghost), "Batal", "Terapkan" (primary). The dialog edits a draft; "Terapkan" writes every value to the URL at once and resets the page to 1. ERP decision (user, 2026-11-30): a filter dialog applies on "Terapkan"; the search box stays live | DS-G01 (ERP note), B01, O01 |
| Shared report toolbar (`ListReportToolbar`, every caller) | Right group, in order: reload (icon), column settings, "CSV", "Print PDF", "Lainnya". "CSV" and "Print PDF" are `outline` `sm` buttons with the `Download` and `Printer` icons; a caller may render its own button there (for example a CSV menu with modes). "Lainnya" holds the data actions of the screen (Import, Sheet sync, Kunci atau Buka Kunci) and, below `xl`, the reload. The "Ekspor" popover and its scope groups go away (README BR3) | DS-B02 (ERP note), B04 |
| Selection state of the same toolbar | Left group: title with count, then "<n> terpilih", "Batalkan Pilihan", and one `DropdownMenu` button "Aksi". The menu lists the bulk actions of the screen only. A caller without bulk actions shows no "Aksi". With selected rows, the "CSV" and "Print PDF" buttons read "CSV (<n>)" and "Print PDF (<n>)" and report the selected rows; without a selection they report all filtered rows. Every action keeps its permission check (README BR4, user 2026-11-30) | DS-B02, G05, W01 |
| Item report columns | No column picker. The list passes `onVisibleColumnIdsChange` to `DataTable`, as Forecast. Print PDF: the visible columns that have a report key, in table order. CSV: the required import columns first, then the visible optional ones in table order. The "Supplier" column maps to the six supplier keys; "Others" maps to `is_others`. The buttons stay disabled until the visible columns are known (README BR5) | `list-and-table.md` → Export |
| Item issuance report columns | No "Pilih Kolom" group. Print PDF: the visible columns. CSV: the import format, unchanged (README BR6) | issuance BR11 |
| FG Builder, RM side panel, supplier cards, mass edit | One column in every step and card: `grid-cols-1` only. The review step lists one label and value per row (README BR8) | DS-O01 |
| Size combobox (FG Builder, step Detail) | "Buat baru: <text>" shows only when the text is a whole number above 0. Otherwise the list shows "Ukuran tidak ditemukan" (README BR9) | DS-O04, W03 |
| Item forms | Every item form sets `noValidate`, so only the form messages show (README BR10). Other forms keep the Known Deviation | DS-N02 |
| Leave guard of an item side panel | Navigation with unsaved changes asks "Buang perubahan?" with "Buang" (destructive) and "Batal", the same dialog as a close (README BR11) | DS-O05, W04 |
| Catat issuance | Side panel (`Sheet`, right, `sm:max-w-xl`) over the issuance list or rekap, opened by `?panel=catat&catat_item_id&catat_year&catat_month`. The panel keys have their own names because the rekap already uses `year` and `month` for its period (`packages/shared/src/item/issuance/issuance.schema.ts:139-141`); closing the panel removes only the panel keys. Floorplan: object create and edit in a side panel. ERP decision (user, 2026-11-30): a side panel may hold one fixed list of quantity fields (one per channel, no add or remove). Footer: "Batal", "Simpan" (success). The body is one column: Item, Periode, then the channel table (code and name, quantity right-aligned, "Terkunci" or "Nonaktif" pill) and the total row. The DS-M07 states move from the page unchanged. Closing the panel keeps the list search (README BR12) | DS-F04 (ERP note), O05, M07, B01 |
| Issuance import, step Unggah | "Unduh Template" keeps its two items. Each item downloads the server CSV (README BR13). The step uses one column below `md` and has no horizontal overflow at 1024 px (README BR2) | DS-L05, L07 |

## Elements

### FG and RM item lists `/item/{fg,rm}`

```wireframe
Finish Goods                                                        [Tambah]
Daftar Utama | Discontinue | Sampah
[ Cari SKU, nama, satuan, kategori, atau supplier        ] [Filter 2]
Produk (124)  3 terpilih [x] [Aksi v]        [↻] [Kolom v] [CSV] [Print PDF] [... Lainnya]
[ ] SKU | Nama | Kategori | ... | ⋯
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Search | `search` | live, debounced | `GET /api/app/item/{fg,rm}?search` | read | AC4 |
| "Filter" button | active filter count | opens the filter dialog | – | read | AC1, AC2 |
| Filter dialog | Kategori, Status, Satuan, Others, Supplier; FG also Rencanakan Pembelian, Ukuran, Gender | "Terapkan", "Reset Semua", "Batal" | `GET /api/app/item/{fg,rm}?category_id&status&unit_id&is_others&supplier_slug&plan_purchase&size&gender` | read | AC2–AC5 |
| "CSV" | required import columns + visible optional columns, all filtered rows | download | `POST /api/app/item/{fg,rm}/report/csv` (existing; columns from the screen) | read | AC7, AC14–AC16 |
| "Print PDF" | visible columns, all filtered rows | print window | `POST /api/app/item/{fg,rm}/report/print` (existing) | read | AC7, AC13, AC16 |
| "Lainnya" | – | "Import" link | – | read (page); write runs the import | AC8 |
| "Aksi" menu | selected ids | "Ubah Status", "Ubah Others", "Rencanakan Pembelian" (FG) | existing bulk endpoints | write | AC10, AC12 |

Trash view: unchanged (DS-B06). It shows no "CSV", "Print PDF", "Lainnya", or "Aksi".

### FG Builder and RM side panel

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Every field | as today | one field per row | unchanged | write | AC22, AC23 |
| Ukuran | size list, new whole number | "Buat baru" only for a whole number above 0 | unchanged | `item:fg:write` | AC24, AC25 |
| Required fields | – | form messages only (`noValidate`) | – | write | AC26 |
| Leave dialog | – | "Buang" or "Batal" | – | write | AC27, AC28 |

### Item issuance list and rekap `/item/issuance/{fg,rm}` and `/rekap`

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Toolbar | as the shared toolbar above; no "Pilih Kolom" | "CSV" (import format), "Print PDF" (visible columns) | `POST /api/app/item/issuance/{fg,rm}/report/{csv,print}` and `/rekap/report/{csv,print}` (existing) | `export` for CSV, read for print | AC9, AC17 |
| "Catat" (header, empty state, row) | `item_id`, `year`, `month` | opens the Catat side panel | – | write | AC29, AC30 |

### Catat side panel `?panel=catat&catat_item_id&catat_year&catat_month`

```wireframe
Catat Issuance Finish Goods                                            [x]
Item        [ FG-QA-001 — Parfum QA                                   ▾ ]
Periode     [ Okt 2026 ▾ ]
(the form wrapper renders the required marks of Item and Periode, DS-O01)
Qty per Channel
  ONLINE   Online                     [   12 ]  Terkunci
  OFFLINE  Offline                    [    3 ]
  Total                                   15
                                              [Batal] [Simpan]
```

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| Item | picker, or read-only "SKU — Nama" from a row | pick | `GET /api/app/item/issuance/{fg,rm}/items?search&take` | write | AC29, AC30 |
| Periode | month, at most the latest closed period | pick | – | write | AC29 |
| Qty per channel | channel code, name, quantity, lock and active state, total | edit | `GET /api/app/item/issuance/{fg,rm}/entry?item_id&year&month` (existing) | write | AC29, AC32 |
| "Simpan" | changed channels only | save | `PUT /api/app/item/issuance/{fg,rm}` (existing) | write | AC29 |
| Close (Batal, Esc, outside, navigation) | – | "Buang perubahan?" when changed | – | write | AC31 |

### Issuance import page `/item/issuance/{fg,rm}/import`

| Element | Data shown or sent | Action | Endpoint | Permission | AC |
|---|---|---|---|---|---|
| "Unduh Template" → "Template Satu Channel" | `SKU,QTY` and one row per eligible SKU | download | `GET /api/app/item/issuance/{fg,rm}/import/template?mode=single` | import | AC34, AC35, AC37 |
| "Unduh Template" → "Template Semua Channel" | `SKU` and every active channel code, one row per eligible SKU | download | `GET /api/app/item/issuance/{fg,rm}/import/template?mode=multi` | import | AC36, AC37 |

### Item import (no screen change)

The template, the export CSV, and the print lose DESCRIPTION (README BR7). The import page text does not name DESCRIPTION today; no screen change.

## Permission matrix

| Action | Item reader | Item writer | Issuance reader | Issuance writer | Issuance importer |
|---|---|---|---|---|---|
| Filter, CSV, Print PDF on item lists | allow | allow | deny | deny | deny |
| "Aksi" bulk items on item lists | deny | allow | deny | deny | deny |
| "CSV (<n>)", "Print PDF (<n>)" for selected rows on item lists | allow | allow | deny | deny | deny |
| Print PDF on issuance lists | deny | deny | allow | allow | allow |
| CSV on issuance lists | deny | deny | allow with `export` | allow with `export` | allow with `export` |
| Open Catat side panel and save | deny | deny | deny | allow | deny |
| Download issuance template | deny | deny | deny | deny | allow |

A user holds the keys of several columns at once; each action checks its own key.

## Messages

| Case | Channel | Text |
|---|---|---|
| Template download failed | `errorAtom` toast | "Template gagal diunduh. Coba lagi." |
| Size text not a whole number | combobox empty text | "Ukuran tidak ditemukan" |
| Leave with changes | dialog | "Buang perubahan?" / "Buang" / "Batal" |

## Known deviations kept

- Old FG and RM screens (`inventory/fg`, `inventory/rm`) keep their own column pickers inside their CSV and print buttons; only the toolbar layout changes (README → Scope).
- Sales analytics keeps its report logic; only the toolbar layout changes.
- Old FG and RM: the bulk dialogs (`BulkOthersDialog`, `FGBulkStatusDialog`) and the selected-row reports stay buttons beside the selected count, through the toolbar prop `legacySelectedActions`, with the shared `GenericReportActions` label "Cetak / PDF Terpilih". New callers use the "Aksi" menu (`selectionMenu`). Remove the prop with the old screens (slice S12).
- The size combobox shows its empty text through the optional `emptyText` prop of `EnhancedCreatableCombobox`; the create rule is the shared `isFgSizeText` of `features/item/fg/builder/builder.schema.ts`.
