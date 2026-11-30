# QA: item issuance mode

Date: 2026-11-30 · Branch: `feature/item-issuance-mode` · Plan: [2026-11-30-item-issuance-mode](../plans/2026-11-30-item-issuance-mode.md)
Modules: [item/issuance-mode](../modules/item/issuance-mode/README.md)
Tested code: `e5998dce5` (the last commit that changes `apps/` or `packages/`; later commits add only review records, ledger rows, and this report: `git diff --stat e5998dce5..HEAD -- apps packages` is empty) · Team mode: solo · QA holder: Mikael Aditya N (agent claude:claude-opus-5-5)
Result: PENDING (user black box sign-off; solo only) · Sign-off: pending

## Environment

- API: `http://localhost:3000` (+ BullMQ worker) · Web: `http://localhost:3001` · Database: `flamboyan_itemmode` (worktree development database, seeded; never production) · Redis: 6380 index 13
- Accounts per role: Developer (system role, seeded developer account); role "staff-purchasing" for the role editor cases
- Tools: Orca browser (split pane, accessibility snapshots and screenshots), curl scripts, psql read checks
- Data: RM items `PKG-BOX-50` (Others off) and `OTH-TAPE` (Others on), FG item `QA-FG-30`, created through the API (`.design-board/qa/item-issuance-mode/seed-qa.sh`)
- Evidence folder: `.design-board/qa/item-issuance-mode/` (screenshots, `api-checks-*.txt`, `role-check-active.txt`). The scripts read the credentials from the environment; no password or token is in the evidence.

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Inactive mode. `/item/issuance/rm` → Catat → Item picker → type `PKG` | `PKG-BOX-50` (Others off) is offered | Option "PKG-BOX-50 BOX 50ML" | PASS | `bb1-picker-pkg.png` |
| BB2 | AC4 | main | Catat `PKG-BOX-50`, Oktober 2026, OFFLINE 300 → Simpan; open Rekap Oktober 2026 | Save succeeds; rekap shows 300 | DB row `PKG-BOX-50/OFFLINE/2026-10 = 300`; rekap row 300 | PASS | `bb4-save-300.png`, `bb4-rekap-300.png` |
| BB3 | AC2 | main | API list 2026-04..2026-10 after rows 2026-09 ALL 50 and 2026-10 OFFLINE 10 | `PKG-BOX-50` listed with total 60 | `[('PKG-BOX-50', 60)]` | PASS | `bb2-list.png`, curl output in the ledger |
| BB4 | AC3 | negative | Trash `PKG-BOX-50` (API), list again; restore; list again | Not listed in Trash; listed again with the same total after restore | `[]`, then `[('PKG-BOX-50', 60)]` | PASS | curl output in the ledger |
| BB5 | AC5 | main | Inactive. Preview `SKU,QTY` / `PKG-BOX-50,50` for 2026-09 on ALL; execute | Preview row `write`; worker writes 50 | Preview `('PKG-BOX-50','write')`; execute 202; row `ALL/2026-09 = 50` | PASS | curl output in the ledger |
| BB6 | AC6 | negative | Inactive. API save for 2026-11 | 400 `PERIOD_NOT_CLOSED` | 400 `PERIOD_NOT_CLOSED` | PASS | `api-checks-inactive.txt` |
| BB7 | AC7 | negative | Active. API save, lock, unlock, import preview, import execute for RM | Each 409 `RM_ISSUANCE_DISABLED`; no row change | All five 409 `RM_ISSUANCE_DISABLED`; rows unchanged | PASS | `api-checks-active.txt` |
| BB8 | AC7 | boundary | Active. API save for 2026-11 (also a period error) | 409 first (mode wins over the period check) | 409 `RM_ISSUANCE_DISABLED` | PASS | `api-checks-active.txt` |
| BB9 | AC7 | state | Inactive. Open Catat for `OTH-TAPE`, fill OFFLINE 5; switch FG Forecast active in the database; Simpan | Toast "RM Issuance nonaktif karena FG Forecast aktif"; page turns into the info page; no row | Toast and info page shown; 0 rows for `OTH-TAPE` | PASS | `bb7-ui-409-toast.png` |
| BB10 | AC8 | main | Active. API list, rekap, picker, report CSV | 200 each | 200 each | PASS | `api-checks-active.txt` |
| BB11 | AC9 | state | Queue an RM import while inactive, turn FG Forecast active before the worker runs | Job fails once with `failed_code` `RM_ISSUANCE_DISABLED`, no retry, no row | Not reproducible by hand (the local worker picks the job in milliseconds). Proven by `import.worker.test.ts` → "a real worker runs the job once: failed with failed_code and the mode reason, no retry, no row" | PASS (test) | test run in the ledger (backend-verify 9239 pass) |
| BB12 | AC10 | main | Active. API FG save `QA-FG-30` OFFLINE 7 for 2026-10 | 200 | 200; row `QA-FG-30/OFFLINE = 7` | PASS | `api-checks-active.txt` |
| BB13 | AC11 | main | Active. Open the navigation → Issuance | No "Raw Material"; "Finish Goods" stays | Finish Goods, Finished Good (Lama), Channel; no Raw Material, no Raw Material (Lama) | PASS | `bb11-sidebar-active.png` |
| BB14 | AC11 | state | Inactive again through Forecast Settings save; open the navigation without a reload | Raw Material entries back | Raw Material (`/item/issuance/rm`) and Raw Material (Lama) shown | PASS | `bb11-sidebar-inactive.png` |
| BB15 | AC12 | main | Active. Open `/item/issuance/rm`, `/rekap`, `/import` by URL | Info text, no table, no button | "RM Issuance nonaktif karena FG Forecast aktif." on each, with the page title; no table, no action | PASS | `bb12-info.png`, `bb12-info-rekap.png`, `bb12-info-import.png` |
| BB16 | AC13 | main | Active. `/item/rm` → `OTH-TAPE` → Ubah Bahan Baku; change the name; Simpan | No Others checkbox; `is_others` stays true | No OTHERS control; DB `OTH-TAPE / LAKBAN COKLAT / t` | PASS | `bb13-form-no-others.png` |
| BB17 | AC14 | main | Active. Select a row in `/item/rm` and in `/item/fg` → Aksi | RM menu has no "Ubah Others"; FG menu keeps it | RM: Ubah Status. FG: Ubah Status, Ubah Others, Rencanakan Pembelian | PASS | `bb14-menu-rm.png`, `bb14-menu-fg.png` |
| BB18 | AC15 | main | Inactive. Edit form of `OTH-TAPE` | Others checkbox shown | checkbox "OTHERS" checked | PASS | `bb15-form-others-inactive.png` |
| BB19 | AC16 | main | Active. Struktur Organisasi → Purchasing · Staff (role holds `item:rm-issuance:write`) → Atur hak akses | No `Item — RM Issuance` scope | Scope list has Item — FG Issuance, no Item — RM Issuance and no Inventory — RM Issuance | PASS | `bb16-role-editor-active.png` |
| BB20 | AC16 | state | Inactive again; open the same editor | Scope shown as granted | "Item — RM Issuance 1/5" and "Inventory — RM Issuance 0/5" | PASS | `bb16-role-editor-inactive.png` |
| BB21 | AC17 | negative | Active. API role update without `item:rm-issuance:write` and with `item:rm-issuance:lock` | Role keeps write, gets no lock | PUT 200; after: `item:rm-issuance:write` only | PASS | `role-check-active.txt` |
| BB22 | AC7 | permission | Token without `item:rm-issuance:*`, no token | 403 and 401 | Not repeated by hand: route keys unchanged by this branch (code review i2); covered by `issuance.routes.test.ts` (S1b AC22) in the full suite | PASS (test) | backend-verify 9239 pass |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/item/issuance/issuance.service.ts:142`, `:220`; `issuance-report.shared.ts`; `import/import.service.ts`; template | RM `is_others` condition removed; the live and type filters stay | `issuance.service.test.ts` → "AC2 the list … shows an Others-off RM item", "the list ignores the Others flag"; `import.template.test.ts` → "lists every live RM item whatever its Others flag" | PASS | |
| WB2 | BR1 / AC3 | `issuance.service.ts:142` (`it.deleted_at IS NULL`) | Trash item excluded | `issuance.service.test.ts` → "AC3 an RM item in Trash … is not listed" | PASS | |
| WB3 | BR2 | `issuance.service.ts` save, `import/bulk/bulk.upsert.ts` | Others-off RM accepted; period, lock, channel rules still apply | `issuance.service.test.ts` → "AC4 a save succeeds whether Others is off or on"; `import.bulk.test.ts` → "BR2 / AC5: an RM batch writes an item with Others off and an item with Others on" | PASS | |
| WB4 | BR3 | `issuance.service.ts:346`, `:356`, `:414`, `:425`; `import/import.service.ts:109`, `:261`; `internal/rm-issuance-mode.shared.ts` | RM: plain pre-check first, `FOR SHARE` first statement; FG: no gate | `issuance-mode.service.test.ts` → "save answers 409 before the period check…", "lock and unlock answer 409…", "a missing settings row counts as active…", "AC10 FG save and FG lock are not affected"; `issuance-mode.routes.test.ts` → "AC7 …" (3 cases), "AB1 …" | PASS | mutation check in T8: 6 race tests red without `FOR SHARE` |
| WB5 | BR3 / AB2 | same | held-lock race per write path | `issuance-mode.service.test.ts` → "save: a settings UPDATE waits…", "lock: …", "unlock: …", "an FG save does not wait on the settings row" | PASS | plan r1 F1 |
| WB6 | BR3 worker | `import/queue/issuance-import.worker.ts:122`, `:146`, `:166`, `:179` | RM one transaction, gate first; mode error → `UnrecoverableError`; final handler writes `failed_code`; FG per batch | `import.worker.test.ts` → "a real worker runs the job once…", "all or nothing: the failed second batch leaves no row of the first batch", "a completed RM job writes the counts after the commit and keeps failed_code null", "the status shows only `processed` while the transaction runs", "an FG job is not affected by the mode" | PASS | measured 50,000 entries 1.77 s |
| WB7 | BR3 contract | `packages/shared/src/item/issuance/import/import.schema.ts:172` | `failed_code` default `null`; old stored status parses | `import.schema.test.ts` (T4, 29 tests) | PASS | |
| WB8 | BR3 web | `apps/web/src/features/item/issuance/use.issuance.ts`, `import/use.import.ts`, `features/auth/use.rm-issuance-disabled.ts` | 409 or `failed_code` → toast, flag false, `/me` refetch; FG untouched; session guard | `use.issuance.test.tsx`, `import/use.import.test.tsx` (14 new cases incl. "N6 …", "an FG status with failed_code leaves the flag alone") | PASS | |
| WB9 | BR4 | `features/item/issuance/components/issuance-list-page.tsx:21`, rekap and import pages; `components/layout/sidebar.config.ts` (`requiresRmIssuance`) | flag false → info page before any query; sidebar entry hidden | `issuance-rm-disabled.test.tsx` (10 cases); `sidebar.item-menu.test.tsx` → "AC11 …" (2 cases); `test/layout/sidebar.permissions.test.ts` | PASS | |
| WB10 | BR5 | `features/item/rm/components/rm-item-form-sheet.tsx`; `features/item/components/item-list-screen.tsx` | checkbox and RM "Ubah Others" only while the flag is true; save sends the loaded value while hidden | `rm-item-form.test.tsx` → "AC15 …", "AC13 …", "sends the loaded is_others when the flag turns false… (security F1)", "sends is_others false on create…"; `item-list.rm.test.tsx`, `item-list.fg.test.tsx` | PASS | |
| WB11 | BR6 | `apps/api/src/modules/application/rbac/role/role.service.ts:189-192`; `apps/web/src/features/rbac/role/permission-selection.ts:25-41` | two prefixes; active: stored kept, submitted dropped; inactive: full replace | `role.service.test.ts` → "AC17 …", "AB3 …", "both prefixes keep their stored keys in one save", "while FG Forecast is inactive, the save replaces…"; web `permission-selection.test.ts`, `permissions-dialog.test.tsx`, `use.permission-editor.test.tsx` | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be (with the contract lock) | `docs/reviews/2026-11-30-item-issuance-mode-be-security.md` | 0 (L1 fixed in `2f1b40ab4`; L2 accepted risk, measured 1.77 s) | PASS |
| fe | `docs/reviews/2026-11-30-item-issuance-mode-fe-security.md` | 0 (F1 fixed in `9a88bc794`) | PASS |

`bun run check:security` on `e5998dce5`: `security-quality: PASS (76 changed files, 2 security scope(s))`.

CODE review (another model family): `codex:gpt-6-luna` medium — fe r1 APPROVED (`docs/reviews/2026-11-30-item-issuance-mode-code-fe-r1.md`), be r1 APPROVED (`-code-be-r1.md`; two findings rejected with BR1 and flow.md:65), whole branch r1 APPROVED (`-code-branch-r1.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BB19 | Observation: the read-only "HAK AKSES" summary of the position sheet (behind the editor) still lists "Item — RM Issuance 1/5" while FG Forecast is active. BR6 and #609 BR4 cover the role editor only; RM Issuance (Inventory) behaves the same since #609. No write path. | FE | open — user decision (hide in the summary for both prefixes, or keep as #609) |

## Sign-off

- [x] Every BB and WB row is PASS (BB11 and BB22 by automated test).
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (agent), 2026-11-30. Black box sign-off (solo mode): pending (user).
