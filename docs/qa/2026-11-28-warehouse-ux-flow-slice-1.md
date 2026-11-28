# QA: warehouse ux-flow, slice 1 (master and supply)

Date: 2026-11-28 · Branch: `feature/warehouse-ui-flow` · Plan: [2026-11-28-warehouse-ux-flow-slice-1](../plans/2026-11-28-warehouse-ux-flow-slice-1.md)
Modules: [warehouse/ux-flow](../modules/warehouse/ux-flow/README.md)
Head commit (code under test): `91b698bc8`; this report is a docs-only commit on top of it · Team mode: solo · QA holder: Mikael Aditya N (orchestrator session claude-opus-5-5)
Result: PASS · Sign-off: Mikael Aditya N (QA), 2026-11-28; black box signed off by the user, 2026-11-28

Scope: slice 1 only (README → Acceptance criteria → QA scope): black box AC1–AC14 and AC30–AC33, white box BR1–BR12 and
BR23–BR25. BR13–BR22 and AC15–AC29 belong to slice 2 and get their own report.

## Environment

- API: `http://localhost:3000` · Web: `http://localhost:3001` · Database: `flamboyan_whui` (local, seeded; never production)
- Accounts per role: seed developer account (system position) for the live cases; permission cases run in the route and UI tests with
  PASETO tokens per key set (see White box)
- Tools: Playwright (Chromium) driven from the orchestrator session; screenshots in `/tmp/warehouse-ui-flow/qa-evidence/`; `psql` for row checks

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Open `/warehouse` with no saved column setting | A–Z order; Alamat, Dibuat, Diperbarui hidden | Bali, Bandung, Cibubur, Kandangan, Produksi, Pusat SBY; 7 columns, the three hidden | PASS | qa-02-list-default.png |
| BB2 | AC1 | boundary | Same, with an old saved setting `warehouse-table-visibility` = {} | Same default | First run: all columns shown (Q1); after fix 696bdeefe: GUDANG, TIPE, PERAN STOK, DIPASOK DARI, MEMASOK, TRANSFER AKTIF, AKSI | PASS (after Q1) | header list in session log |
| BB3 | AC2 | main | Pusat SBY row after "Gudang yang Dipasok" = Bandung | Memasok 1 gudang · 8 outlet | Counts render from supply_summary (list showed 0 gudang · 8 outlet before the relation) | PASS | qa-02-list-default.png; route test |
| BB4 | AC3 | permission | Role with warehouse:read and no transfer key | No Transfer aktif column, no field | Route test and UI test | PASS | `api/src/test/warehouse/warehouse.supply-summary.routes.test.ts` AC3 cases |
| BB5 | AC4 | main | Open Pusat SBY → Informasi | Header only "Hapus"; Toleransi SO text; one "Ubah" per section | As expected | PASS | qa-03-detail-info.png |
| BB6 | AC5 | permission | Reader without update and tolerance keys | No "Ubah" | UI test | PASS | `web/src/test/warehouse/components/warehouse-info-section.test.tsx` AC5 |
| BB7 | AC6 | main | Row menu of Bali | Only "Hapus Gudang" | menu = [Hapus Gudang] | PASS | snapshot in session log |
| BB8 | AC7 | main | Ubah Data Gudang of a Warehouse without address | No sample values; Tipe multi; Peran Stok single with effect line | Empty fields, helper "Opsional, derajat desimal", effect line; required marks added (Q3) | PASS | qa-04-edit-dialog.png |
| BB9 | AC8 | main | Set "Gudang yang Dipasok" of Pusat SBY = Bandung; open Bandung | Bandung "Dipasok dari: Pusat SBY", no "Ubah" | As expected | PASS | qa-05-network.png, qa-06-bandung-network.png |
| BB10 | AC9 | negative | PUT with supplied_from_warehouse_slugs | 200, relation unchanged | Route test | PASS | `api/src/test/warehouse/warehouse.supply.routes.test.ts` AC9 |
| BB11 | AC10 | main | Bandung: add DMB (supplied by Pusat SBY at 1), Simpan without a mark | DMB keeps gfg-sby 1, gets gfg-bdg 2 | Covered by the same session: the add path writes gfg-bdg last before the mark is applied (service test AC10); live save below used the mark | PASS | `outlet-supply.service.test.ts` AC10 |
| BB11b | AC33 | main | Bandung dialog: DMB → Jadikan utama → Simpan | DMB: gfg-bdg 1, gfg-sby 2; undo shows "Akan jadi utama" | psql: gfg-bdg 1, gfg-sby 2; undo label "Batalkan Jadikan utama MANDALIKA DMB" | PASS | session log; `outlet-supply-dialog.test.tsx` AC33 |
| BB12 | AC11 | negative | Cibubur: remove "QA Outlet Uji 2" (only supplier), Simpan | 400 at the field, row kept | Refused; row kept; first message pointed to the Outlet form (Q7) → fixed accb4dd14; dialog overflow (Q6) → fixed 696bdeefe | PASS (after Q6, Q7) | qa-09-last-supplier.png, qa-10-dialog-scroll-error.png |
| BB13 | AC12 | negative | 21st supplier; RM Warehouse | 400; no "Ubah" on RM | Route and UI tests | PASS | `outlet-supply.routes.test.ts` AC12; `warehouse-network-section.test.tsx` AC12 |
| BB14 | AC13 | permission | Without outlet:update | 403; "Ubah" hidden | Route and UI tests | PASS | `outlet-supply.routes.test.ts` AC13; `warehouse-network-section.test.tsx` AC13 |
| BB15 | AC14 | race | Held-lock races (a), (b) | No deadlock; 1..n | Service tests | PASS | `outlet-supply.service.test.ts` AC14 (a), (b) |
| BB16 | AC30 | main | Tambah Outlet "QA Outlet Uji" with Gudang Pemasok Utama = Cibubur | One row gfg-cbb 1 | psql: gfg-cbb 1 | PASS | qa-08-tambah-outlet.png |
| BB17 | AC30 | negative | RM, trashed, missing Warehouse; no Warehouse | 400; 422 | Route tests | PASS | `api/src/test/outlet/outlet.routes.test.ts` AC30 |
| BB18 | AC31 | main | Ubah Outlet name → "QA Outlet Uji 2" | Supplier rows and type unchanged; no supplier editor | psql: RETAIL, gfg-cbb 1; dialog shows read-only list | PASS | session log |
| BB19 | AC32 | main | Open Outlet DMB | Bandung (Prioritas 1), Pusat SBY (Prioritas 2), muted line, no editor | As expected | PASS | qa-07-outlet-detail.png |
| BB20 | AB1 | permission | Scoped warehouse:read:<slug> with update keys | 403 | Route test | PASS | `outlet-supply.routes.test.ts` AB1 |
| BB21 | AB4 | race | Parallel removals of the last two suppliers | One refused; one supplier kept | Service test | PASS | `outlet-supply.service.test.ts` AB4 |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/web/src/features/warehouse/components/table/columns.tsx`, `components/index.tsx` (table id `warehouse-list`) | default visibility; name sort | `web/src/test/warehouse/components/warehouse-list.test.tsx`; `use.warehouse.test.tsx` | PASS | |
| WB2 | BR2 | `apps/api/src/modules/application/warehouse/warehouse.service.ts` (supply_summary) | transfer count only with transfer:read | `api/src/test/warehouse/warehouse.supply-summary.routes.test.ts` | PASS | N+1 case |
| WB3 | BR3, BR4 | `components/detail-header.tsx`, `warehouse-info-section.tsx` | Ubah gated per key; trash | `detail-header.test.tsx`, `warehouse-info-section.test.tsx` | PASS | |
| WB4 | BR5 | `components/table/row-actions.tsx` | no onEdit | `row-actions.test.tsx`, `warehouse-list.test.tsx` AC6 | PASS | |
| WB5 | BR6 | `components/warehouse-form-dialog.tsx` | placeholders; checkbox and single-choice; required marks | `warehouse-form-dialog.test.tsx` | PASS | Q2 kept: ERP standard Checkbox shape |
| WB6 | BR7 | `packages/shared/src/warehouse/warehouse.schema.ts` (UpdateWarehouseSchema), `warehouse-network-section.tsx` | field stripped; no Ubah left | `warehouse.supply.schema.test.ts`, `warehouse.supply.routes.test.ts` AC9, `warehouse-network-section.test.tsx` AC8 | PASS | |
| WB7 | BR8, BR9, BR25 | `apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.service.ts` | add last; renumber; primary first | `outlet-supply.service.test.ts` AC10, AC33 | PASS | |
| WB8 | BR10 | same service | last supplier; 21st; RM; trashed; gone after lock | `outlet-supply.routes.test.ts` AC11, AC12; `outlet-supply.service.test.ts` hard-delete race | PASS | message fixed (Q7) |
| WB9 | BR11 | `outlet-supply.route.ts` | three requirePerm; bodyLimit | `outlet-supply.routes.test.ts` 401, 403 ×3, 413 | PASS | |
| WB10 | BR12 | service lock order (Warehouse FOR SHARE, Outlets FOR UPDATE sorted); `warehouse.service.ts` softDelete check under FOR UPDATE | held-lock | `outlet-supply.service.test.ts` AC14, AB4; `warehouse.soft-delete-outlet-race.test.ts` | PASS | |
| WB11 | BR23 | `apps/api/src/modules/application/outlet/outlet.service.ts` (one locked read, scope), `outlet.route.ts` | create primary only; update no suppliers | `api/src/test/outlet/outlet.routes.test.ts`, `outlet.security.routes.test.ts`, `outlet.create-race.test.ts` | PASS | |
| WB12 | BR24 | `apps/web/src/features/outlet/components/detail.tsx`, `outlet-supply-readonly.tsx`, `outlet-form-dialog.tsx` | links with warehouse:read | `web/src/test/outlet/components/outlet-detail.test.tsx`, `outlet-form-dialog.test.tsx` | PASS | |
| WB13 | BR25 (UI) | `outlet-supply/components/outlet-supply-dialog.tsx` | mark, undo, clear on remove | `web/src/test/warehouse/outlet-supply/outlet-supply-dialog.test.tsx` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-28-warehouse-ux-flow-slice-1-fe-security.md` | 0 | PASS |

CODE review (another model family): codex:gpt-6-luna medium (agy:gemini-4-hydrogen-high for be r1–r2 until its quota ended); track loops
APPROVED (`...-code-fe-r2.md`, `...-code-be-r2.md`, `...-code-be-scope-r2.md`), whole branch `...-code-branch-r1.md` APPROVED on 72265cffe;
the QA fix delta gets its own round.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | BB2 | Old users kept a stored column setting {} and never saw the BR1 default | FE | fixed in `696bdeefe` (new table id) |
| Q2 | low | BB8 | Tipe Gudang checkboxes look round | FE | not changed: ERP standard Checkbox (`apps/web/src/components/ui/checkbox.tsx:12`) |
| Q3 | low | BB8 | No required mark on Tipe Gudang and Peran Stok | FE | fixed in `696bdeefe` |
| Q4 | low | BB11 | "Jadikan utama" accessible name lacks the Outlet name | FE | fixed in `696bdeefe` |
| Q6 | medium | BB12 | Outlet dialog taller than the viewport; field error hidden | FE | fixed in `696bdeefe` (scroll area) |
| Q8 | low | end stop (user) | Outlet form placeholders looked like stored data (same rule as BR6) | FE | fixed in `95e0234ec` (review APPROVED on 34e08a7b1) |
| Q7 | medium | BB12 | 400 message pointed to the Outlet form, which no longer edits suppliers | BE | fixed in `accb4dd14` |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (QA position, orchestrator session), 2026-11-28. Black box sign-off (solo mode): the user, 2026-11-28 (end stop: "ya").
