# QA: Item issuance (S1b)

Date: 2026-11-28 · Branch: `feature/item-issuance` · Plan: [2026-11-27-item-issuance](../plans/2026-11-27-item-issuance.md)
Modules: [item issuance](../modules/item/issuance/README.md)
Head commit: see the commit that adds this file (code head e21897468, merged) · Team mode: solo · QA holder: developer (orchestrator session claude:opus)
Result: PENDING (user black box sign-off; solo only) · Sign-off: pending

## Environment

- API: `http://localhost:3000` (`apps/api` of this worktree, with the BullMQ worker) · Web: `http://localhost:3001` (Vite dev of this worktree) · Database: `flamboyan_iss_contract` (worktree development database, seeded with `SEED_TARGET_DB`; never production)
- Accounts per role: developer role (seed developer account); the permission cases use minted tokens in the route tests
- Tools: Orca built-in browser (split pane), curl against the API, Codex reviewers for CODE review
- Data: seed 24 FG, 1,034 FG issuance rows (periods to 2026-09), 8 channels including the seeded `ALL` "Semua Channel"; 24 FG items created by the item import from the FG codes (BR3)
- Evidence folder: `.design-board/qa/item-issuance/` (screenshots, the current and the item rekap CSV of 2026-09)

## Black box

`live` = run in the browser or with curl on 2026-11-28. Other rows name the automated test that runs the case.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main, live | Catat A10M-GOR, Oktober 2026, B2B 12, ONLINE 5, Simpan | Toast; list total 17; B2B later 20 makes 25 | Toast "Issuance A10M-GOR Oktober 2026 disimpan"; DB B2B 12, ONLINE 5; list OKT/26 17; after unlock B2B 20 → 25 | PASS | `ac1-catat.png`, `ac10-lock-panel-qf1.png` (list behind the panel) |
| BB2 | AC2 | negative | FG save with an RM item id | refused, nothing stored | 404, no record | PASS | `issuance.service.test.ts` → "an FG save for an RM item answers 404 and writes nothing, and the reverse" |
| BB3 | AC3 | negative/boundary | RM item Others off, then on | refused, then saved | refused, then saved | PASS | `issuance.service.test.ts` → "an RM item with Others off is refused, …" |
| BB4 | AC4 | main | FG item DISCONTINUE, save | saved | saved | PASS | `issuance.service.test.ts` → "an FG item in status DISCONTINUE takes a save" |
| BB5 | AC5 | main | trash and restore an item with issuance | hidden, then same quantities | as expected; live: A10M-GOR trashed and restored | PASS | `issuance.service.test.ts` → "a trashed item leaves the lists …"; live restore 200 |
| BB6 | AC6 | negative, live | PUT for 2026-11 | 400 PERIOD_NOT_CLOSED | 400 | PASS | curl 2026-11-28; `issuance.service.test.ts` → "the current month is refused …" |
| BB7 | AC7 | boundary, live | Catat FG B2B 1.5, Simpan | field error | "Qty harus bilangan bulat", nothing saved; RM 1.25 accepted, 1.255 refused in tests | PASS | live read; `issuance.service.test.ts` → "the contract refuses an FG 1.5, accepts an RM 1.25, …" |
| BB8 | AC8 | negative | save on an inactive channel | 400 CHANNEL_INACTIVE | as expected | PASS | `issuance.service.test.ts` → "an inactive channel answers CHANNEL_INACTIVE …" |
| BB9 | AC9 | negative | delete a channel used by item issuance | 409 CHANNEL_HAS_ISSUANCES | as expected | PASS | `issuance.routes.test.ts` → "AC9 answers 409 CHANNEL_HAS_ISSUANCES …" |
| BB10 | AC10 | main/negative, live | lock A10M-GOR Oktober 2026 (all channels) from the row menu; open Catat; PUT B2B 20; unlock B2B; PUT again | rows read-only "Terkunci"; 409; then 200 | TERKUNCI rows `readOnly`; 409 ISSUANCE_LOCKED "Data pengeluaran periode 10/2026 sudah terkunci"; unlock affected 1; then 200 | PASS | `ac10-catat-locked.png`, `ac10-lock-panel-qf1.png`; curl excerpts |
| BB11 | AC11 | main | single file `SKU,QTY` with a channel | record written | as expected | PASS | `import.routes.test.ts` → "AC11 / AC12 single mode …" |
| BB12 | AC12 | main | multi file for RM | one record per channel column | as expected | PASS | `import.routes.test.ts` → "multi mode writes one record per channel column" |
| BB13 | AC13 | negative | header `CODE,QTY` | whole file refused | as expected | PASS | `import.routes.test.ts` → "AC13: the header CODE,QTY refuses the whole file" |
| BB14 | AC14 | negative | duplicate, other-type, unknown SKU rows | row errors | as expected | PASS | `import.routes.test.ts` → "AC14: duplicate, other-type, and unknown SKUs are row errors …" |
| BB15 | AC15 | negative | import over a locked record | kept, skipped with a warning | as expected | PASS | `import.routes.test.ts` → "AB3 / AC15: execute keeps a locked record …" |
| BB16 | AC16 | main, live | export the current FG rekap CSV of 2026-09 (`POST /api/app/inventory/issuance/fg/rekap/report/csv`), import it unedited into FG item issuance for September 2026 | no header error; item rekap equals the current rekap per SKU and channel | preview 75 write, 117 unchanged, 0 error; execute "75 ditulis, 117 tanpa perubahan, 0 gagal"; 0 of 192 cells differ; total 36,012 = 36,012; the 6 all-zero SKUs have no record and so no row (values equal) | PASS | `ac16-import-preview.png`, `rekap-2026-09.png`, `old-fg-rekap-2026-09.csv`, `new-fg-rekap-2026-09.csv` |
| BB17 | AC16a | main, live | the same file holds the `ALL` column | accepted | accepted (`ALL` rows in the preview) | PASS | `ac16-import-preview.png`; `import.routes.test.ts` → "AC16a: ALL is a valid channel column …" |
| BB18 | AC16b | negative | file with an inactive channel column | whole file refused, names it | as expected | PASS | `import.routes.test.ts` → "AC16b: an inactive channel column refuses the whole file …" |
| BB19 | AC17 | main | RM rekap export, re-import | no error, no change | as expected | PASS | `import.routes.test.ts` → "AC17 import half …"; `issuance-report.test.ts` (rekap CSV) |
| BB20 | AC18 | main | search SKU part and name | matching rows only | as expected | PASS | `issuance.service.test.ts` → "the list and the rekap search match the SKU and the item name" |
| BB21 | AC19 | negative, live | trash A10M-GOR (has issuance), Hapus Permanen | 409, item stays | 409 ITEM_HAS_ISSUANCE "Item tidak dapat dihapus permanen karena masih memiliki data pengeluaran" | PASS | curl 2026-11-28; `item-trash-restrict.test.ts` |
| BB22 | AC20 | main, live | Sampah holds A10M-GOR (issuance) and KTB-GOR (none); Kosongkan Sampah | confirm text; one deleted, one stays, skipped line | confirm "Kosongkan Sampah? 2 produk di Sampah dihapus permanen. Produk yang punya data issuance tetap di Sampah. …"; result "1 produk dihapus permanen. 1 produk tetap di Sampah karena punya data issuance."; KTB-GOR gone, A10M-GOR in Trash | PASS | live read; `item-trash.test.ts` → "AC20 Clean Trash …" |
| BB23 | AC21 | main | retention on a 91-day Trash item with issuance | stays | as expected | PASS | `item-retention.test.ts` → "AC21 …" |
| BB24 | AC22 | permission | no token; RM-only token on FG list | 401; 403 | as expected | PASS | `issuance.routes.test.ts` → "AC22 …" (two tests) |
| BB25 | AC23 | permission | read+write without lock | 403 on lock; lock action hidden | as expected | PASS | `issuance.routes.test.ts` → "AC23 …"; web `issuance-list.test.tsx` |
| BB26 | AC24 | migration | role with old keys | gets exactly the matching new keys | as expected | PASS | `migration/item-issuance.test.ts` → "AC24 …" |
| BB27 | AC25 | main, live | sidebar group Issuance | new menus first, current menus "(Lama)" | "Finish Goods", "Raw Material", "Finished Good (Lama)", "Raw Material (Lama)", "Channel" with the expected URLs | PASS | `ac25-sidebar.png`; `sidebar.permissions.test.ts` |
| BB28 | AC26 | main | each action writes one log row | as expected | as expected | PASS | `issuance.routes.test.ts`, `issuance-report.test.ts`, `import.routes.test.ts` (log tests) |
| BB29 | AC27 | regression | full API suite | green, no change to current issuance code except the channel route keys | full suite green on 8b189a841 after the S18 fix (O7 baseline r2); `inventory/` diff = `channel.route.ts` key list only | PASS | plan ledger `O7 baseline r2`; `git diff origin/staging...HEAD -- apps/api/src/modules/application/inventory` |
| BB30 | AC28 | boundary | 30 items, 25 per page | page 2 holds 5 | as expected; live rekap shows "Menampilkan 1–18 dari 18" | PASS | `issuance.service.test.ts` → "with 30 items and 25 rows per page …"; `rekap-2026-09.png` |
| BB31 | – (T27) | visual, live | slice 1 item import page | visible file input; preview in DataTable | as expected | PASS | `t27-item-import-preview.png` |
| BB32 | – (states) | states | empty, no result, load failed on both tabs; Catat empty and load failed | own texts per ui.md | as expected | PASS | web `issuance-list.test.tsx`, `catat-page.test.tsx` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/prisma/migrations/20261128100000_item_issuance/migration.sql`; `item/issuance/issuance.service.ts:348` | unique key; upsert replaces | `migration/item-issuance.test.ts` → "BR1: a second row …"; service "a save changes only the sent channels" | PASS | |
| WB2 | BR2 | composite FK; `issuance.service.ts:348` (type filter) | FG vs RM both ways | migration "BR2: the composite FK refuses …"; service "an FG save for an RM item answers 404 …" | PASS | |
| WB3 | BR3 | `issuance.service.ts:50` (`eligibleClause`), save, import classify | live any status; RM Others on/off; Trash | service tests (Others, DISCONTINUE, Trash); import "BR3: …" | PASS | |
| WB4 | BR4 | `item/issuance/issuance-period.shared.ts` | closed vs open period on save, entry, lock, import | service "the current month is refused …", "entry and lock refuse an open period too"; import "a period after the latest closed period …" | PASS | copy of the inventory helper (DRY noted in CODE review, accepted) |
| WB5 | BR5 | contract `packages/shared/src/item/issuance/issuance.schema.ts`; DB CHECKs | FG whole, RM 2 decimals, negative | shared schema tests; migration CHECK tests; service DB-bypass test | PASS | QA QF3 fixed the RM display (`formatIssuanceQty`) |
| WB6 | BR6 | save and import channel checks; `bulk.upsert.ts:36` channel `FOR SHARE` | inactive, unknown, deactivated during a batch | service CHANNEL_INACTIVE test; `import.bulk.test.ts` D14 / BR6 tests | PASS | |
| WB7 | BR7 | `issuance.service.ts:415` (lock); upsert `WHERE locked_at IS NULL` | lock all, one channel, 0 rows; locked save 409 | service lock tests; "a parallel lock and save …" | PASS | |
| WB8 | BR8 | `import/import.service.ts:97` (header modes, period and channel at preview) | single, multi, `ALL`, CODE/BARCODE refused, channel rules | import header tests (AC13, AC16a, AC16b, single and multi channel rules) | PASS | |
| WB9 | BR9 | `import.service.ts:97`, `bulk.upsert.ts:36` | row errors; locked skip; zero no-op | import tests (AC14, AC15, zero) | PASS | |
| WB10 | BR10 | web `features/item/issuance/` | tabs, Catat, lock, import, export, print | web `issuance-list.test.tsx`, `catat-page.test.tsx`, `import.test.tsx` | PASS | |
| WB11 | BR11 | `issuance-report.shared.ts:338` (rekap CSV) | default columns SKU plus active codes | `issuance-report.test.ts` default file tests | PASS | |
| WB12 | BR12 | `issuance.service.ts:51` (`searchClause`) | SKU and name; literal `%` | service search tests | PASS | |
| WB13 | BR13 | `item/shared/item-trash.shared.ts:15,67,98`; `retention/item-retention.service.ts:22` | 409 by SQLSTATE; Clean Trash locks and `skipped`; retention NOT EXISTS | `item-trash-restrict.test.ts`; `item-trash.test.ts` AC20 and race tests; `item-retention.test.ts` AC21 | PASS | |
| WB14 | BR14 | `item/issuance/issuance.route.ts`; `import/import.route.ts`; `inventory/issuance/channel/channel.route.ts` | key per type and action | `issuance.routes.test.ts`, `import.routes.test.ts` 401/403 tests | PASS | channel lookup takes read, write, import keys (CODE review branch r1 w1 F1) |
| WB15 | BR15 | migration grant statements | ten pairs | migration "AC24 …" | PASS | |
| WB16 | BR16 | web `components/layout/sidebar.config.ts` | order, labels, keys | `sidebar.permissions.test.ts`, `sidebar.item-menu.test.tsx` | PASS | |
| WB17 | BR17 | `issuance.controller.ts`, `import/import.controller.ts` | one log row per action | log tests in the three route suites | PASS | |
| WB18 | BR18 | `inventory/` diff | only the channel route key list changes | full API suite green; diff check | PASS | |
| WB19 | BR19 | SOP | rollout note | – (SOP, docs/modules/item/issuance/README.md BR19) | PASS | no code |
| WB20 | BR20 | web list routes | paged 25 per page, ADR 0013 window | `issuance.service.test.ts` paging tests; web route tests | PASS | |
| WB21 | S15 | `issuance-report.shared.ts:34` (`clientIpIdentity`), report limiters | per account and per IP | `issuance-report-limiter.test.ts` | PASS | NODE_ENV=test skips the limiter (L190); 429 not run live |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-27-item-issuance-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2026-11-27-item-issuance-fe-security.md` | 0 | PASS |

`check:security` on the merged branch: PASS (base = merge base with `origin/staging`, 150 files, 2 scopes).
CODE review (another model family): `codex:gpt-6-luna` (medium). Track fe r2 APPROVED, track be r3 APPROVED, whole branch r2 APPROVED, T27 APPROVED, QA fixes r2 APPROVED. Records: `docs/reviews/2026-11-27-item-issuance-code-{fe,be,branch}-r1.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| QF1 | medium | BB10 (live) | The "Semua Channel" option used the value "ALL", the code of a real channel; duplicate option text, React duplicate keys, channel ALL not lockable or filterable alone | FE | fixed in 4a597633a, 0ff29b9be (prefixed option values); live re-check PASS |
| QF1b | low | live re-check | Two options labeled "Semua Channel" (the option and the real channel named "Semua Channel") | FE | fixed in 0ff29b9be (labels "<code> — <name>"); live re-check PASS |
| QF3 | medium | code read during BB7 | RM quantities rendered with 0 fraction digits (1.25 → "1") in list, rekap, Catat total | FE | fixed in c59f25b23, test e21897468 |
| QF2 | low | BB16 (live) | The month picker popover stays open after a pick | FE | open — pre-existing behavior of the shared `components/ui/form/month-picker.tsx` (used by other screens); user decision asked |
| QF4 | info | BB31 (live) | The file input shows "No file chosen" after the preview loads | FE | accepted: the preview shows the file result; no data effect |
| QF5 | info | AC16 (live) | The item rekap shows 18 SKUs, the current rekap 24: six SKUs hold only zeros and have no item record | – | as designed (a 0 over no record is unchanged, api.md); values equal |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: developer (orchestrator session), 2026-11-28. Black box sign-off (solo mode): pending (user, end stop).
