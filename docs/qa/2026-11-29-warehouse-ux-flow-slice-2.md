# QA: warehouse ux-flow, slice 2 (Peran Gudang, Perlu Tindakan Saya, Menunggu)

Date: 2026-11-29 · Branch: `hotfix/warehouse-ux-flow-slice-2` (urgent path, PR into `main`) · Plan: [2026-11-29-warehouse-ux-flow-slice-2](../plans/2026-11-29-warehouse-ux-flow-slice-2.md)
Modules: [warehouse/ux-flow](../modules/warehouse/ux-flow/README.md)
Head commit (code under test): `81a648f6c` (end stop revision; earlier rows ran on `9c77a462b`); this report is a docs-only commit on top of it · Team mode: solo · QA holder: Mikael Aditya N (orchestrator session claude-opus-5-5)
Result: PENDING (black box sign-off by the user at the end stop, solo mode; `docs/qa/README.md`) · QA sign-off: Mikael Aditya N (QA), 2026-11-29

Scope: slice 2 only (README → Acceptance criteria → QA scope): black box AC15–AC29, white box BR13–BR22, plus AB2, AB3, AB5.

## Environment

- API: `http://localhost:3000` · Web: `http://localhost:3001` · Database: `flamboyan_whs2` (local, seeded 2026-11-29; never production) · Redis
  127.0.0.1:6391 db 0
- Accounts: the seed developer account (system position) for the live cases. A system position passes the key and scope checks and not
  the actor rules (README → Actors). The multi-account cases (Ani, Budi, Citra, Dedi of README → Acceptance criteria) run in the route and
  UI tests with PASETO tokens or actors per key set; their rows cite the test.
- Data set up for the live run: the supply relation Pusat SBY → Bandung (one row in `warehouse_supplies`); the Role "Purchasing · Staff"
  changed through the editor, and once set in the data to a legacy key set for AC17.
- Live transfer cases: not run. The seed has no FG stock at Pusat SBY, so "Tambah Barang" offers no item and no draft can be made in the
  UI; the transfer rows cite the route and UI tests.
- Tools: the Orca built-in browser in the split pane beside the session; screenshots in
  `/tmp/warehouse-ux-flow-slice-2/qa-evidence/`; `psql` for row checks.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC15 | main | Role editor of "Purchasing · Staff" → Gudang → Gudang tertentu: Pusat SBY → Peran Gudang "Kepala Gudang" → Simpan Hak Akses | The Role holds `warehouse:read:gfg-sby` and the eleven keys of BR13, no `warehouse:opname:tolerance` | `roles.permissions` warehouse keys: `warehouse:read:gfg-sby` + opname read, write, approve + transfer read, write, prepare, approve-send, send, receive, approve-receive, approve-loss; no tolerance | PASS | qa-01-peran-gudang-kepala.png; psql row |
| BB2 | AC15 | boundary | Gudang tertentu with no Warehouse ticked | Peran Gudang cannot be picked | All four radios disabled until a Warehouse is ticked | PASS | snapshot in session log |
| BB3 | AC16 | main | Reopen the Role → Kustom → clear `warehouse:transfer:approve-loss` | "Kustom" checked | Reopened as "Kepala Gudang"; after the clear "Kustom" checked, approve-loss unchecked | PASS | qa-02-kustom.png |
| BB4 | AC16 | main | A Role with only `warehouse:transfer:read` and `warehouse:opname:read` | "Lihat saja" | Shared and UI tests | PASS | `packages/shared/src/rbac/warehouse-roles.test.ts`; `apps/web/src/test/rbac/use.permission-editor.test.tsx` AC16 cases |
| BB5 | AC17 | negative | A saved Role with `warehouse:transfer:read` and `warehouse:transfer:send` and no Warehouse key; open the editor | Peran Gudang disabled; held keys clearable; AC51 warning names them | Cakupan "Tidak ada akses"; all radios disabled; warning "Izin berikut belum berlaku karena Jabatan ini belum punya Akses Gudang: …"; both checkboxes enabled | PASS | qa-03-ac17-ac51-warning.png |
| BB6 | AC17 | main | Clear `warehouse:transfer:send` → Simpan Hak Akses | Save accepted; the key is gone | Saved; only `warehouse:transfer:read` remains | PASS | psql row; dev log `PUT /api/app/rbac/roles` |
| BB7 | AC18 | main | Budi opens "Perlu Tindakan Saya" with T1 waiting for the send approval; Ani and Citra do the same | Budi lists T1; Ani and Citra do not | Route and UI tests | PASS | `apps/api/src/test/warehouse/transfer/transfer.my-tasks.routes.test.ts` AC18; `apps/web/src/test/warehouse/transfer/components/transfer-list.test.tsx` AC18 |
| BB8 | AC18 | boundary | Live: developer opens `/warehouse/transfer?status_group=my_tasks` with no transfer | Tab "Perlu Tindakan Saya (0)" selected; empty text | "Tidak ada transfer yang menunggu tindakan Anda." | PASS | qa-10-transfer-my-tasks-empty.png |
| BB9 | AC19 | negative | Budi prepared T3 | T3 not listed for Budi | Route test | PASS | `transfer.my-tasks.routes.test.ts` AC19; `transfer.my-tasks.service.test.ts` AC19 |
| BB10 | AC20 | main | T1 sent: Dedi lists it; after his receipt check Citra lists it and Dedi does not | As stated | Route test | PASS | `transfer.my-tasks.routes.test.ts` AC20 |
| BB11 | AC21 | negative | Loss recorded by Dedi | Citra lists T1; Dedi does not | Route test | PASS | `transfer.my-tasks.routes.test.ts` AC21 |
| BB12 | AC19–AC21 | main | The tab renders each step label | "Setujui kirim", "Catat penerimaan", "Setujui penerimaan", "Setujui kehilangan" in "Langkah Berikutnya" | UI test | PASS | `transfer-list.test.tsx` AC19–AC21 |
| BB13 | AC22 | main | Badge for Budi: 1; after his approval still 1 (Kirim barang); after Ani sends, none | As the corrected AC22 | Route test (three clauses) and UI test | PASS | `apps/api/src/test/warehouse/my-tasks/my-tasks.routes.test.ts` AC22; `apps/web/src/test/layout/use.navigation.test.tsx` |
| BB14 | AC22 | main | Live: plan an opname with PJ = developer for today | Menu "Stock Opname" shows badge 1 and links to `?view=my_tasks`; "Transfer Stok" shows no badge at 0 | "Stock Opname 1" → `/warehouse/stock-opname?view=my_tasks`; "Transfer Stok" without badge or parameter | PASS | snapshot with link targets in session log |
| BB15 | AC23 | main | Ani opens T1 waiting for the send approval | Stepper current "Persetujuan Kirim"; card names Kepala Gudang of Pusat SBY; no button; a reason | UI test | PASS | `apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` AC23 |
| BB16 | AC24 | main | Budi opens T1 | Card shows "Setujui" and "Tolak" | UI test | PASS | `transfer-detail.test.tsx` AC24 |
| BB17 | AC25 | regression | Every existing transfer and opname action | Status codes and postings unchanged | Full API suite 8439 pass, 0 fail at `abdba6695` | PASS | baseline row of the plan ledger |
| BB18 | AC26 | main | SO-1 in `WAITING_APPROVAL`, PJ Ani: Budi lists it; Ani does not | As stated | Route test | PASS | `apps/api/src/test/warehouse/stock-opname/my-tasks.routes.test.ts` AC26 |
| BB19 | AC26 | main | Live: follow the badge link | Tab "Perlu Tindakan Saya (1)" selected above the filters; column "Langkah Berikutnya" | Selected; row SO-202611-00001 with "Mulai hitung"; after "Semua" and a reload, "Semua" stays selected | PASS | qa-07-opname-my-tasks.png |
| BB20 | AC27 | boundary | SO-2 `PLANNED` for tomorrow: not listed for the PJ; on its date listed | As stated | Route test (tomorrow); live (today: listed with "Mulai hitung") | PASS | `stock-opname/my-tasks.routes.test.ts` AC27; qa-07-opname-my-tasks.png |
| BB21 | AC28 | main | Ani opens SO-1 waiting for approval | Card "Menunggu: Approval oleh Kepala Gudang · Pusat SBY", no button | UI test | PASS | `apps/web/src/test/warehouse/stock-opname/detail.test.tsx` AC28 |
| BB22 | AC28 | main | Live: the PJ opens SO-202611-00001 (PLANNED today), then starts it | Card "Menunggu: Mulai hitung oleh PJ: Developer · Pusat SBY" with "Mulai hitung"; after start "Menunggu: Penghitungan oleh PJ: Developer · Pusat SBY" with "Selesai hitung" | As expected; status COUNTING in the data | PASS | qa-06-opname-card-start.png, qa-08-opname-counting.png |
| BB23 | AC29 | main | Live: Detail Gudang Pusat SBY → tab Stock Opname with SO-202611-00001 active | Tab after Transfer Stok; the active opname on top with its card; history; "Rencanakan Opname" | As expected | PASS | qa-09-tab-opname-active.png |
| BB24 | AC29 | main | Live: "Rencanakan Opname" from the tab | The plan dialog with Gudang fixed to Pusat SBY | "GUDANG" disabled with "Pusat SBY" | PASS | qa-05-plan-dialog-fixed.png |
| BB25 | AC29 | negative | A Warehouse in the trash, a non-`STANDARD` Warehouse, a reader without `warehouse:opname:read` | No tab | UI tests | PASS | `apps/web/src/test/warehouse/components/detail.test.tsx` AC29 cases; `warehouse-detail-tabs.test.ts` |
| BB26 | AC29 | boundary | Live: empty tab | "Belum ada stock opname di gudang ini." | As expected | PASS | qa-04-tab-opname-empty.png |
| BB27 | AC1 (slice 1, end stop revision) | main | Live: open Daftar Gudang | The Warehouse name reads as a link to Detail Gudang | Name in the primary color, always underlined, with an arrow icon; hover makes the underline stronger | PASS | qa-12-warehouse-name-underline.png |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR13 | `packages/shared/src/rbac/warehouse-roles.ts` | presets view, staff, head; tolerance in none | `packages/shared/src/rbac/warehouse-roles.test.ts` | PASS | |
| WB2 | BR14 | same, `warehouseRoleOf`; `apps/web/src/features/rbac/role/permission-selection.ts` | equal set → preset, else custom, none → null | `warehouse-roles.test.ts`; `apps/web/src/test/rbac/permission-selection.test.ts` | PASS | AB5 wording made precise (branch review br-3 F1) |
| WB3 | BR15 | `apps/web/src/features/rbac/role/components/warehouse-role-control.tsx` | Cakupan none → disabled, held keys clearable, AC51 warning | `apps/web/src/test/rbac/warehouse-role-control.test.tsx`; `permissions-dialog.test.tsx` AC17, AC51 | PASS | |
| WB4 | BR16 | `apps/api/src/modules/application/warehouse/transfer/internal/transfer-next-steps.shared.ts` | step table T1–T9; `myTasksWhere` with side scope per branch; free-difference ids scoped and capped | `apps/api/src/test/warehouse/transfer/transfer.my-tasks.service.test.ts` (N3 agreement for every actor, AB2, A2, system, cap) | PASS | |
| WB5 | BR17 | `apps/api/src/modules/application/warehouse/my-tasks/`; `apps/web/src/features/warehouse/my-tasks/use.my-tasks.ts`; `apps/web/src/components/layout/sidebar.config.ts` | either read key; field per key; same where as the lists; pathname in the key; entry link while the badge shows | `apps/api/src/test/warehouse/my-tasks/my-tasks.routes.test.ts`; `apps/web/src/test/warehouse/my-tasks/`; `apps/web/src/test/layout/navigation-target.test.ts` | PASS | rate limit 30/60 s (SEC-2) |
| WB6 | BR18 | `apps/web/src/features/warehouse/transfer/components/transfer-detail.tsx`; `features/warehouse/components/next-step-card.tsx` | buttons by `can_act`; reasons; dilewati and Dibatalkan | `transfer-detail.test.tsx`; `apps/web/src/test/warehouse/components/next-step-card.test.tsx` | PASS | |
| WB7 | BR19 | no write path changed; moved buttons keep their hooks | every existing action | full API suite 8439 pass; `transfer-detail.test.tsx` N8; `detail.test.tsx` N8 | PASS | |
| WB8 | BR20 | `apps/api/src/modules/application/warehouse/stock-opname/stock-opname.shared.ts` | S1–S4; `jakartaToday`; PJ steps only for the PJ in the list; approver never the PJ | `apps/api/src/test/warehouse/stock-opname/my-tasks.service.test.ts` | PASS | |
| WB9 | BR21 | `apps/web/src/features/warehouse/stock-opname/components/detail/header.tsx` | stepper; card actions by `can_act`; NOT_YET reason | `apps/web/src/test/warehouse/stock-opname/detail.test.tsx` | PASS | |
| WB10 | BR22 | `apps/web/src/features/warehouse/warehouse-detail-tabs.ts`; `features/warehouse/stock-opname/components/warehouse-opname-section.tsx` | STANDARD, not trashed, opname read; active read and detail errors; `opname_page` in the URL | `warehouse-detail-tabs.test.ts`; `warehouse-opname-section.test.tsx`; `warehouse-detail-route.test.ts` | PASS | |
| WB11 | AB2 | `myTasksWhere` side scope | a reader of `gfg-bdg` filtering `source_warehouse=gfg-cbb` gets no foreign row | `transfer.my-tasks.service.test.ts` and routes test AB2 | PASS | |
| WB12 | AB3 | `my-tasks.service.ts` uses the list where | count = tab total for each actor | `my-tasks.routes.test.ts` AB3 | PASS | |
| WB13 | AB5 | Role save path `normalizeWarehouseAccess` unchanged | preset only selects keys | `apps/api/src/test/rbac/` (158 pass); `warehouse-roles.test.ts` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-29-warehouse-ux-flow-slice-2-fe-security.md` | 0 | PASS |

`bun run check:security` on the branch (base `6d555b99d`): `security-quality: PASS (119 changed files, 2 security scope(s))`.
CODE review (another model family): codex:gpt-6-luna medium; be loop APPROVED (`...-code-be-r4.md`), fe loop APPROVED (`...-code-fe-r5.md`),
whole branch APPROVED on `34dbd022d` (`...-code-branch-r1.md`); the docs fixes after it and this report get the QA final review round.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | environment | Live transfer cases could not run: the seed has no FG stock at the source, so the create form offers no item | QA | accepted: the transfer ACs are proven by route and UI tests; no code defect |
| Q2 | medium | end stop (user) | The Warehouse name in Daftar Gudang looked like plain text, so a user did not know it opens Detail Gudang | FE | fixed in `d22d4f4ee` (primary color) and `407413af6` (underline and arrow, the user's choice); CODE delta review APPROVED |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (QA position, orchestrator session), 2026-11-29. Black box sign-off (solo mode): PENDING until the user
answers at the end stop; then the result becomes PASS in a records commit before the PR leaves draft.
