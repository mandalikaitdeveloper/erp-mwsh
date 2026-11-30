# Item UI revisions after the S1–S2B live QA

Status: implemented ([plan](../../../plans/2026-11-30-item-ui-revisions.md)); QA next (branch `feature/item-ui-revisions`, from `origin/staging` a3a895b09)
Owner modules: frontend `apps/web/src/features/item/`, shared toolbar `apps/web/src/components/ui/table/list-report-toolbar.tsx` and its callers; backend `apps/api/src/modules/application/item/` (import, report, issuance template); contract `packages/shared/src/item/`
Design: [ui.md](ui.md) (SA), [api.md](api.md) (ARC), 2026-11-30. No `data.md` or `flow.md`: no schema, state, or job change.
Parent: [item module README](../README.md) (BR11, BR19, BR21, BR27). Issuance: [issuance README](../issuance/README.md) (BR3, BR8–BR11). Purchase CSV: [purchase-csv README](../purchase-csv/README.md). Slice list: [slices-todo.md](../slices-todo.md)

## Purpose

Slices S1, S1b, S2, and S2B are on `staging`. A live QA on 2026-11-30 (Haiku agent, then the user) found layout and consistency problems on the item screens. This change fixes them before the next slice. It changes no data model.

## Problem and impact

- **Problem.** On the FG and RM item lists, the filter row has up to 9 controls and overflows the card. When rows are selected, the table toolbar wraps onto two lines. Export and print sit in an "Ekspor" popover, apart from "Lainnya", and they use a column picker. Forecast FG and Rekomendasi use direct "CSV" and "Print PDF" buttons and the visible table columns instead. The FG Builder and the RM side panel show two columns, so fields do not line up. "Catat" issuance is a full page with a wide, mostly empty layout. The issuance import template has only a header row, so the user types every SKU.
- **Who has it.** Master data editors of the FG and RM item screens. Editors of item issuance. Every user of a list screen with the shared report toolbar.
- **Outcome.** One filter button with a dialog. One report pattern (CSV and Print PDF of the visible columns) on every list that uses the shared toolbar. One-column side panels. "Catat" in a side panel. An issuance template that lists the SKUs.
- **Success signal.** On staging, at a 1024 px wide browser, the FG list shows the search box and one "Filter" button in one row. With rows selected, the toolbar stays on one line. "Print PDF" prints the columns that the table shows. The FG Builder shows one field per row. "Catat" opens beside the issuance list. The downloaded template lists every eligible SKU.
- **Non-goals.** See Scope → Out of scope.
- **Affected modules and data.** Changed: `item` (lists, side panels, issuance list, Catat, issuance import, report, item import columns), the shared `ListReportToolbar` and its callers (`forecast/sales-analytics`, `inventory/fg`, `inventory/rm`). No schema change.

## Codebase findings

Discovery on `origin/staging` a3a895b09, 2026-11-30.

- Exists: the item filter row writes each change to the URL at once (`apps/web/src/features/item/components/item-filter-row.tsx:41`). FG shows search, Kategori, Status, Satuan, Others, Supplier, Rencanakan Pembelian, Ukuran, Gender, and "Atur Ulang" (`:49-143`). RM shows the first six and "Atur Ulang". URL keys: `item-list-state.ts:11-12`.
- Exists: the filter dialogs of Forecast FG and PO edit a draft and apply it on "Terapkan", with "Reset Semua" and "Batal" (`apps/web/src/features/forecast/components/forecast-filter-dialog.tsx:32,134-139`; `apps/web/src/features/purchase/po/components/po-filter-dialog.tsx:46,146-162`).
- Exists: Forecast FG and Rekomendasi build the report columns from the visible table columns. `DataTable` reports them through `onVisibleColumnIdsChange` (`apps/web/src/components/ui/table/data.tsx:326-330`); hidden columns are saved per `tableId` (`data.tsx:146-150`). FG: `apps/web/src/features/forecast/components/index.tsx:91,144-151`. RM: `apps/web/src/features/forecast/rm/components/index.tsx:187`.
- Exists: Forecast FG shows "CSV" (a menu with two modes) and "Print PDF" for all rows (`forecast/components/index.tsx:172-175`; `forecast/components/csv-export-button.tsx:15-37`). Selected rows get "CSV Terpilih" and "Cetak / PDF Terpilih" in a selection bar (`apps/web/src/components/ui/table/report-actions.tsx:15-21`).
- Exists: `ListReportToolbar` holds the "Ekspor" popover with the groups "Baris Terpilih" and "Semua Hasil Filter", and the "Lainnya" popover (`list-report-toolbar.tsx:80-120`). Callers: item list (`item-list-screen.tsx:212-265`), item issuance list (`issuance-list-screen.tsx:101-150`), sales analytics (`forecast/sales-analytics/components/toolbar.tsx:21`), old FG (`inventory/fg/components/fg-toolbar.tsx:52-80`), old RM (`inventory/rm/components/rm-toolbar.tsx:35-60`). Nine test files assert its labels (for example `apps/web/src/test/item/ui/item-list.fg.test.tsx:94`, `test/reports/master-reports.test.tsx:165-172`).
- Exists: the item report columns come from a picker in component state that starts with every key (`item-list-screen.tsx:118-126`, `item-report-column-picker.tsx:12-23`). The item list does not pass `onVisibleColumnIdsChange`. Table ids map to report keys by name, except `others` → `is_others` and `supplier` → six supplier keys (`features/item/components/table/columns.tsx:48-141`; `packages/shared/src/item/item.schema.ts:14-21`). `updated_at` and `actions` have no report key. `description` has no table column.
- Exists: the item import requires the headers `SKU`, `NAME`, `CATEGORY`, `UNIT`, and for FG also `SIZE` and `GENDER` (`apps/api/src/modules/application/item/import/import.service.ts:37-40`). An unknown header refuses the file (`:60-65`). A missing optional column keeps the stored value.
- Exists: the issuance list CSV is the multi import format (`SKU` plus channel codes), so it imports again (`apps/api/src/modules/application/item/issuance/issuance-report.shared.ts:28-29`). Its screen has an inline "Pilih Kolom" group (`issuance-list-screen.tsx:125-134`).
- Exists: side panels with two columns: `fg-builder-step-identitas.tsx:26`, `fg-builder-step-detail.tsx:19`, `fg-builder-step-review.tsx:97`, `item-supplier-card.tsx:123,168,201` (all `sm:grid-cols-2`). DS-O01 asks one column in a side panel.
- Exists: the size combobox offers "Buat baru: <text>" for any text (`apps/web/src/components/ui/form/createable.combobox.tsx:49,140-146`). The schema accepts only a whole number above 0 (`features/item/fg/builder/builder.schema.ts:6,10`).
- Exists: the panel guard uses `useBlocker` with `shouldBlockFn` for every navigation, so browser Back is blocked too (`features/item/use-item-panel-guard.ts:22-26`; `@tanstack/history` popstate handler). The leave dialog says "Perubahan belum disimpan" / "Tinggalkan halaman tanpa menyimpan?" / "Tinggalkan" (`item-panel-guard-dialogs.tsx:49-58`). DS-O05 asks "Buang perubahan?" with "Buang" and "Batal".
- Exists: `Form` does not set `noValidate`, and `InputForm` passes `required` to `<input>` (`apps/web/src/components/ui/form/main.tsx:6-21`; `form/input.tsx:33,51-53`). The browser then shows its own English message. `docs/DESIGN.md` → Known Deviations lists it.
- Exists: "Catat" is a page per type (`apps/web/src/app/(application)/item/issuance/{fg,rm}/catat.tsx`; `features/item/issuance/catat/catat-page.tsx`). Fields: Item (picker, or read-only when opened from a row), Periode (capped at the latest closed period), and one quantity per channel with a total (`catat-page.tsx:52-56,175-207`; `catat-channel-table.tsx`). It saves only changed channels, has the unsaved-change guard, and the DS-M07 lost-answer state (`catat-page.tsx:111-146,213-216`). It opens from the list header, the empty state, and the row action of the list and the rekap (`issuance-list-screen.tsx:164-168`; `issuance-empty-state.tsx:17`; `issuance-navigation.ts:6-12`).
- Exists: the issuance template is built in the browser and has only the header row (`features/item/issuance/import/import-view.ts:17-22`). The eligible-item endpoint `GET /item/issuance/{fg,rm}/items` needs the `write` key, takes at most 50 rows, and has no paging (`apps/api/src/modules/application/item/issuance/issuance.route.ts:51,64`; `packages/shared/src/item/issuance/issuance.schema.ts:84-92`). The import routes need the `import` key (`item/issuance/import/import.route.ts:24-29`).
- Exists: an empty quantity cell is skipped in both import modes, with no row error; fully blank rows are dropped (`item/issuance/import/import.service.ts:124-125,137,144-146`).
- Exists: an SKU cannot start with `'`, `=`, `+`, `-`, `@`, tab, or CR (`packages/shared/src/item/item.schema.ts:25-30`).
- Practice: export the visible columns in the same order, with the same filter and sort; an ERP CSV keeps raw values so it imports again (`.agents/skills/frontend-design/references/list-and-table.md` → Export, adapted from SAP Fiori for Web v1.154).
- Practice: show by default only the filters that are required, used often, or reduce the list strongly (`list-and-table.md` → Filter row, line 10).
- Practice [Guessing]: the SAP Fiori "Adapt Filters" dialog applies changes on a button. Not verified: the SAP page refused an automated fetch (HTTP 403, 2026-11-30). The rule rests on the user answer and the Forecast and PO dialogs.

## Challenge (weak points of the request)

1. A filter dialog with "Terapkan" breaks DS-G01 ("A filter change MUST apply at once") and `list-and-table.md` line 13. Evidence: the rule text. The user chose the Forecast and PO pattern; the design records it as an ERP decision (BR1).
2. CSV of the visible columns breaks parent BR11 when a required import column is hidden. Evidence: `import.service.ts:37-40`. The user chose required columns plus visible columns (BR5).
3. A side panel for "Catat" breaks DS-F04, which asks an object page for a form with line items (one quantity per channel). The user chose the side panel (BR12).
4. Changing the shared toolbar changes five screens and nine test files. The user chose one pattern for every caller (BR3).
5. A full SKU list cannot come from the current eligible-item endpoint: it caps at 50 rows, has no paging, and needs `write`, not `import`. A template with every SKU needs a server endpoint (BR13).
6. Revision 4 ("buat lengkap": recipe and materials in the FG Builder) needs item recipe (BOM) data, which does not exist. It is slice S3a, not this change.

## Actors and permissions

| Actor | Keys | Scope |
|---|---|---|
| Master data editor | `item:fg:read`, `item:fg:write`, `item:rm:read`, `item:rm:write` (unchanged) | Global master data; no organization scope (S09) |
| Issuance editor | `item:fg-issuance:*`, `item:rm-issuance:*` (unchanged); the template uses the `import` key of its type | Global |
| Other list users | The keys of sales analytics and old FG/RM (unchanged) | Unchanged |

No new permission key.

## Scope

In scope:

1. Filter button and dialog on the FG and RM item lists (BR1, BR2).
2. Shared report toolbar for every caller: direct CSV and Print PDF, "Lainnya" for the other actions, selected-row actions in one place (BR3, BR4).
3. Item and issuance report columns from the visible table columns; no column picker (BR5, BR6).
4. DESCRIPTION out of the item import template, export CSV, and print (BR7).
5. One-column side panels (BR8), size "Buat baru" only for a whole number (BR9), no browser validation message on item forms (BR10), DS-O05 wording in the leave dialog (BR11).
6. "Catat" issuance as a side panel (BR12).
7. Issuance import template with the eligible SKUs (BR13).

Out of scope:

- FG Builder steps for materials, recipe, and forecast (revision 4): slice S3a, item recipe (BOM).
- `noValidate` for the forms of other modules (user, 2026-11-30); the Known Deviation stays.
- One preview row per channel cell in the issuance import (Haiku T6): existing design of issuance BR9.
- The message "PRICE: Kolom pembelian butuh SUPPLIER" (Haiku T8): it names CSV headers that the user edits, not API fields. No change.
- "Sampah bahan baku kosong" (Haiku T9): sentence case is right for an empty state (DS-W02). Only the `ui.md` text changes.
- Browser Back on the FG Builder (Haiku T2): the guard blocks it (Codebase findings). QA checks it again; no change unless QA fails it.
- Report logic of sales analytics and old FG/RM: only the toolbar layout changes.

## Business rules

| ID | Rule | Source | Enforced by | Status |
|---|---|---|---|---|
| BR1 | The FG and RM item lists show the search box and one "Filter" button. The button shows the count of active filters. It opens a dialog with every other filter of the list (parent BR27). The dialog applies its draft on "Terapkan", clears every filter on "Reset Semua", and drops the draft on "Batal". The filters stay in the URL. | user, 2026-11-30 (revision 1, Q filter); Forecast and PO dialogs | UI | implemented |
| BR2 | No list screen of this change scrolls the page sideways at a width of 1024 px or more (DS-L05). The table scrolls inside its own container. | user revisions 1, 5, 7 (screenshots); DS-L05 | UI | implemented |
| BR3 | Every screen with the shared report toolbar shows, on the right of the table toolbar: reload, column settings, "CSV", "Print PDF", and "Lainnya", in that order. "CSV" and "Print PDF" report all rows of the current filter. "Lainnya" holds Import and the other data actions of the screen. No "Ekspor" popover remains. | user, 2026-11-30 (revisions 2, 6; Q scope: every caller) | UI | implemented |
| BR4 | With selected rows, the toolbar shows the count, "Batalkan Pilihan", and one menu "Aksi" with the bulk actions of the screen; a screen without bulk actions shows no "Aksi". Without selected rows, "CSV" and "Print PDF" report all filtered rows; with selected rows, the same buttons read "CSV (<n>)" and "Print PDF (<n>)" and report only the selected rows. The toolbar stays on one line at a width of 1024 px or more. | user revision 5; user, 2026-11-30 (export in one place, after the live QA) | UI | implemented |
| BR5 | The item "Print PDF" shows the visible table columns, in table order. The item "CSV" holds the required import columns (`SKU`, `NAME`, `CATEGORY`, `UNIT`; FG also `SIZE`, `GENDER`), then the visible optional import columns in table order. The visible "Supplier" column adds the six supplier columns. A column without a report key is never in a report. No column picker remains. | user, 2026-11-30 (Q columns: required + visible); parent BR11 | UI + report | implemented |
| BR6 | The item issuance "Print PDF" shows the visible table columns. The issuance CSV keeps the multi import format (`SKU` plus the channel codes), so it imports again. No column picker remains. | user (columns follow the table); issuance BR11 | UI + report | implemented |
| BR7 | The item import template, export CSV, and print have no DESCRIPTION column. An import file with a DESCRIPTION header is accepted; the import ignores that column and keeps the stored description. The side panel form and the item detail keep the description. | user, 2026-11-30 (Q description, Q old files) | contract + import + report | implemented |
| BR8 | Every side panel of the item module shows one field per row: the FG Builder steps, the RM form, the supplier cards, the mass edit, and "Catat". | user revision 3; DS-O01 | UI | implemented |
| BR9 | The FG size combobox offers "Buat baru" only for a whole number above 0. | Haiku T1; parent BR21; `builder.schema.ts:10` | UI | implemented |
| BR10 | The item forms show only the app's own field messages, in Indonesian. The browser shows no validation message of its own. | Haiku T3; user, 2026-11-30 (item forms only); DS-N02 | UI | implemented |
| BR11 | When the user leaves an item side panel with unsaved changes through navigation, the dialog asks "Buang perubahan?" with "Buang" and "Batal". | Haiku T4; DS-O05 | UI | implemented |
| BR12 | "Catat" issuance opens as a side panel over the issuance list or rekap, from the header action, the empty state, or a row action. It keeps the fields and rules of the current page: item, period capped at the latest closed period, one quantity per channel with a total, save of changed channels only, locked and inactive channels read-only, the unsaved-change guard, and the DS-M07 lost-answer state. The `/catat` pages go away. | user, 2026-11-30 (revision 7, Q side panel); issuance BR4–BR7 | UI | implemented |
| BR13 | "Unduh Template" of the issuance import gives a CSV with one row per eligible item of the type (issuance BR3), sorted by SKU, with empty quantity cells. "Template Satu Channel" has the columns `SKU,QTY`. "Template Semua Channel" has `SKU` and every active channel code. The download needs the `import` key of the type. | user, 2026-11-30 (revision 8, Q SKU only); issuance BR3, BR8 | API + UI | implemented |

## Acceptance criteria

| ID | BR | Example (Given / When / Then) | Screen | Test |
|---|---|---|---|---|
| AC1 | BR1 | Given the FG list without filters, then the filter area shows the search box and "Filter" without a count, and no other filter control | FG list | UI test |
| AC2 | BR1 | Given the FG list, when the user opens "Filter", sets Kategori "Parfum" and Gender "Women", and presses "Terapkan", then the URL holds both values, the list reloads once, and the button shows "Filter 2" | FG list | UI test |
| AC3 | BR1 | Given "Filter 2", when the user opens the dialog, changes Gender, and presses "Batal", then the URL and the list do not change | FG list | UI test |
| AC4 | BR1 | Given "Filter 2" and a search text, when the user presses "Reset Semua" and "Terapkan", then the filters clear, the search text stays, and the button shows "Filter" | FG list | UI test |
| AC5 | BR1 | Given the RM list, when the user opens "Filter", then the dialog shows Kategori, Status, Satuan, Others, and Supplier, and no Ukuran, Gender, or Rencanakan Pembelian | RM list | UI test |
| AC6 | BR2 | Given a 1024 px wide browser, when the FG list, the RM list, the issuance list, and the issuance import page load, then the page has no horizontal scroll bar | all | QA black box |
| AC7 | BR3 | Given the FG list without selected rows, then the table toolbar shows reload, "Kolom", "CSV", "Print PDF", and "Lainnya" in that order, and no "Ekspor" | FG list | UI test |
| AC8 | BR3 | Given the FG list, when the user opens "Lainnya", then it holds "Import" and no CSV or print action | FG list | UI test |
| AC9 | BR3 | Given the sales analytics screen and the old FG and RM lists, then each shows "CSV" and "Print PDF" as buttons and no "Ekspor" popover | other screens | UI test |
| AC10 | BR4 | Given three selected FG rows, when the user opens "Aksi", then it holds "Ubah Status", "Ubah Others", and "Rencanakan Pembelian" and no report action; the buttons read "CSV (3)" and "Print PDF (3)", and "CSV (3)" exports only the 3 rows; after "Batalkan Pilihan", "CSV" exports all filtered rows | FG list | UI test |
| AC11 | BR4 | Given three selected FG rows and a 1024 px wide browser, then the toolbar shows on one line | FG list | QA black box |
| AC12 | BR4 | Given a user with `item:fg:read` only and three selected rows, then no "Aksi" menu shows, and "CSV (3)" and "Print PDF (3)" report the 3 rows | FG list | UI test |
| AC13 | BR5 | Given the FG table with "Kategori" and "Supplier" hidden, when the user presses "Print PDF", then the print has no Kategori and no supplier columns | FG list | logic test + QA |
| AC14 | BR5 | Given the FG table with "Kategori" hidden, when the user presses "CSV", then the file has the `CATEGORY` column and no supplier columns, and the file imports again without a row error | FG list | logic test + QA |
| AC15 | BR5 | Given the RM table with "Supplier" visible, when the user presses "CSV", then the file has the six supplier columns after the visible columns before them | RM list | logic test |
| AC16 | BR5 | Given any item table, then no report holds "Diperbarui" or the action column | FG, RM list | logic test |
| AC17 | BR6 | Given the issuance list with the "Nama" column hidden, when the user presses "Print PDF", then the print has no Nama column; when the user presses "CSV", then the file has `SKU` and the channel codes and imports again | issuance list | logic test + QA |
| AC18 | BR7 | Given the RM template, then its header has no DESCRIPTION | RM import | contract test |
| AC19 | BR7 | Given an RM item with description "Botol kaca", when an editor imports an old file with `DESCRIPTION` = "Lain" for that SKU, then the import succeeds and the description stays "Botol kaca" | RM import | import test |
| AC20 | BR7 | Given an RM export, then the file and the print have no description column | RM list | report test |
| AC21 | BR7 | Given an RM item, when the editor edits the description in the side panel, then the new description is saved | RM side panel | existing test |
| AC22 | BR8 | Given the FG Builder at the Detail step, then Ukuran, Gender, Others, Status, and Deskripsi each fill one row | FG Builder | UI test + QA |
| AC23 | BR8 | Given the RM side panel with one supplier card, then Harga, Mata Uang, MOQ, and Lead Time each fill one row | RM side panel | UI test |
| AC24 | BR9 | Given the size combobox, when the user types "45" with no size 45 in the list, then the list offers "Buat baru: 45" | FG Builder | UI test |
| AC25 | BR9 | Given the size combobox, when the user types "XL", then the list offers no "Buat baru" and shows that no size matches | FG Builder | UI test |
| AC26 | BR10 | Given the RM side panel with SKU and Nama empty, when the user presses "Tambah", then each field shows its Indonesian message and the browser shows no message of its own | RM side panel | UI test |
| AC27 | BR11 | Given the FG Builder with a changed SKU, when the user clicks a sidebar link, then the dialog asks "Buang perubahan?" with "Buang" and "Batal" | FG Builder | UI test |
| AC28 | BR11 | Given the same dialog, when the user presses "Batal", then the panel stays open with the changed SKU | FG Builder | UI test |
| AC29 | BR12 | Given the FG issuance list, when the user presses "Catat", then a side panel opens over the list with Item, Periode, and one quantity per channel, and the URL keeps the list state | issuance list | UI test |
| AC30 | BR12 | Given a row of item `FG-QA-001`, when the user presses its "Catat", then the panel shows that item as read-only text | issuance list | UI test |
| AC31 | BR12 | Given the panel with a changed quantity, when the user presses Esc, then the panel asks "Buang perubahan?" | issuance list | UI test |
| AC32 | BR12 | Given October 2026 locked for channel ONLINE, then the ONLINE quantity is read-only with "Terkunci" | issuance list | existing test, moved |
| AC33 | BR12 | Given the old URL `/item/issuance/fg/catat`, then the route no longer exists | routes | route test |
| AC34 | BR13 | Given FG items `A-1` (ACTIVE), `B-2` (DISCONTINUE), and `C-3` (in Trash), when an importer downloads "Template Satu Channel", then the file has the rows `A-1` and `B-2`, sorted, with empty `QTY` | issuance import | route test |
| AC35 | BR13 | Given RM items `R-1` (Others on) and `R-2` (Others off), when an importer downloads the RM template, then the file has the row `R-1` only | issuance import | route test |
| AC36 | BR13 | Given active channels ONLINE and OFFLINE, when the importer downloads "Template Semua Channel", then the header is `SKU,OFFLINE,ONLINE` in the order of the channel list | issuance import | route test |
| AC37 | BR13 | Given a user without `item:fg-issuance:import`, when the user requests the FG template, then the API answers 403 | API | route test |
| AC38 | BR13 | Given a template downloaded unchanged, when the importer uploads it, then the preview shows no error and no write | issuance import | QA black box |

## Abuse cases

| ID | Abuse | Expected | Source |
|---|---|---|---|
| AB1 | A user without the `import` key calls the template endpoint directly | 403; no SKU list | S01 |
| AB2 | A request without a token calls the template endpoint | 401 | S01 |
| AB3 | A template of a very large item list | The endpoint counts the eligible items first (`assertReportSize`). Up to `REPORT_MAX_ROWS` it sends the file; above it answers 400 with the filter hint and sends no file (S18) | S18 |
| AB4 | An SKU cell that a spreadsheet reads as a formula | Not possible: an SKU cannot start with a formula character (`item.schema.ts:25-30`). The template still escapes cells as the issuance CSV does | OWASP CSV injection |
| AB5 | A user without supplier read access shows the "Supplier" column and exports | The supplier cells stay hidden as today (purchase BR8) | purchase BR8 |
| AB6 | A DESCRIPTION cell with a formula or 10,000 characters in an old import file | Ignored: the import does not read the column (BR7) | BR7 |

## SOP decisions

| Decision | Choice | Rule |
|---|---|---|
| Filter dialog applies on "Terapkan" | ERP decision, recorded in `docs/DESIGN.md` DS-G01 in this change | DS-G01, user 2026-11-30 |
| Catat issuance in a side panel with one quantity per channel | ERP decision, recorded in `docs/DESIGN.md` DS-F04 in this change | DS-F04, user 2026-11-30 |
| Direct "CSV" and "Print PDF" buttons; selected-row reports in the selection menu | Replaces the "one export menu" rule of `frontend-design` → `list-and-table.md`; recorded in DS-B02 | DS-B02, user 2026-11-30 |
| Report columns follow the visible table columns; item CSV keeps the required import columns | `list-and-table.md` → Export; parent BR11 kept | BR5, H06 |
| Template endpoint returns a CSV file | `csvResponse`, read-only, `requirePerm` import key, report limiter | S01, S18, A04 |
| Contract: `description` report key and `DESCRIPTION` column removed; old header ignored | Breaking only for the item web screens, which change in the same branch | H06 |
| No new permission key | Existing keys per action | S01 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; live QA 2026-11-30 |
| C2 | Actors, permissions, scope | Clear | Actors table; no new key; template uses the `import` key (BR13); global master data (S09) |
| C3 | Scope and non-goals | Clear | Scope; user answers 2026-11-30 |
| C4 | Rules and examples | Clear | BR1–BR13, AC1–AC38 |
| C5 | Data, lifecycle, delete strategy | N/A | No schema change; no new stored data |
| C6 | States and transitions | N/A | No status change |
| C7 | UX flow and list mode | Clear | Screens exist; list modes unchanged; Catat side panel BR12; layout in `ui.md` by `feature-design` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB6; Catat keeps DS-M07 (BR12) |
| C9 | Integrations and background work | Clear | No new job; the import worker is unchanged except the ignored DESCRIPTION column |
| C10 | Non-functional, privacy, compliance | Clear | Export cap S18 for the template (AB3); no personal data |
| C11 | Impact on modules and the contract | Clear | `ITEM_CSV_COLUMNS` and the report keys lose DESCRIPTION (BR7); new template query and route (BR13); shared toolbar and five callers (BR3) |
| C12 | Terminology | Clear | Labels from existing screens: "Filter", "Terapkan", "Reset Semua", "CSV", "Print PDF", "CSV Terpilih", "Print PDF Terpilih", "Lainnya", "Catat", "Unduh Template" |
| C13 | Completion signal | Clear | AC1–AC38 |

## Clarifications

### Session 2026-11-30

- Live QA (Haiku, then the user): findings T1–T9 and user revisions 1–8. T7 ("QA-ALK-01 lost") was a truncate of the QA clone by the orchestrator, not a defect.
- Correction: the orchestrator first said an empty quantity cell is an import error. The code skips it (`import.service.ts:137,144-146`). No import rule changes.
- Q: "Catat" as a canvas? → A: A side panel over the issuance list (user). Applied: BR12.
- Q: Export and print form? → A: Like Forecast: "CSV" and "Print PDF" buttons; the columns follow the visible table columns, no picker (user). Applied: BR3, BR5, BR6.
- Q: Scope of the toolbar change? → A: Every caller of the shared toolbar (user). Applied: BR3, AC9.
- Q: Issuance template? → A: Every eligible SKU (user). Applied: BR13.
- Q: CSV columns when a required import column is hidden? → A: Required import columns plus the visible ones; print shows the visible ones only (user). Applied: BR5, AC14.
- Q: DESCRIPTION has no table column? → A: Not needed in import and export for now; keep it in the form and the detail; no list column (user). Applied: BR7.
- Q: Old files with DESCRIPTION? → A: Accept and ignore the column (user). Applied: BR7, AC19.
- Q: Filter dialog pattern? → A: Search plus "Filter (n)" with "Terapkan", as Forecast and PO (user). Applied: BR1. DS-G01 gets an ERP note for a filter dialog in `feature-design`.
- Q: Item name column in the template? → A: SKU only (user). Applied: BR13.
- Q: Scope of the browser validation fix? → A: Item forms only (user). Applied: BR10, Scope.
- Revision 4 ("buat lengkap"): needs item recipe (BOM) data. Moved to slice S3a.
- DESIGN+PLAN review r1 (2026-11-30): AB3 said "streams no more rows than the cap" next to a 422 in api.md. Clarified without a rule change: the endpoint reads at most cap + 1 rows and refuses above the cap (review w2-F1).
- Execution T16 (2026-11-30, ARC): the Catat panel URL keys `item_id`, `year`, `month` collided with the rekap period keys `year` and `month` (`issuance.schema.ts:139-141`): closing the panel would reset the rekap month. Decided without a rule change: the panel uses `catat_item_id`, `catat_year`, `catat_month` on the list and the rekap (ui.md). BR12 is unchanged.
- Execution T8 (2026-11-30): a report body with `description` is refused with 422 by the existing validator (the API answers 422 for a key of the other type too), not 400. api.md is corrected; BR7 is unchanged.
- Execution T13 (2026-11-30, ARC): the old FG and RM screens keep their bulk dialogs and selected-row reports as buttons through the toolbar slot `legacySelectedActions`, with the shared label "Cetak / PDF Terpilih". Their dialogs embed their own triggers, and Scope limits old screens to the toolbar layout. Known Deviation in ui.md; BR4 holds for the item, issuance, and sales analytics screens.
- CODE review r1 (2026-11-30, s03-F1): S18 asks a `count()` check through the existing `assertReportSize` (400), not a cap + 1 read with 422. AB3 now follows S18 and reuses the primitive (DRY); the protection (no file above the cap) is unchanged. Cause: the design did not read the S18 rule row (lesson L355).
- Live QA (2026-11-30, user): the one-column filter dialog looked poor. The dialog is wider (`sm:max-w-2xl`) and shows the filters in two columns once its body is 28rem wide (container query), so a narrow Orca pane also gets two columns. BR1 is unchanged.
- Live QA (2026-11-30, user): "CSV Terpilih" and "Print PDF Terpilih" in "Aksi" beside the "CSV" and "Print PDF" buttons looked like the same action twice. Q → A: export in one place; the buttons follow the selection (user). Applied: BR4, AC10, AC12, ui.md, DS-B02.
- Live QA (2026-11-30, user): the Sales Analytics "Channel" filter showed its chevron outside the box. Cause: `MultiSelectForm` (`apps/web/src/components/ui/form/multi.select.tsx:145`) places the icon `absolute` in a trigger without `relative`; an old bug of the shared primitive, fixed on this branch (no rule change).
- Applied without a question: the export buttons carry an `sr-only` scope text, so the accessible name contains the visible label (WCAG 2.5.3).
- Applied without a question: the issuance CSV keeps its import format (issuance BR11), so BR6 changes only the print; the selection menu of BR4 follows the Forecast selection labels (`report-actions.tsx:15-21`), with "Print PDF" as the user's term.

## Ready

Ready: 2026-11-30, user (SA = Mikael). No ASSUMPTION rows.

SA hand-off (2026-11-30, Mikael): `ui.md` written. Self-review part A: pass. Every user answer of the session is in the docs; no invented rule; no ASSUMPTION row; every AC is a UI, logic, contract, import, route, or report test or a QA case; every changed screen has a flow entry and an Elements table; the permission matrix has no empty cell; the Screen design decisions table comes before the Elements tables. SA executor: this session (claude:opus-5-5). Open questions for ARC: where the template route gets its rate limiter (the limiter lives in `issuance.route.ts:34-35`); the toolbar prop shape for the selection menu across five callers; the exact `DESIGN.md`, `design.rules.json`, and `list-and-table.md` text for DS-G01, DS-F04, and DS-B02. Next: ARC.

## Open questions

None.
