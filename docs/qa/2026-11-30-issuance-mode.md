# QA: issuance mode — RM Issuance and RM usage follow FG Forecast

Date: 2026-11-30 · Branch: `bugfix/issuance-forecast-eligibility` · Plan: [2026-11-30-issuance-forecast-eligibility](../plans/2026-11-30-issuance-forecast-eligibility.md)
Modules: [forecast/issuance-mode](../modules/forecast/issuance-mode/README.md)
Head commit: `0e8714260` (live QA BB1–BB11), `63f875687` (QA fix re-check BB28–BB29), merged as `68d0897bb` · Team mode: solo · QA holder: Mikael Aditya N (orchestrator session, claude-opus-5-5; live run by a claude-sonnet-5-5 worker)
Result: PASS · Sign-off: Mikael Aditya N, 2026-11-30 (black box, solo)

## Environment

- API: `:3000` · Web: `:3001` (worktree `issmode-qa`) · Database: `flamboyan_issmode_qa` (clone of the local development database; never production) · Redis `localhost:6380` index 13
- Accounts per role: developer (system position). Permission-limited cases run in integration tests.
- Evidence: screenshots in `.design-board/qa/issuance-mode/` (`docs/qa/README.md`; local, gitignored); raw run notes `.design-board/qa/issuance-mode/results.md`.
- Tools: Orca embedded browser (pane about 570 px, user watching), curl against the API, `bun test`, Vitest.

## Black box

| ID | AC | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|
| BB1 | AC27, AC11 | 1. FG Forecast active: open sidebar → Issuance. 2. In `/forecast/settings` choose MODEL, uncheck FG Forecast, Simpan. 3. Open sidebar without reload. 4. Check FG Forecast, Simpan. 5. Open sidebar. | No "Raw Material" while active. It appears after save inactive, without new login. It disappears after save active. | Active: Issuance = Finished Good, Channel. After save inactive: Finished Good, **Raw Material**, Channel (no reload, no login). After save active: Raw Material gone. | PASS | `BB1.png`, `BB1-active.png`, `BB1-inactive.png`, `BB1-active-again.png` |
| BB2 | AC12 | FG Forecast active: open `/inventory/issuance/rm`, `/rm/rekap`, `/rm/import`. | Info Alert "RM Issuance nonaktif karena FG Forecast aktif.", no table, no button. | All three pages show the Alert and the second line "Kebutuhan RM dihitung dari FG Forecast dan BOM." The page has only a heading and the Alert. No table, no toolbar button. | PASS | `BB2.png`, `BB2-rekap.png`, `BB2-import.png` |
| BB3 | AC13 | Struktur Organisasi → position → Atur hak akses. Active: look for scope. Inactive: look again (positions "Staff PP" and "Manager Supply Chain"). No save. | Active: no "Inventory — RM Issuance". Inactive: scope shows with current grants. | Active: scopes FG Issuance and Issuance Channel show; RM Issuance absent (Staff PP and Manager Supply Chain). Inactive: "Inventory — RM Issuance 0/5" for Staff PP. "2/5" with `read` and `export` checked for Manager Supply Chain (equals the grants of the role in the API). Nothing saved (Batal or reload). | PASS | `BB3.png` (inactive, 2/5), `BB3-inactive.png`, `BB3-active.png`, `BB3-active-msc.png` |
| BB4 | AC41, AC42 | `/inventory/rm`. Active: open create form, open edit form, select 2 RM. Inactive: open both forms, select 1 RM. No save. | Active: no Others checkbox, no bulk Others, Others column visible. Inactive: checkbox and bulk action show. | Active: create and edit form have no Others checkbox. Selection bar shows "2 terpilih" and "Batalkan Pilihan" only. Column OTHERS shows. Inactive: both forms show checkbox "Others — dapat digunakan untuk RM Issuance"; selection bar shows button "Ubah Others". Edit form was opened on a regular RM (SHR-HB): the clone has no Others RM at that time (see Note 3). "Save keeps `is_others`" not exercised (rule: do not save). | PASS (with note) | `BB4.png`, `BB4-create-active.png`, `BB4-edit-active.png`, `BB4-bulk-active.png`, `BB4-create-inactive.png`, `BB4-edit-inactive.png`, `BB4-bulk-inactive.png` |
| BB5 | AC1, AC29, AC3 | Inactive. Open RM Issuance list. Catat → picker → type `a10m-lb` → select. Period Oktober 2026, Offline = 300 → Simpan. Open list and rekap 2026-10. | Regular RM listed. Picker finds a regular RM by lowercase barcode part. Save succeeds. List and rekap show 300. | List shows 451 RM (API total 451; all `is_others=false`). Picker returned `A10M-LB — ATOMIZER 10ML MAGNET MANDALIKA BIRU MUDA`. Save closed the dialog; list row OKT/26 = 300, TOTAL = 300. Rekap 2026-10 shows 300. API row: OFFLINE 2026-10 qty 300. **RM barcode used: `A10M-LB`** (slug `atomizer-10ml-magnet-mandalika-biru-muda`). | PASS | `BB5.png`, `BB5-list.png`, `BB5-picker.png` |
| BB6 | AC5 | In Catat, open the period picker. | Current month (Nov 2026) and later are not selectable. | Dialog default = Oktober 2026. Picker: "Nov" and "Des" disabled; "Tahun berikutnya" disabled. Jan–Okt enabled. | PASS | `BB6.png` |
| BB7 | AC28 | Inactive. Open Catat, select `A10M-DB`, Offline = 77. Set FG Forecast active by API. Press Simpan. | Message "RM Issuance nonaktif karena FG Forecast aktif"; page shows the info page. | Toast "Terjadi kesalahan / RM Issuance nonaktif karena FG Forecast aktif". Dialog closed. The page shows the info Alert, no table. API check: `A10M-DB` total_qty = 0 (no row written). | PASS | `BB7.png` |
| BB8 | AC17, AC18, AC22 | Inactive: `/forecast/rm` (Master RM), month Nov 2026, search `A10M-LB`. Hover Okt 2026 cell. Then set active and read the same RM. | Tooltip "RM Issuance" and "BOM", sum = cell. Active: cell = BOM only. | Inactive: cell Okt 2026 = 521. Tooltip: "OKT 2026 / RM Issuance 300 / BOM 221" (300 + 221 = 521). API agrees (`actual_sales` 521, `rm_issuance` 300, `bom_usage` 221). Active: the page is the "Rekomendasi" view (group view, FP Import); Sales History Okt 2026 = 221 (BOM only). API: `actual_sales` 221, `rm_issuance` 0, `bom_usage` 221. | PASS | `BB8.png` (tooltip), `BB8-tooltip-inactive.png`, `BB8-active.png` |
| BB9 | AC23 | Make RM `A10M-MAG` an Others RM (`is_others=true`, in no recipe) and give it RM Issuance 40 (2026-10, OFFLINE) while inactive. Inactive: read it in Forecast RM. Active: list Forecast RM without filter, with `is_others=true`, search it, read its detail. | Inactive: usage 40 (AC21 control). Active: in neither list; detail 404. | Inactive: API lists `A10M-MAG` with 2026-10 usage 40. Active: search `A10M-MAG` total 0 (API and UI "Tidak ada data forecast RM"); `is_others=true` list total 0; `GET /forecast/rm/atomizer-10ml-magnet-mandalika-magnetism?month=11&year=2026` → 404. Control: the regular RM detail → 200. **Others RM used: `A10M-MAG`.** | PASS | `BB9.png` |
| BB10 | AC15 | No PENDING FG existed (clone has ACTIVE 200, DISCONTINUE 165, NEW_LAUNCHING 9). Set FG `PW110E-HOL-EX` (slug `holy-sweet-elixir`) NEW_LAUNCHING → PENDING by API. FG Issuance → Catat → search "HOLY SWEET ELIXIR". Restore the status. | PENDING FG not in picker; other FG with the same name show. | Picker shows `V2E-HOL-EX`, `A10M-HOL-EX`, `DW110E-HOL-EX`, `DW110E-HOL-EX-T`. `PW110E-HOL-EX` (PENDING) absent. Status restored to NEW_LAUNCHING (API answer confirmed). | PASS | `BB10.png` |
| BB11 | visual | At 570 px width, check info page, Catat dialog, tooltip, RM Issuance toolbar. | No horizontal overflow, toolbar on one line, text not clipped. | No page overflow (`scrollWidth` = `clientWidth` = 570) on info page and list page. Info Alert fits (16–554). Tooltip fits the pane. Toolbar stays on one line (all buttons at the same top). **Layout notes:** (a) Toolbar button "Catat" ends at x = 603 > 570: the primary button is cut at the right edge. (b) In the Catat dialog the labels "Semua Channel" and "GOOGLE REVIEW" show as "Semua Ch…" and "GOOGLE RE…". Both points exist in code the branch did not change (toolbar and dialog layout; the FG Issuance toolbar shows the same cut). See Note 4. | PASS (2 layout notes, not caused by this change) | `BB11.png` (toolbar), `BB11-catat-dialog.png`; info page = `BB2.png`; tooltip = `BB8.png` |
| BB12 | AC2 | Integration test (no browser) | Deleted RM with issuance rows → not listed | see test run 2026-11-30 (api 8574 pass) | PASS | `apps/api/src/test/inventory/issuance/rm/issuance.service.test.ts` (list keeps a regular RM and omits a deleted RM in both modes) |
| BB13 | AC4 | Integration test (no browser) | CSV import of a regular RM barcode: preview valid, worker writes | see test run 2026-11-30 (api 8574 pass) | PASS | `…/rm/import/import.service.test.ts`, `import.worker.test.ts` |
| BB14 | AC6 | Integration test (no browser) | Locked row → 409 `ISSUANCE_LOCKED` | see test run 2026-11-30 (api 8574 pass) | PASS | `…/rm/issuance.routes.test.ts` |
| BB15 | AC7 | Integration test (no browser) | Token without `:write` → 403 | see test run 2026-11-30 (api 8574 pass) | PASS | `…/rm/issuance.rbac.test.ts` |
| BB16 | AC8, AB1 | Integration test (no browser) | Active: save, lock, unlock, preview, execute → 409 `RM_ISSUANCE_DISABLED`, no row | see test run 2026-11-30 (api 8574 pass) | PASS | `issuance.routes.test.ts`, `import.routes.test.ts` |
| BB17 | AC9, AC32 | Integration test (no browser) | Active: list, rekap, report print and CSV → 200 | see test run 2026-11-30 (api 8574 pass) | PASS | `issuance.routes.test.ts`, `issuance.service.test.ts` |
| BB18 | AC10, AC36, AC37, AB3 | Integration test (no browser) | Import queued while inactive, mode turns active (before start and between chunks) → job failed `RM_ISSUANCE_DISABLED`, 1 attempt, lock released, 0 rows; held-lock all-or-nothing | see test run 2026-11-30 (api 8574 pass) | PASS | `import.queue.test.ts`, `import.worker.test.ts`, `import.bulk.test.ts` |
| BB19 | AC14, AB4 | Integration test (no browser) | `GET /api/auth/me`: inactive → true; no settings row → false; no other setting exposed | see test run 2026-11-30 (api 8574 pass) | PASS | `apps/api/src/test/auth/auth.route.test.ts`, `auth.service.test.ts` |
| BB20 | AC16 | Integration test (no browser) | FG Others ACTIVE FG save in both modes → success | see test run 2026-11-30 (api 8574 pass) | PASS | `…/fg/issuance.routes.test.ts` |
| BB21 | AC19 | Integration test (no browser) | Summed history → M1 1,901 THETA | see test run 2026-11-30 (api 8574 pass) | PASS | `apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts` |
| BB22 | AC20, AC39 | Integration test (no browser) | Safety window average 1,000; run safety 0.55 / 5.50 active, 0 inactive | see test run 2026-11-30 (api 8574 pass) | PASS | `rm-forecast.read.shared.test.ts`, `rm-forecast.run.shared.test.ts` |
| BB23 | AC21, AC24, AC25, AC33, AC34, AC35 | Integration test (no browser) | Others usage 40; settings toggle keeps rows; skip on zero anchor; FINALIZED kept; OTH-REC FG_BOM 100; targeted run failed / global skip | see test run 2026-11-30 (api 8574 pass) | PASS | `rm-forecast.read.shared.test.ts`, `rm-forecast.run.service.test.ts`, `rm-forecast.routes.test.ts` |
| BB24 | AC26 | Integration test (no browser) | Lock and unlock of a regular RM → affected = row count | see test run 2026-11-30 (api 8574 pass) | PASS | `issuance.service.test.ts` |
| BB25 | AC30, AC38 | Integration test (no browser) | Copy role and concurrent hidden grant keep RM keys while active | see test run 2026-11-30 (api 8574 pass) | PASS | `apps/api/src/test/rbac/role.service.test.ts`, `role.route.test.ts`; web `apps/web/src/test/rbac/use.permission-editor.test.tsx`, `permissions-dialog.test.tsx` |
| BB26 | AC31, AC40 | Integration test (no browser) | Default demand order B, D, A, C (D once); Others fallback with `rm.id` across pages | see test run 2026-11-30 (api 8574 pass) | PASS | `rm-issuance-order.test.ts`, `rm-planning.scope.test.ts` |
| BB27 | AB2, BE-SEC-04 | Integration test (no browser) | Held-lock races: save vs settings save; RM writes vs settings save | see test run 2026-11-30 (api 8574 pass) | PASS | `issuance.service.test.ts` (held-lock races), `rm-write-eligibility.race.test.ts` |
| BB30 | AC41 (QF1) | FG Forecast active; Inventory → RM master; search `A10M-MAG` (Others, `is_others = true`); Pilih Aksi → Edit Bahan Baku; Simpan without changes | No Others checkbox; save keeps `is_others = true` | Edit form has no Others checkbox; toast "Raw material diperbarui"; database: `A10M-MAG` `is_others = t`, `updated_at` changed | PASS | `.design-board/qa/issuance-mode/BB30-edit-others-active.png`, `BB30-after-save.png` |
| BB28 | Q2, Q4 | Worktree issmode-qa at `63f875687`, FG Forecast inactive, open `/inventory/issuance/rm` at about 570 px | Toolbar wraps, Catat visible, search box inside the card, placeholder "Cari nama atau barcode..." | As expected | PASS | `.design-board/qa/issuance-mode/BB28-toolbar.png` |
| BB29 | Q3 | Open Catat on the same page | Channel labels show in full ("Semua Channel", "GOOGLE REVIEW") | As expected | PASS | `.design-board/qa/issuance-mode/BB29-catat-dialog.png` |
| BB31 | AC43 | Integration test (no browser; change after QA, user decision 2026-11-30) | Global run writes no row for an Others RM and does not list it as skipped; targeted run → 404 (service) / job `failed` (route); manual edit succeeds | api suite 8580 pass | PASS | `rm-forecast.run.shared.test.ts:740-794`, `rm-forecast.routes.test.ts:510` |
| BB32 | AC44 | UI test | Run action on a regular RM row, none on an Others RM row | web test:ui pass | PASS | `apps/web/src/test/forecast/rm/components/columns.test.tsx` (AC44) |

## Notes from the live run

1. **Settings side effect.** The settings UI blocks "FG Forecast inactive" while the engine is PERCENTAGE (API rule `PERCENTAGE` needs active). I chose MODEL in BB1. I restored `forecast_method = PERCENTAGE` at the end.
2. **Stale wording [Likely].** The Others checkbox label reads "Others — dapat digunakan untuk RM Issuance". With BR1, `is_others` no longer limits RM Issuance (inactive mode). The label can mislead. Product owner decides on the text.
3. **No Others RM in the clone at start.** All 451 RM had `is_others=false`. AC41 "edit form of an Others RM" ran on a regular RM. I made `A10M-MAG` an Others RM through `PATCH /inventory/rm/forecast-eligibility` for BB9 (after BB4).
4. **570 px layout.** `Catat` clipping and the truncated channel labels are not in the diff of this branch (`git diff --stat origin/main...HEAD` lists only picker, dialogs, index, rekap, disabled page). Treat as an existing layout issue at narrow width.
5. **Forecast RM view differs by mode.** Inactive = "Master RM" view with the tooltip. Active = "Rekomendasi <group>" view, with the group in the URL (`group=FFO` is added on reload). Atomizer RM is in group `FP_IMPORT`. This follows the design (the tooltip is a Master RM element).
6. The 409 toast has the generic title "Terjadi kesalahan" with the specified message as body.

## Data changes in the QA database

- `A10M-LB`: RM Issuance 300, OFFLINE, 2026-10 (BB5).
- `A10M-MAG`: `is_others = true`; RM Issuance 40, OFFLINE, 2026-10 (BB9).
- `PW110E-HOL-EX`: set PENDING, then restored to NEW_LAUNCHING (BB10).
- Forecast settings: toggled several times. Final state = start state: `fg_forecast_active = true`, `forecast_method = PERCENTAGE`. Only `updated_by` and `updated_at` differ.
- No repo file was edited. The access token file was deleted.

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts` `ELIGIBLE_WHERE` | deleted_at only; both modes | `issuance.service.test.ts` | PASS | |
| WB2 | BR2, BR7 | `issuance.service.ts` `bulkUpsert`, `lock`; `internal/issuance-period.shared.ts` | inactive accepts any non-deleted RM; M-1 rule | `issuance.routes.test.ts` | PASS | |
| WB3 | BR3 | `inventory/issuance/internal/rm-issuance-mode.shared.ts`; `rm/import/bulk/bulk.upsert.ts`; `issuance-import.worker.ts` | FOR SHARE gate; one transaction; UnrecoverableError | `import.*.test.ts`, held-lock races | PASS | |
| WB4 | BR4 | web `components/layout/sidebar.config.ts`, `features/inventory/issuance/rm/components/rm-issuance-disabled.tsx`, `features/rbac/role/use.permission-editor.ts`; api `rbac/role/role.service.ts` | menu hidden, info page, scope hidden, server keeps RM keys | `sidebar.permissions.test.ts`, `rm-issuance-disabled.test.tsx`, `use.permission-editor.test.tsx`, `role.service.test.ts` | PASS | |
| WB5 | BR5 | `apps/api/src/modules/auth/auth.service.ts` `me`; web `features/auth/auth.store.ts`, `auth.shell.ts` | flag = fg_forecast_active === false; session-bound hydration | `auth.route.test.ts`, `auth.shell.test.ts` | PASS | |
| WB6 | BR6 | web `features/inventory/issuance/fg/components/form/fg-picker.tsx` | `exclude_status=PENDING` | `fg-picker.test.tsx` | PASS | |
| WB7 | BR8 | `forecast/rm/internal/rm-usage.shared.ts` `resolveRmUsageMap` | RM_ISSUANCE_AND_BOM vs BOM_ONLY | `rm-forecast.read.shared.test.ts` | PASS | |
| WB8 | BR9 | `rm-forecast.run.shared.ts`, `rm-forecast.read.shared.ts`, `rm-planning.scope.shared.ts` `rmDemandSql` | run, history, safety average, demand order | `rm-forecast.run.shared.test.ts`, `rm-issuance-order.test.ts` | PASS | |
| WB9 | BR10 | web `features/forecast/rm/components/columns.tsx`; api `rm-forecast.mapper.utils.ts` | tooltip parts; total only in print/CSV | `columns.test.tsx`, `forecast-reports.service.test.ts` | PASS | |
| WB10 | BR11 | `rm-forecast.read.shared.ts` (overlay, 404), `rm-planning.scope.shared.ts` (Others predicate), `rm-write-eligibility.shared.ts` | active: FG_BOM for every RM; excluded Others not listed, not written | `rm-planning.scope.test.ts`, `rm-reset-work-order-eligibility.test.ts`, `rm-write-eligibility.race.test.ts` | PASS | |
| WB11 | BR12 | `forecast/settings/settings.service.ts` (unchanged); run `ON CONFLICT … WHERE status <> 'FINALIZED'` | no data change on toggle; FINALIZED kept | `rm-forecast.read.shared.test.ts` (AC24), `rm-forecast.run.shared.test.ts` (AC33) | PASS | |
| WB12 | BR13 | `rm-forecast.run.shared.ts` `prepareRmRunCandidates` | anchor usage 0 → NO_ANCHOR_ISSUANCE | `rm-forecast.run.shared.test.ts` | PASS | |
| WB13 | BR14 | web `features/inventory/rm/components/form/rm-form-fields.tsx`, `components/index.tsx` | checkbox and bulk action hidden while the flag is false | `others-checkbox.test.tsx`, `rm-list-others.test.tsx` | PASS | |
| WB14 | BR15 | `forecast/rm/internal/rm-forecast.run.shared.ts` `findEligibleRmsForRun` (`is_others = false`), chunk re-check; web `features/forecast/rm/components/columns.tsx` | Others RM never run; Run action hidden | `rm-forecast.run.shared.test.ts`, `rm-forecast.routes.test.ts`, `columns.test.tsx` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-30-issuance-mode-be-security.md` | 0 (5 low: 4 fixed, 1 accepted risk; 1 info) | PASS |
| fe | `docs/reviews/2026-11-30-issuance-mode-fe-security.md` | 0 | PASS |

`check:security` on the merged branch: `security-quality: PASS (147 changed files, 2 security scope(s))`.

CODE review (another model family): `codex:gpt-6-luna` medium. fe: r3 APPROVED (`docs/reviews/2026-11-30-issuance-mode-code-fe-r3.md`); be: r3 APPROVED (`docs/reviews/2026-11-30-issuance-mode-code-be-r3.md`); whole branch: r1 APPROVED after disposition (`docs/reviews/2026-11-30-issuance-mode-code-branch-r1.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB4, note 2 | Others checkbox label "dapat digunakan untuk RM Issuance" is stale after BR1 | FE | fixed in `63f875687` (user wording "Others — tanpa resep; pemakaian dari RM Issuance") |
| Q2 | low | BB11 | RM Issuance toolbar overflows at about 570 px (Catat cut, search box overflows the card); existed before this branch | FE | fixed in `63f875687` (RM and FG list and rekap); BB28 |
| Q3 | low | BB11 | Catat dialog truncates channel labels; existed before this branch | FE | fixed in `63f875687` (RM and FG dialogs); BB29 |
| Q4 | low | BB5 | Search placeholder "Cari nama produk..." is stale (search matches the barcode too) | FE | fixed in `63f875687` ("Cari nama atau barcode..."); BB28 |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N, 2026-11-30 (QA final review r2 APPROVED, `docs/reviews/2026-11-30-issuance-mode-qa-final-r2.md`). Black box sign-off (solo mode): Mikael Aditya N, 2026-11-30.
