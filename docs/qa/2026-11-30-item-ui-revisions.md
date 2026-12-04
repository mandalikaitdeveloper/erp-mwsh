# QA: Item UI revisions after the S1–S2B live QA

Date: 2026-11-30 · Branch: `feature/item-ui-revisions` · Plan: [2026-11-30-item-ui-revisions](../plans/2026-11-30-item-ui-revisions.md)
Modules: [item → ui-revisions](../modules/item/ui-revisions/README.md)
Head commit: `658685a5c` · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: claude-opus-5-5 for the QA holder Mikael, under the user's instruction "lanjutkan sampai PR push", 2026-11-30; the merge decision stays with the user

## Environment

- API: `localhost:3000` · Web: `localhost:3001` (Vite dev from this branch) · Database: `flamboyan_item_qa` (disposable clone of the local development database; never production) · Redis: `localhost:6381`, no persistence
- Accounts per role: Developer (system role, every key). Permission cases run in the automated suites (rows marked "automated").
- Tools: Orca browser (viewport 1024 × 900 for the visual cases). Run 1 opened its tab where the user could not see it (this session has no Orca terminal); run 2 (after the filter dialog change) ran in a focused tab that the user watched live, in a 536 px pane, evidence `/tmp/item-ui-revisions/qa/evidence-2/` and `/tmp/item-ui-revisions/qa/results-2.md`. Also: Vitest, bun test; live run by a `claude:haiku` QA worker, every screenshot reviewed by the orchestrator. Evidence in `/tmp/item-ui-revisions/qa/evidence/` (c01–c18) and `/tmp/item-ui-revisions/qa/results.md`; re-check screenshots after the fixes in the Orca screenshot folder (toolbar one line, Catat labels).

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | `/item/fg` at 1024 px | search box and "Filter" only | as expected | PASS | c01-fg-1024.png |
| BB2 | AC2 | main | Filter → Kategori "Kaos QA", Gender "Wanita" → Terapkan | URL holds both; "Filter 2"; one request | `category_id=6&gender=WOMEN`, "Filter 2" | PASS | results.md case 2a; `item-filter-dialog.test.tsx` (one navigation) |
| BB3 | AC3 | negative | change Gender → Batal | URL unchanged | unchanged | PASS | results.md case 2b |
| BB4 | AC4 | boundary | search "QA" → Reset Semua → Terapkan | filters cleared, search kept | `search=QA` only, "Filter" | PASS | results.md case 2c |
| BB5 | AC5 | main | `/item/rm` → Filter | Kategori, Status, Satuan, Others, Supplier only | as expected | PASS | c03-rm-filter.png |
| BB6 | AC6 | visual | FG, RM, issuance lists and import page at 1024 px | no page-level horizontal scroll | `scrollWidth > clientWidth` false on each | PASS | results.md cases 1, 18a, 18e |
| BB7 | AC7 | main | FG toolbar, no selection | reload, Kolom, CSV, Print PDF, Lainnya; no Ekspor | as expected; reload sits in Lainnya below `xl` (ui.md) | PASS | c04-fg-toolbar-lainnya.png |
| BB8 | AC8 | main | open Lainnya | Import, no CSV or print | Import and "Muat Ulang Daftar" (below `xl`) | PASS | c04 |
| BB9 | AC9 | main | Sales Analytics toolbar; old FG and RM | CSV and Print PDF buttons, no Ekspor | Sales Analytics as expected live; old FG and RM by test | PASS | results.md case 19; `fg-toolbar.test.tsx`, `master-reports.test.tsx` |
| BB10 | AC10 | main | select rows → Aksi; export buttons | Aksi holds bulk items only; buttons read "CSV (n)" / "Print PDF (n)" and report the selected rows | after the BR4 change (user, live QA): Sales Analytics with 3 rows shows "CSV (3)", "Print PDF (3)", no Aksi (orchestrator screenshot in the user's pane); item list by test | PASS | `item-list.fg.test.tsx` (AC10), `sales-analytics-page.test.tsx`, `report-buttons.test.tsx` |
| BB11 | AC11 | visual | select rows at 1024 px | toolbar on one line | first run: two lines (Q1); after `c21276a95`: one line | PASS | c05-fg-selection-toolbar.png (before); re-check screenshot (after) |
| BB12 | AC12 | permission | read-only user selects rows | no Aksi; "CSV (3)" and "Print PDF (3)" report the rows | automated | PASS | `item-list.fg.test.tsx` (AC12) |
| BB13 | AC13 | main | hide Kategori and Supplier → Print PDF | no Kategori, no supplier columns | print window not readable in Orca (Q2); print request keys proven by test | PASS | `item-report-keys.test.ts` (AC13), `item-list.fg.test.tsx` (print body) |
| BB14 | AC14 | main | same state → CSV | CATEGORY kept, no supplier, no DESCRIPTION | `SKU,NAME,CATEGORY,UNIT,SIZE,GENDER,OTHERS,PLAN PURCHASE,STATUS` | PASS | c06-fg-csv.csv |
| BB15 | AC15 | main | RM Supplier visible → CSV | six supplier columns after the visible ones | automated | PASS | `item-report-keys.test.ts` (AC15) |
| BB16 | AC16 | boundary | any item report | no Diperbarui, no action column | automated; CSV files hold neither | PASS | `item-report-keys.test.ts` (AC16); c06, c07 |
| BB17 | AC17 | main | issuance list, hide a month → Print PDF; CSV | month not printed; CSV in import format | print window not readable (Q2); request keys by test | PASS | `issuance-list.test.tsx` (AC17) |
| BB18 | AC18 | main | RM template headers | no DESCRIPTION | automated | PASS | `import.schema.test.ts`, `import-view.test.ts` |
| BB19 | AC19 | negative | old file with DESCRIPTION | imports; stored description kept | automated | PASS | `import.worker.test.ts` (BR7 AC19, AB6) |
| BB20 | AC20 | main | RM export | no description column in CSV and print | CSV live; print by test | PASS | c07-rm-csv.csv; `item-report.test.ts` (AC20) |
| BB21 | AC21 | main | edit description in the RM panel | saved | existing route test | PASS | `apps/api/src/test/item` RM update tests (unchanged) |
| BB22 | AC22 | visual | FG Builder, every step at 1024 px | one field per row | as expected | PASS | c08-builder-detail.png, c08-builder-review.png |
| BB23 | AC23 | visual | RM supplier card | one field per row | as expected | PASS | c12-rm-supplier-card.png |
| BB24 | AC24 | main | Ukuran: an unused whole number | "Buat baru: <n>" | "Buat baru: 7" ("45" exists as "45 ml" in this clone, so no create is right) | PASS | results.md case 9a; `createable-combobox-create-rule.test.tsx` |
| BB25 | AC25 | negative | Ukuran "XL" | no Buat baru, "Ukuran tidak ditemukan" | first run: the full list showed under the message (Q4); after `e48fb3613`: only matching sizes | PASS | c09-size-xl.png (before); combobox test (after) |
| BB26 | AC26 | negative | RM Tambah with SKU and Nama empty | Indonesian field messages, no browser bubble | as expected | PASS | c10-rm-empty-submit.png |
| BB27 | AC27 | main | changed SKU → sidebar link | "Buang perubahan?" / Buang / Batal | as expected | PASS | results.md case 11a |
| BB28 | AC28 | negative | same → Batal | panel and SKU kept | as expected | PASS | results.md case 11b |
| BB29 | AC29 | main | issuance "Catat" | side panel, URL `panel=catat`, list state kept | as expected | PASS | c13-catat-panel.png |
| BB30 | AC30 | main | row "Catat" | item as read-only text | "FG-QA-001 — Kaos Polos QA" | PASS | results.md case 13b |
| BB31 | AC31 | negative | change quantity → Esc | "Buang perubahan?" | as expected | PASS | results.md case 13c |
| BB32 | AC32 | main | locked channel | read-only "Terkunci" | automated (moved panel test) | PASS | `catat-page.test.tsx` |
| BB33 | AC33 | negative | `/item/issuance/fg/catat` | not found | 404 page | PASS | results.md case 16 |
| BB34 | AC34 | main | Template Satu Channel | header `SKU,QTY`, eligible FG rows sorted, empty QTY | FG-QA-001, FG-QA-002, FG-QA-010 | PASS | c18-template-single.csv |
| BB35 | AC35 | main | RM template | only RM with Others on | automated | PASS | `import.template.test.ts` (AC35) |
| BB36 | AC36 | main | Template Semua Channel | `SKU` + active channel codes | `SKU,ALL,B2B,BAGI_VIAL,GARANSI_OUT,GOOGLE_REVIEW,LAIN_LAIN,OFFLINE,ONLINE,SPIN_WHEEL` | PASS | c18-template-multi.csv |
| BB37 | AC37 | permission | template without the import key | 403 | automated (also 401, cross-type 403, 400) | PASS | `import.template.test.ts` |
| BB38 | AC38 | main | upload the unchanged single template | preview without error or write | Ditulis 0, Eror 0 | PASS | c18-import-preview.png |
| BB39 | r2 | negative | Catat: change quantity → browser Back | dialog before the panel changes | dialog; Batal kept ONLINE = 9 | PASS | results.md case 14 |
| BB40 | BR12 | boundary | rekap month, open and close Catat | rekap month unchanged | month kept | PASS | results.md case 15; `issuance-route.test.ts` |
| BB41 | AB3 | boundary | template above 50,000 items | 400, no file | automated (count spy) | PASS | `import.template.test.ts` |
| BB43 | BR1 | visual | user feedback: open "Filter" in the 536 px pane | the filters show in two columns, the dialog is wider | two columns in the old row order (run 2) | PASS | evidence-2/01a-filter-dialog-536.png |
| BB42 | 429 | abuse | 32 template calls in one minute with one account against the dev API (the limiter skips NODE_ENV=test, L190) | 429 after 30 | calls 1–30 answered 200, calls 31–32 answered 429 | PASS | curl run 2026-11-30 against `localhost:3000`; `import.template.test.ts` (limiter wiring) |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/web/src/features/item/components/item-filter-dialog.tsx:30`, `item-list-state.ts:143` | draft → Terapkan writes all keys at once; Batal drops the draft | `item-filter-dialog.test.tsx`, `use.item-list-state.test.tsx` | PASS | |
| WB2 | BR2 | `apps/web/src/features/item/issuance/import/components/import-upload-section.tsx` (`md:grid-cols-2`, `min-w-0`) | one column below `md` | BB6 live; `import-upload-section.test.tsx` | PASS | |
| WB3 | BR3 | `apps/web/src/components/ui/table/list-report-toolbar.tsx:16` (`reports`) | direct buttons; no Ekspor popover; Trash hides tools | `list-report-toolbar.test.tsx` | PASS | |
| WB4 | BR4 | `list-report-toolbar.tsx:17` (`selectionMenu`, "Aksi"), labels `xl:inline` | menu only with selection and items; one line at 1024 | `list-report-toolbar.test.tsx`, `item-mass-edit.test.tsx`; BB11 | PASS | old FG and RM keep `legacySelectedActions` (Known Deviation) |
| WB5 | BR5 | `apps/web/src/features/item/components/item-report-keys.ts:51` | required keys first, visible keys, supplier → six keys | `item-report-keys.test.ts` | PASS | |
| WB6 | BR6 | `apps/web/src/features/item/issuance/components/issuance-report.ts:23` | print = visible keys; CSV without columns (import format) | `issuance-print-keys.test.ts`, `issuance-list.test.tsx` | PASS | |
| WB7 | BR7 | `apps/api/src/modules/application/item/import/import.service.ts:19` (ignored columns dropped before parse); shared row schemas without DESCRIPTION | old header accepted, cell never read | `import.worker.test.ts` (BR7), `import.schema.test.ts` | PASS | |
| WB8 | BR8 | `apps/web/src/features/item/fg/builder/components/fg-builder-step-detail.tsx:23` and the other panels | one column | `fg-builder.test.tsx`, `item-supplier-card.test.tsx`, `rm-item-form.test.tsx` | PASS | |
| WB9 | BR9 | `apps/web/src/features/item/fg/builder/builder.schema.ts:10` (`isFgSizeText`), `apps/web/src/components/ui/form/createable.combobox.tsx:33` (`canCreate`) | create only for a whole number; exact match; matching list only | `createable-combobox-create-rule.test.tsx`, `fg-builder.test.tsx` (mutation check by the worker) | PASS | |
| WB10 | BR10 | `apps/web/src/features/item/rm/components/rm-item-form-sheet.tsx:167` (`noValidate`) and the FG and mass edit forms | form messages only | `rm-item-form.test.tsx` (AC26) | PASS | |
| WB11 | BR11 | `apps/web/src/features/item/components/item-panel-guard-dialogs.tsx:3` (`DISCARD_TITLE`) | leave and close share "Buang perubahan?" | `item-panel-guard.test.tsx` | PASS | |
| WB12 | BR12 | `apps/web/src/features/item/issuance/catat/catat-panel.tsx:60` (keyed body), `issuance-search.ts:54` (`catat_*` keys) | open from header, empty state, row; close removes panel keys only; guard before a target change | `catat-page.test.tsx`, `issuance-search.test.ts`, `issuance-route.test.ts` | PASS | |
| WB13 | BR13 | `apps/api/src/modules/application/item/issuance/import/import.service.ts:308` (`buildImportTemplate`, `assertReportSize`), `import.route.ts` | import key, strict query, count before read, escape | `import.template.test.ts` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-30-item-ui-revisions-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-30-item-ui-revisions-fe-security.md` | 0 | PASS |

`bun run check:security` on `a3a895b09..b9b50c386`: PASS (113 changed files, 2 scopes); rerun in `branch-finish`.
CODE review (another model family): `codex:gpt-6-luna` effort medium, round 1 REVISE (7 accepted, fixed), round 2 REVISE (1 rejected with evidence, closed at the cap), fix-only round on the QA fixes APPROVED; records `docs/reviews/2026-11-30-item-ui-revisions-code-branch-r1.md`, `-r2.md`, `-r3.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB11 | toolbar wrapped to two lines at 1024 px with selected rows | FE | fixed in `c21276a95` |
| Q2 | low | BB13, BB17 | the print window could not be read in the Orca browser (native print dialog) | QA | accepted: print keys proven by tests |
| Q3 | low | BB7 | QA spec wording expected a visible reload icon; ui.md moves it into Lainnya below `xl` | QA | no change (spec wording) |
| Q4 | low | BB25 | the size list showed under "Ukuran tidak ditemukan" | FE | fixed in `e48fb3613` |
| Q5 | low | BB24 | "45" offered no create: size 45 exists in the clone | QA | no change (correct behavior) |
| Q6 | low | BB39 | the address bar shows the target URL while the leave dialog asks | FE | accepted: TanStack blocker behavior; Batal restores it |
| Q7 | low | c13 review | Catat labels typed "*" (DS-O01) | FE | fixed in `344a9c772` |
| Q8 | low | user, live | the one-column filter dialog looked poor in a narrow pane | FE | fixed in `26a0a4036`, `0e5060d51` (container query, DS-L07 ERP note) |
| Q10 | medium | user, live | "CSV Terpilih" / "Print PDF Terpilih" in Aksi beside the CSV / Print PDF buttons looked like one action twice | FE | fixed in `82b4fe267` (BR4 changed by the user: export follows the selection) |
| Q11 | low | user, live | Sales Analytics "Channel" filter chevron outside its box (old `MultiSelectForm` bug) | FE | fixed in `dff1dbd7a` |
| Q12 | low | worker, a11y | export button names did not contain the visible label (WCAG 2.5.3) | FE | fixed in `543b696b0` |
| Q9 | low | run 2, BB43 | "Semua Rencanakan Pembelian" is cut off in the select trigger at 536 px | FE | accepted: the select trigger truncates long values by design |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: claude-opus-5-5 for the QA holder Mikael, 2026-11-30 (user instruction "lanjutkan sampai PR push"). The user merges.
