# Purchase — Draft PO flexibility — UI

Changed by [draft-move-panel](../draft-move-panel/ui.md) (2026-12-31): the pages "Ganti Supplier", "Gabung Draft", and "Pisah Draft"
ended. The side panels "Ubah Supplier" and "Gabung Draft" replace them. Only the page "Pisah Priority" stays (`kind=priority`).
For the panels, read that file in place of U2, U3, U7, the screen flow of the buyer, and the sections of these three pages.

Design rules: `docs/DESIGN.md`. Feature code: `apps/web/src/features/purchase/po/` (PO list, detail, approval inbox, the three
action pages) and `apps/web/src/features/forecast/rm/` (the RM Recommendation row mark). Routes:
`apps/web/src/app/(application)/purchase/po/`. QA report (black box per AC): `docs/qa/<YYYY-MM-DD>-purchase-draft-flexibility.md`.

Status of every item in this file: `implemented` on `feature/purchase-draft-flexibility` ([plan](../../../plans/2026-12-29-purchase-draft-flexibility.md), records T70). Rules and
examples: [README](README.md). Endpoints: [api.md](api.md). Fields: [data.md](data.md). States and calls: [flow.md](flow.md). The
base screens are PU1 ([draft-po-management ui.md](../draft-po-management/ui.md)); this file lists only what PU2 adds or changes.

## Screen design decisions

| ID | Decision | Choice | Alternatives | Rule or source |
|---|---|---|---|---|
| U1 | Task | Staff Purchase rearranges open drafts before submit: change the supplier, merge drafts of one supplier, split a draft. A few times per day per buyer. PPIC sees which WOs of earlier months are not ordered yet | – | README Purpose; BR25 |
| U2 | Floorplan of the three actions | One object page per action, in action mode: "Ganti Supplier" (`/purchase/po/$slug/supplier`), "Gabung Draft" (`/purchase/po/merge`), "Pisah Draft" (`/purchase/po/$slug/split`). The preview is a section of the page, not a second dialog | A dialog per action (the request wording "dialog"); a side panel | DS-F04: line items or sub-objects → object page, a `Dialog` only for decisions; the split edits a quantity per line and part, the merge and the supplier change show line tables |
| U3 | Entry points | Detail of a `DRAFT`: header menu "Lainnya" → "Ganti Supplier", "Gabung Draft", "Pisah Draft", and "Pisah Priority" (only with the badge "Mixed Priority"). Each row of "Item PO" (compact view) of a `DRAFT`: "Ganti Supplier" in the last column "Aksi", with the draft edit right; it opens the page with that line checked (`?lines=<line slug>`, user 2026-12-30). PO list, tabs "Draft" and "Revision": selection action "Gabungkan (<n>)" | One "Atur Draft" page with tabs | DS-B04 (secondary page actions in "Lainnya"); DS-B02 (selection actions beside the count); PU1 detail header keeps one primary "Ajukan Persetujuan" (DS-B01) |
| U4 | "Gabung Priority" | No own page: "Gabung Draft" from a draft with badge "Priority" or "Non-Priority" opens the merge page with that draft as the main draft; the draft picker lists drafts of the same supplier and currency | A separate "Gabung Priority" page | README BR13 (it is a merge); one page per invariant |
| U5 | "Pisah Priority" | The split page with `kind=priority`: read-only result, the origin keeps the PRIORITY lines, one new draft takes the NON_PRIORITY lines | Quantity inputs as in the line split | README BR13, ASSUMPTION-2 (accepted) |
| U6 | Preview | Each page reads its preview endpoint after every input change (300 ms debounce, the last answer wins). The preview writes nothing | Preview only on a button | README BR9, request §9.3 ("preview"); §10.3 (live quantity) |
| U7 | Primary action | One per page in the footer: "Ganti Supplier", "Gabungkan", "Pisahkan". Disabled while the preview has a refusing blocker or the page input is not complete, with the reason beside it | – | DS-B01, DS-B02; README BR11 (request label "Konfirmasi" → "Pisahkan", DS-W01) |
| U8 | Confirmation | Only the merge asks: "Gabungkan <n> draft ke <draft utama>?" with "Batal" / "Gabungkan". The supplier change and the split do not ask | Confirm every action | DS-M03: the merge removes saved drafts; a supplier change and a split keep every line and can be reversed by another action |
| U9 | Blockers | The PU1 `Alert` strip (shared component in `components/ui/`) above the footer. A refusing cause is a row with cause, owners, action. A warning ("Harga supplier belum tersedia", "Currency membutuhkan penyesuaian") is a second strip with the `warning` tone that does not block | One mixed list | README BR5, BR20; PU1 ui.md D "Blockers"; DS-M01 |
| U10 | Uncertain outcome | Each action page adopts DS-M07: one `idempotency_key` per page open, renewed only after a changed input that follows a refusal; a lost answer makes the page read-only with "Kirim Ulang" | Error toast | DS-M07; FS10, FS12; README BR18 |
| U11 | Approver flag | Approval inbox row: a badge "Supplier diubah". PO detail: a section "Perubahan Supplier" above the lines, one row per supplier change, shown for every status while the PO has such a row | A dialog before approve | README BR21; DS-M01 (status of a page → section) |
| U12 | WO mark on the RM Recommendation | A `warning` outline chip "WO belum dibelikan" in the Open PO column of the RM row, before the month entries. The chip belongs to no month (README BR26). A `Tooltip` lists one line per WO month: "<Bulan Tahun> · WO <n> · PO <n> · Selisih <n>" | A chip in the name cell; a new column; a list filter | README BR26; user correction after Q8 ("di column rekomendasi PO Open ... yang kurang tanda"); the "≠ WO" chip pattern of the same cell (`recommendation-columns.tsx:197-207`); DS-A05 (text, not color only) |
| U13 | Draft picker of the merge page | `Combobox` with server search over `GET /api/app/purchase/po?tab=draft&supplier_slug=<supplier>` (existing list read, 25 per page). Drafts in another currency show as disabled options with "Currency berbeda" | A new candidates endpoint | Reuse (Coding guideline 3); README BR7 |
| U14 | Supplier picker | `Combobox` of `GET /:slug/supplier-options`: the preferred supplier of the moved RM first, then the other linked suppliers by name. Each option shows the name, category, currency, and "Mendukung <n> dari <m> RM" | Free supplier search | README BR3 |
| U15 | UI text | Indonesian, DS-W01–W05. Request terms stay: "Gabung Priority", "Pisah Priority", "Draft gabungan" (README C12). Cause texts are in [api.md](api.md#blockers) | – | `AGENTS.md` → Language |

### Known deviations kept

None. The request says "dialog" for merge and split; the pages of D2 follow DS-F04, so no deviation row is needed.

## Screen flow

Staff Purchase (`purchase:po:<category>:read`, `:write`). Entry point: `/purchase/po`, tab "Draft", or a draft detail.

```mermaid
flowchart LR
  list["/purchase/po (tab Draft or Revision)"] -->|"Gabungkan (n)"| merge["/purchase/po/merge"]
  list -->|"row"| detail["/purchase/po/$slug (DRAFT)"]
  detail -->|"Lainnya, Ganti Supplier"| supplier["/purchase/po/$slug/supplier"]
  detail -->|"Lainnya, Gabung Draft"| merge
  detail -->|"Lainnya, Pisah Draft"| split["/purchase/po/$slug/split"]
  detail -->|"Lainnya, Pisah Priority"| split
  merge -->|"Gabungkan"| confirm{{"Gabungkan dialog"}}
  confirm -->|"Gabungkan"| main["/purchase/po/$slug of the main draft"]
  supplier -->|"Ganti Supplier"| target["/purchase/po/$slug of the origin or target draft"]
  split -->|"Pisahkan"| detail
```

Approver PO (`purchase:po:<category>:read`, `:approve`). Entry point: `/purchase/po/approvals`.

```mermaid
flowchart LR
  inbox["/purchase/po/approvals"] -->|"row with badge Supplier diubah"| detail["/purchase/po/$slug (section Perubahan Supplier)"]
  detail -->|"Setujui or Minta Koreksi (existing)"| inbox
```

PPIC and Manager SC (`forecast:rm:read`). Entry point: `/forecast/rm?group=<group>`.

```mermaid
flowchart LR
  rm["/forecast/rm?group=FP_LOCAL (RM Recommendation)"] -->|"hover chip WO belum dibelikan"| tip[/"Tooltip per WO month"/]
  rm -->|"Open PO month cell (existing)"| openpo{{"Open PO dialog (existing)"}}
```

## Screens

| Route | Purpose | Read permission | Actions (permission) | Status |
|---|---|---|---|---|
| `/purchase/po` (existing) | Selection action "Gabungkan (<n>)" on the tabs "Draft" and "Revision" | `purchase:po:<category>:read` | Gabungkan (`:write`) | implemented |
| `/purchase/po/$slug` (existing) | Menu "Lainnya" with the PU2 actions on a `DRAFT`; section "Perubahan Supplier"; new history texts | `purchase:po:<category>:read` | Ganti Supplier, Gabung Draft, Pisah Draft, Pisah Priority (`:write`) | implemented |
| `/purchase/po/$slug/supplier` (`app/(application)/purchase/po/$slug/supplier.tsx`, new) | Change the supplier of the whole draft or of some lines | `purchase:po:<category>:read`; the page checks `:write` on the PO category | Ganti Supplier (`:write` of the old and the new category) | replaced by a panel (draft-move-panel); the address redirects |
| `/purchase/po/merge` (`app/(application)/purchase/po/merge/index.tsx`, new) | Merge 2–10 drafts of one supplier and currency | `purchase:po:<category>:read`; the page checks `:write` on the category of the drafts | Gabungkan (`:write`) | replaced by a panel (draft-move-panel); the address redirects |
| `/purchase/po/$slug/split` (`app/(application)/purchase/po/$slug/split.tsx`, new) | Split a draft by lines and quantity, or by Priority | `purchase:po:<category>:read`; the page checks `:write` | Pisahkan (`:write`) | implemented; only "Pisah Priority" since draft-move-panel |
| `/purchase/po/approvals` (existing) | Badge "Supplier diubah" on a row | `purchase:po:<category>:approve` (existing) | none new | implemented |
| `/purchase/po/deleted-drafts` (existing, "Draft Logs") | A draft removed by a merge shows the reason "Digabung ke <draft utama>" | existing | none new | implemented (no UI change: the existing reason column shows the text) |
| `/forecast/rm?group=<group>` (existing, RM Recommendation) | Chip "WO belum dibelikan" with its tooltip in the Open PO column of the RM row, before the month entries | `forecast:rm:read` (existing) | none | implemented |
| Recommendation unit panel, tab "Riwayat" (existing) | New event texts | existing | none | implemented |

Route order: `/purchase/po/merge` is a static route beside `/purchase/po/$slug`; TanStack Router prefers the static segment.

## Elements

### PO list `/purchase/po` (delta)

Floorplan: list report (unchanged, PU1). List loading mode: infinite (kept).

```wireframe
Purchase Order @primary | Buat PO @primary
Cari PO atau supplier | Kategori | Filter (2) | Reset @muted
Draft | Waiting Approval | Revision | Ordered | Cancelled
PO (12) | 3 terpilih [x] | Ajukan Persetujuan (3) | Gabungkan (3) | Tampilan
Table @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Gabungkan (<n>) (toolbar, `outline`) | shown on the tabs "Draft" and "Revision" when `n` ≥ 2; disabled above 10 with "Pilih maksimal 10 draft"; disabled when the selected rows have two suppliers, with "Pilih draft dari satu supplier" (from `supplier.slug` of the rows) | → `/purchase/po/merge?drafts=<slug>,<slug>,…` (the first selected row in list order is the main draft, not the click order) | `purchase:po:<category>:write` of the row category | AC10, AC12 |

### PO detail `/purchase/po/$slug` (delta)

Floorplan: object page in display mode (unchanged, PU1).

```wireframe
Kembali | DPO-001 | Draf @muted | Work Order @muted | Mixed Priority @warning | Ajukan Persetujuan @primary | Ubah | Lainnya
Lainnya: Ganti Supplier | Gabung Draft | Pisah Draft | Pisah Priority | --- | Hapus Draf @destructive
Perubahan Supplier: HELICONIA → SINAR · Botol 30 ml Rp1.500 → Rp1.400 · "Harga lebih murah" · Budi · 28 Des 2026 10:15 @warning
Baris PO | Biaya dan Termin | Riwayat
Table @table
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Menu "Lainnya" → Ganti Supplier | shown on a `DRAFT`; disabled on `PENDING_APPROVAL` with "PO sedang dalam proses Approval" | → `/purchase/po/$slug/supplier` | `purchase:po:<category>:write` | AC1, AC8 |
| Menu "Lainnya" → Gabung Draft | shown on a `DRAFT` | → `/purchase/po/merge?drafts=<slug>` (this draft is the main draft) | `:write` | AC10, AC34 |
| Menu "Lainnya" → Pisah Draft | shown on a `DRAFT` with 1 or more lines | → `/purchase/po/$slug/split?kind=lines` | `:write` | AC16 |
| Menu "Lainnya" → Pisah Priority | shown on a `DRAFT` with `priority_summary` = `MIXED` | → `/purchase/po/$slug/split?kind=priority` | `:write` | AC21 |
| Menu "Lainnya" → Hapus Draf (existing label, DESIGN wording) | moved into the menu, separated at the bottom (DS-G04 style) | existing dialog → `DELETE /api/app/purchase/po/:slug` | `:delete` | – |
| Section "Perubahan Supplier" | per row of `supplier_changes[]`: `from_supplier.name` → `to_supplier.name`, each line `item_name` `unit_price_before` (in `currency_before`) → `unit_price_after` (in `currency_after`) (a price of 0 or a missing price on a line that stays shows "Belum ada harga"; a moved-out line on a row with `moved_to` shows `item_name` and `unit_price_before` only, with no arrow, because the row text says where it went), `note`, `actor_name` (or `actor`), `created_at`; a moved-lines row adds "<n> baris dipindah dari <moved_from>" or "<n> baris dipindah ke <moved_to>" | read → `GET /api/app/purchase/po/:slug` | read key | AC31 |
| Blocker strip (existing), cause `SUPPLIER_INACTIVE` | the action text changes from "Hapus draft dan buat PO dengan supplier aktif" to "Ganti Supplier", a link to `/purchase/po/$slug/supplier` (PU1 action `CHANGE_SUPPLIER`, same code) | link | `:write` | AC7 |
| Section "Riwayat" (existing) | new type texts below | read → `GET /api/app/purchase/po/:slug/history` | read key | AC24, AC33 |
| Column "Sumber" (View Source, existing) | the period per line comes from `recommendation_lines[slug].source_units[]` (existing) | read → same endpoint | read key | AC34 |
| Header line "Periode" | every period of the line allocations, each once, oldest first ("Periode: Desember 2026, Januari 2027"); read from the month and year of `items[].allocations` and formatted with `formatSignOffPeriod`, never parsed from a label (`po-detail-header.tsx`); hidden when no line has an allocation | read → same endpoint | read key | AC34 |

History type texts: `SUPPLIER_CHANGED` "Supplier diganti" (with "<from> → <to>" and the note), `DRAFT_MERGED` "Draft digabung"
(with "<item> dari <draft asal>" per moved line), `DRAFT_SPLIT` "Draft dipisah" on the origin (with the new draft labels) and
"Dipisah dari <draft asal>" on a new draft.

### Ganti Supplier `/purchase/po/$slug/supplier`

Floorplan: object page in action mode. One page; sections in order.

```wireframe
Ganti Supplier · DPO-001 @primary | HELICONIA · LOCAL · IDR @muted
Baris yang dipindah: [x] Semua baris (3) | [x] Botol 30 ml 10.000 pcs | [x] Tutup Botol 10.000 pcs | [ ] Label 10.000 pcs
Supplier baru*: SINAR · LOCAL · IDR · Mendukung 2 dari 2 RM (Preferred untuk Botol 30 ml)
Tujuan (hanya bila sebagian baris): ( ) Buat Draft PO baru | ( ) Gabungkan ke DPO-009 | DPO-011: RM sama dari WO bulan berbeda @muted
Dampak: Table @table
Ringkasan: Total sebelum Rp35.000.000 | Total sesudah Rp33.500.000 | Kategori LOCAL → LOCAL | Currency IDR
Alert: Harga supplier belum tersedia: Label. Isi harga sebelum diajukan. @warning
Catatan perubahan*: Harga lebih murah
Batal | Ganti Supplier @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Header | draft label (`po_number` or slug), current supplier name, category, currency | read → `GET /api/app/purchase/po/:slug` | read key | – |
| Section "Baris yang dipindah" | per line: item name, unit, `ordered_qty`, Priority badge; checkbox per line and "Semua baris". All lines checked sends `line_slugs: null` (whole-draft change, BR1) | – | `:write` | AC1, AC4 |
| Supplier baru (required) | options of `suppliers[]`: `name`, `category`, `currency`, `covered_line_count` of `line_count`, "Preferred untuk <item>" when `is_preferred` on a moved line; an inactive supplier never shows | read → `GET /api/app/purchase/po/:slug/supplier-options?line_slugs=…` | `:write` | AC1, AC2, AC7 |
| Tujuan (only when some lines are checked) | the text "Item yang dipilih akan pindah ke draft PO lain. Item lainnya tetap di PO ini."; "Buat Draft PO baru" (default) and one option per `targets[]` of the preview: `label`, `version`; a target with a `blocked_cause` shows disabled with its cause text | – | `:write` | AC5, AC38 |
| Dampak (table) | per moved line of the preview: item, quantity, `unit_price_before` → `unit_price_after`, `line_total_after`, WO references, Priority | read → `POST /api/app/purchase/po/:slug/supplier-change/preview` | `:write` | AC1, AC3 |
| Ringkasan | per touched draft: "Total sebelum" (`total_before`) in the currency of that draft before the change (the origin currency for the origin draft), "Total sesudah" (`total_after`) in `currency_after`, "Kategori" and "Currency". Each of the last two shows one value, or "LOCAL → IMPORT" and "IDR → USD" only when the value before and after differ | same | `:write` | AC9 |
| Blocker strip and warning strip | `blockers[]` (refusing) and `warnings[]` of the preview, PU1 shape; the row text fills the cause text from the ARC `details` keys (see [Blocker rows](#blocker-rows-on-every-action-page)) | same | – | AC2, AC3, AC7, AC8 |
| Catatan perubahan (required) | `note`, 1–500 characters after trim and control-character strip | – | `:write` | AC30 |
| Batal (ghost, shared footer) | – | → the detail of this draft; see [Shared footer](#shared-footer-of-the-action-pages) | – | – |
| Ganti Supplier (primary) | the whole page | `POST /api/app/purchase/po/:slug/supplier-change` (`expected_version`, `supplier_slug`, `line_slugs`, `target`, `note`, `idempotency_key`); success → the detail of the draft that holds the lines, toast "Supplier diganti" or "<n> baris dipindah ke <label>" | `:write` of the old and the new category | AC1, AC4, AC5, AC9 |

Messages. 403 (a category without `:write`) → page `Alert` "Anda tidak memiliki akses ke kategori <kategori>". 409
`STALE_PURCHASE_ORDER_VERSION` → page `Alert` "Draft sudah diubah orang lain. Muat ulang untuk melihat versi terbaru." with
"Muat Ulang". 422 `PO_ACTION_BLOCKED` → the blocker strip from `details.blockers`. 400 on `note` → at the field.

### Shared footer of the action pages

The three action pages share one footer (`draft-action/components/draft-action-footer.tsx`): the blocker strip, the warning
strip, the reason field slot, "Batal", and the one primary action. "Batal" (ghost) opens the detail of the draft at once when
nothing changed. With
changed inputs it asks "Buang perubahan?" with `[Batal] [Buang]`. While an answer is lost (DS-M07) it asks "Tutup tanpa
memastikan status?" with `[Batal] [Tutup]`; a send that still runs keeps the page (FS12). A page reason (for example no
quantity in any part) or a refusing cause disables the primary action, with the reason beside it.

### Blocker rows on every action page

Each action page shows the blocker and warning rows through one reader of the ARC `details` keys
(`draft-action/blocker-rows.ts`; [api.md → Blocker details keys](api.md#blocker-details-keys)). The reader fills the item, the
months (`formatSignOffPeriod`), the WO ids, the counts, and the draft labels into the cause text. When a key is missing, it shows
the base text of the cause.

### Gabung Draft `/purchase/po/merge?drafts=<slug>,…&main=<slug>`

Floorplan: object page in action mode.

```wireframe
Gabung Draft @primary | Supplier A · IDR @muted
Draft yang digabung: Tambah draft (combobox) @muted
Table: (o) Draft utama | Draft | Priority | RM | Total | Periode | WO @table
Perbedaan: ETA 10 Jan 2027 (DPO-001) / 20 Jan 2027 (DPO-002) → 10 Jan 2027 | Diskon Rp50.000 (DPO-002) → tidak dibawa @muted
Hasil: Table (RM | Satuan | Qty | Dari draft | WO | Priority) @table
Ringkasan: 3 draft · 3 RM · Rp3.100.000 · Mixed Priority · Termin 30% Rp780.000, 70% Rp1.820.000
Alert: Draft PO tidak dapat digabung. DPO-005 menggunakan currency USD. Pemilik: Staff Purchase. @destructive
Alasan (opsional)
Batal | Gabungkan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Draft table | per draft of the preview `drafts[]`: `label`, Priority badge (`priority_summary`), `item_count`, `total_amount`, `periods[]`, `work_order_ids[]`; radio "Draft utama" (`main_slug`); "Keluarkan" per row (at least 2 rows stay) | read → `POST /api/app/purchase/po/merge/preview` | `:write` | AC10, AC15 |
| Tambah draft | combobox; drafts of the same supplier from the list read; another currency disabled with "Currency berbeda"; at most 10 rows | read → `GET /api/app/purchase/po?tab=draft&supplier_slug=…&search=…` (existing) | read key | AC11 |
| Perbedaan | `differences[]`: `field` text, value per draft, result value. Header fields: exchange rate, PO date, ETA, Payment Terms, charges and discounts, VAT choice, notes. Line fields of a joined line: unit price, Priority, note | same preview | – | AC15, AC32, AC37 |
| Hasil | `result.lines[]`: item, unit, `ordered_qty` (allocated and manual), `origin_slugs[]`, WO references, Priority; `result.total_amount`, `result.supplier_payable_amount`, `result.payment_terms[]` (amount per term), `result.priority_summary`, `result.periods[]` | same | – | AC10, AC15, AC32, AC34, AC37 |
| Blocker strip | `blockers[]` (merge refusals: currency, supplier, status, `PAID` term, legacy mix, more than 100 lines, BR22 causes) | same | – | AC11, AC12, AC14, AC35, AC36 |
| Alasan (optional) | `reason`, at most 500 characters | – | `:write` | – |
| Batal (ghost, shared footer) | – | → the detail of the main draft; see [Shared footer](#shared-footer-of-the-action-pages) | – | – |
| Gabungkan (primary) | disabled while `blockers[]` is not empty | → Gabungkan dialog | `:write` | AC10 |

### Gabungkan dialog (merge confirmation)

Floorplan: confirm dialog (`ConfirmDialog` with DS-M07).

```wireframe
Gabungkan 3 draft ke DPO-001? @primary
DPO-002 dan DPO-003 dihapus dan tercatat di Draft Logs dengan catatan "Digabung ke DPO-001". Semua baris pindah ke DPO-001.
Alert: Status penyimpanan belum pasti. Pilih Kirim Ulang untuk memastikan. @warning
Batal | Gabungkan @primary
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Title and text | count of drafts, main draft label, labels of the removed drafts | – | – | AC10 |
| Gabungkan (primary) | – | `POST /api/app/purchase/po/merge` (`drafts[]` with `slug` and `expected_version`, `main_slug`, `reason`, `idempotency_key`); success → `/purchase/po/$slug` of the main draft, toast "<n> draft digabung ke <label>" | `:write` | AC10, AC26, AC28 |
| Lost-answer strip and "Kirim Ulang" | – | the same request with the same key | same | AC28 |

### Pisah Draft `/purchase/po/$slug/split?kind=lines|priority`

Floorplan: object page in action mode.

```wireframe
Pisah Draft · DPO-010 @primary | Supplier A · IDR · Mixed Priority @warning
Table: RM | Awal | Draft asal | Bagian 1 | Bagian 2 @table
Botol 30 ml | 10.000 | 6.000 | 3.000 | 1.000
Tambah Bagian @muted
Hasil: DPO-010 3 RM Rp18.000.000 | Draft baru 1: 3 RM Rp12.000.000
Alert: Satu item hanya di satu PO aktif per bulan. Botol 30 ml tidak bisa dibagi ke beberapa draft. Pemilik: Staff Purchase. @destructive
Alasan (opsional)
Batal | Pisahkan @primary
```

| Element | Data shown or sent (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Line table (`kind=lines`) | per line: item, unit, "Awal" (`ordered_qty`), "Draft asal" (quantity that stays, default the whole line), one quantity per part. An edited part changes "Draft asal", an edited "Draft asal" changes "Bagian 1", and a value above the free quantity becomes the maximum (BR11). Quantity precision: the item unit (whole for FG, 2 decimals for RM) | – | `:write` | AC16, AC17, AC23 |
| Tambah Bagian, Keluarkan bagian | adds or removes a part column; at most 10 parts. The quantity of a removed part goes back to "Draft asal" | – | `:write` | – |
| Result (`kind=priority`) | read-only: the origin keeps the PRIORITY lines, "Draft baru 1" holds the NON_PRIORITY lines | – | `:write` | AC21 |
| Hasil | per resulting draft of the preview `drafts[]`: label (origin or "Draft baru <n>"), item count, `total_amount`, `priority_summary`, `source` badge | read → `POST /api/app/purchase/po/:slug/split/preview` | `:write` | AC16, AC21, AC29 |
| Blocker strip | `blockers[]` of the preview (Unallocated Quantity, Quantity Mismatch, S4-1 BR11, status) | same | – | AC17, AC27, AC29 |
| Alasan (optional) | `reason`, at most 500 characters | – | `:write` | – |
| Batal (ghost, shared footer) | – | → the detail of this draft; see [Shared footer](#shared-footer-of-the-action-pages) | – | – |
| Pisahkan (primary) | disabled while no part holds a quantity, a quantity is wrong, or `blockers[]` is not empty | `POST /api/app/purchase/po/:slug/split` (`expected_version`, `kind`, `parts`, `reason`, `idempotency_key`); success → `/purchase/po/$slug` of the origin, toast "Draft dipisah menjadi <n> draft" | `:write` | AC16, AC19, AC21, AC23 |

### Approval inbox `/purchase/po/approvals` (delta)

Floorplan: worklist (existing).

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Badge "Supplier diubah" (`warning` outline, below the PO identifier) | `supplier_changed` of the row | read → `GET /api/app/purchase/po/approvals` (existing) | `purchase:po:<category>:approve` | AC31 |

### RM Recommendation `/forecast/rm?group=<group>` (delta)

Floorplan: list report (existing). The chip sits in the Open PO column of the RM row, before the month entries, and belongs to no month (U12, README BR26; `recommendation-columns.tsx`).

```wireframe
Botol 30 ml | ... | Open PO: [WO belum dibelikan] Des 26 0 | Jan 27 500 | Feb 27 0 @warning
Tooltip: Desember 2026 · WO 10.000 · PO 0 · Selisih 10.000 @muted
```

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Chip "WO belum dibelikan" | shown when `work_order_unbought[]` of the row is not empty; `aria-label` holds the tooltip text | read → `GET /api/app/forecast/rm?group=…` (existing list read) | `forecast:rm:read` | AC39, AC40, AC41, AC43, AC44, AC46 |
| Tooltip | one line per entry, oldest month first: "<Bulan Tahun> · WO <work_order_quantity> · PO <po_quantity> · Selisih <work_order_quantity − po_quantity>" (Indonesian number format) | same | same | AC39, AC42 |

The chip is not in the CSV or print report of the list, like the "≠ WO" chip (forecast README "Work Order PO gap").

### Recommendation unit panel, tab "Riwayat" (delta)

| Element | Data shown (names) | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| Event rows (existing list) | new texts: `DRAFT_PO_SUPPLIER_CHANGED` "Supplier Draft PO <po> diganti ke <supplier>" with the note; `DRAFT_PO_MERGED` "Draft PO <po> digabung ke <draft utama>"; `DRAFT_PO_SPLIT` "Draft PO <po> dipisah" with the note; `DRAFT_PO_CREATED` (existing text) for each new draft | read → `GET /api/app/forecast/recommendation/unit/history` (existing) | existing | AC25 |

## Permission matrix

Roles come from README → Actors and permissions and the PU1 matrix. A system position passes every check.

| Action (permission) | Staff Purchase (`<category>:read`, `:write`, `:order`, `:delete`) | Approver PO (`<category>:read`, `:approve`) | PPIC (`forecast:rm:read`, `:submit`) | Manager SC (`forecast:rm:read`, `:approve`) | Purchase legacy (candidate keys, `:read`, `:write`) |
|---|---|---|---|---|---|
| open the three action pages and their previews (`purchase:po:<category>:write`) | allow | deny | deny | deny | allow |
| change the supplier within one category (`:write` of that category) | allow | deny | deny | deny | allow |
| change the supplier to another category (`:write` of the old and the new category) | allow when both keys are held | deny | deny | deny | allow when both keys are held |
| merge drafts (`:write` of the category) | allow | deny | deny | deny | allow |
| split a draft, Pisah Priority (`:write`) | allow | deny | deny | deny | allow |
| see the section "Perubahan Supplier" and the history texts (`:read`) | allow | allow | deny | deny | allow |
| see the badge "Supplier diubah" in the approval inbox (`:approve`) | deny | allow | deny | deny | deny |
| see the chip "WO belum dibelikan" (`forecast:rm:read`) | deny | deny | allow | allow | deny |
| see the new unit history texts (existing panel keys) | deny | deny | allow | allow | deny |

The actions are allowed under act-as (README Actors), as the draft replace.

## List loading mode (user decision, FD04)

No new list screen. The merge draft picker is a combobox over the existing PO list read (25 per page, server search), not a
list screen.

| Screen | Mode | Page size | `maxPages` (modes 2, 3) | `staleTime` | Decided |
|---|---|---|---|---|---|
| PO list `/purchase/po` | infinite (kept) | 25 | existing | existing | PU1 (unchanged) |

## List state in the URL (FD04)

| URL param | Screen | Default |
|---|---|---|
| `drafts` (comma list of slugs, 1–10), `main` | `/purchase/po/merge` | `main` = the first slug |
| `kind` (`lines`, `priority`) | `/purchase/po/$slug/split` | `lines` |
| `lines` (comma list of line slugs) | `/purchase/po/$slug/supplier` | all lines |

A slug in `drafts` that the read does not return is dropped with the page `Alert` "<n> draft tidak ditemukan atau bukan draft".

## Forms

| Form | Fields (from `@erp/shared`) | Server errors mapped | Status |
|---|---|---|---|
| Ganti Supplier | `expected_version`, `supplier_slug`, `line_slugs` (null = whole draft), `target` (`{ kind: "NEW" }` or `{ kind: "EXISTING", slug, expected_version }`), `note`, `idempotency_key` | 400 → field (`note`, `supplier_slug`); 403 → page `Alert`; 409 stale → page `Alert` with "Muat Ulang"; 409 `IDEMPOTENCY_CONFLICT` → page `Alert`; 422 `PO_ACTION_BLOCKED` → blocker strip | implemented |
| Gabung Draft | `drafts[]` (`slug`, `expected_version`), `main_slug`, `reason`, `idempotency_key` | 400 → page `Alert`; 404 for a draft → page `Alert` with its label; 409 stale, 409 `RECOMMENDATION_ALLOCATION_LOCKED` → page `Alert`; 422 `PO_ACTION_BLOCKED` → blocker strip | implemented |
| Pisah Draft | `expected_version`, `kind`, `parts[]` (`lines[]` of `line_slug`, `quantity`), `keep[]` (`line_slug`, `quantity`), `reason`, `idempotency_key` | 400 → the quantity cell (`parts.<n>.lines.<m>.quantity`); 422 `PO_ACTION_BLOCKED` (Unallocated Quantity, Quantity Mismatch, S4-1 BR11) → blocker strip; 409 → page `Alert` | implemented |

Each form keeps every input after a refusal (PU1 BR8 style). A lost answer follows DS-M07 (U10).

## States

| Screen | Loading | Empty | Error | No permission |
|---|---|---|---|---|
| Ganti Supplier | `Skeleton` per section; the preview region shows its own `Skeleton` while it reloads (DS-M04) | no linked supplier: "Belum ada supplier lain yang terhubung dengan RM ini. Tambahkan di master item." | load error: `RouteError`; preview error: section `Alert` with "Coba Lagi" | the page shows "Anda tidak memiliki akses untuk mengubah draft ini" with "Kembali" |
| Gabung Draft | as above | fewer than 2 drafts: "Pilih minimal 2 draft untuk digabung" and the picker | as above | as above |
| Pisah Draft | as above | a draft with 0 lines: the menu item is hidden; a direct URL shows "Draft ini belum memiliki baris" | as above | as above |
| Not a `DRAFT` (any action page) | – | – | page `Alert` "Hanya draft yang dapat diubah" with "Kembali ke detail" | – |
| Gabungkan dialog | button "Menggabungkan..." | – | DS-M07 strip and "Kirim Ulang" | hidden action |
| RM Recommendation chip | part of the row (existing skeleton) | no chip | existing list error | existing route guard |
