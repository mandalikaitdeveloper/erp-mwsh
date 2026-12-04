# QA: item stock S7c1 (item transfer, GOOD reservation)

Date: 2026-12-04 · Branch: `feature/item-stock-s7c-v2` · Plan: [2026-12-04-item-stock-s7c1](../plans/2026-12-04-item-stock-s7c1.md)
Modules: [item stock](../modules/warehouse/item-stock/README.md) (S7c1 rows), [transfer](../modules/warehouse/transfer/README.md), [supply](../modules/warehouse/supply/README.md) (BR2)
Head commit: `07981335c` (merge of the last code commit `b1408cb84`) · Team mode: team · QA holder: Mikael
Result: PASS · Sign-off: Mikael, 2026-12-04 (QA); the user confirms at the end stop

<!-- Head commit: the last code commit that QA tested. The report commit is always a later commit (L384). -->

Scope: plan `Execution Context` → QA scope. Black box AC12, AC14, AC33, AC99–AC111, AC122 (transfer part; the opname part is S7c2), AB9, AB25, AB27, AB28. White box BR11, BR12, BR30 (create closure), BR31, BR49–BR56, SOP 40–47, and the AppError codes of the changed service functions.

Runs 3 and 4 used the servers at `fa2f38f34`, a docs commit on top of the head commit `07981335c`, so the tested code is the head commit code. Every commit after `07981335c` changes only files under `docs/` (L384): `fa2f38f34` (records), `bf7430e1f` (`docs/modules/warehouse/item-stock/README.md`), `b5fd04b02` (`docs/reviews/2026-12-04-item-stock-s7c1-code-fe-qa-r1.md`), and the report commits (this report and the plan ledger). Check: `git diff --stat 07981335c..HEAD -- apps packages` is empty.

## Environment

- API: `http://localhost:3100` (with the BullMQ worker) · Web: `http://localhost:3101` (vite, proxy to the API) · Database: `flamboyan_s7cv2_qa` (a disposable QA database, never production)
- Accounts per role: account A = the QA holder's own account (super admin). Account B = `qa2.approver` (Developer, created in the QA database only) for the send and receipt approvals (separation of duties).
- Tools: the Orca built-in browser (current tab, split pane), run by the QA executor `claude:haiku`. `bun` API scripts with one saved check per Expected clause (L379). Read-only `psql` SELECTs for stock and movement counts.
- Evidence: `.design-board/qa/item-stock-s7c1/` (gitignored, local): `run2/`, `run3/`, `run4/` (`blackbox.md`, `browser.md`, `qa-api-results.json`, `qa-api.out`, `screenshots/`), and `whitebox.md`. The orchestrator opened the screenshots of runs 3 and 4 and checked each Expected clause on them.

## Black box

Run 1 was a setup run. Run 2 (code `0012ddc2e`) found BB11. Runs 3 and 4 ran on the head commit and closed the open rows of run 2. The table gives the final result per case. "Run" names the run of the evidence.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC110 | UI main | Open `/warehouse/item-stock/rm` (run 3 C1) | Rows load; GOOD group with Saldo, Dipesan, Tersedia; QA3-RM-A 10, 0, 10 | As expected; account menu shows A | PASS | run3 C1 screenshot |
| BB2 | AC110 | UI main | Open `/warehouse/item-stock/fg` (run 2 B3) | Rows load; no "Stok gagal dimuat" | As expected | PASS | run2 B3-01 |
| BB3 | AC14, decision o | UI main | New transfer: Jenis RM, asal Produksi, open Tujuan (run 3 C2) | Pusat SBY (FG type) offered as destination | Kandangan and Pusat SBY offered; draft TRF-202612-00020 saved, DIMINTA 6, DIPESAN 6 | PASS | run3 C2 screenshot. Run 2 BB11 FAIL fixed by T36 `bf778d091` |
| BB4 | AF-F1, decision l | UI main | New transfer: Jenis RM, open Asal (run 3 C8) | Pusat SBY (FG type) offered as source; QA3-RM-A shows "Tersedia: 6" | As expected; not saved | PASS | run3 C8 screenshot |
| BB5 | AC14, decision l | UI main | Edit supply of grm-prd; add Pusat SBY (run 2 B4) | FG Warehouses offered; save succeeds | Toast "Gudang yang dipasok disimpan." | PASS | run2 B4-01, B4-02 |
| BB6 | AC12 | UI main | A: Siapkan 6, Simpan dan Ajukan. B: Setujui, Kirim. B: Catat Penerimaan 6. A: Setujui penerimaan (run 3 C3–C6c) | Send approval waits for another user; after Send DIKIRIM 6, DIPESAN 0; recorder cannot approve the receipt; after approval SELESAI, DITERIMA 6, Pusat SBY 6 | As expected. Database: `COMPLETED`, received 6; Pusat SBY 6, Produksi 4, Dalam Perjalanan 0 | PASS | run3 C3–C6c screenshots; psql read |
| BB7 | AC12, AC110 | UI main | RM Daftar after Send (run 3 C5) | Produksi 4; Dalam Perjalanan 6; GOOD Tersedia does not count transit | PRODUKSI 4, DALAM PERJALANAN 6, GOOD SALDO 10, DIPESAN 0, TERSEDIA 4 | PASS | run3 C5 screenshot. Note 1 |
| BB8 | AC33, AC111 | UI main | Choose QA-FO-AAA in step Barang (run 2 B5) | Fixed "Good" label and "Tersedia: n" | "Good"; "Tersedia: 10" | PASS | run2 B5-03 |
| BB9 | AC101 | UI negative | Type 11 with Tersedia 10 (run 2 B5) | "Melebihi stok tersedia (Tersedia: 10)"; no save | As expected | PASS | run2 B5-03 |
| BB10 | AC101 | UI main | Type 4, Simpan Draf; read detail and Daftar (run 2 B5–B7) | Toast; DIPESAN 4; Daftar Dipesan, Tersedia | As expected | PASS | run2 B5-04, B7-01 |
| BB11 | BR54, AC108 | UI negative + main | Kurangi reservasi without Alasan; then 2 with a reason (run 2 B6) | "Alasan wajib diisi"; toast "Reservasi dikurangi"; history with actor and reason | As expected | PASS | run2 B6-01, B6-02 |
| BB12 | AC106 | UI main | Batalkan with reason; open Daftar (run 2 B8) | DIBATALKAN; Dipesan 0 | As expected | PASS | run2 B8-01, B8-02 |
| BB13 | AC99 | UI empty state | Open `/warehouse/transfer/new` (run 2 B5) | "Pilih jenis barang dan gudang asal dulu" | As expected | PASS | run2 B5-01 |
| BB14 | BR55, decision k | UI main | RM Daftar, no sort, search QA4 (run 4 B1) | Category A–Z, then name: QA4-RM-2, QA4-RM-1, QA4-RM-3; `sortBy=group` | As expected | PASS | run4 R4-B1 screenshot |
| BB15 | BR55, decision k | UI main | FG Daftar, no sort, search QA4 (run 4 B2) | Name groups A–Z, size descending: QA4-FG-3, QA4-FG-2, QA4-FG-1 | As expected; the two "QA4 Gor" rows are together | PASS | run4 R4-B2 screenshot |
| BB16 | BR55, decision k | UI main | Detail Gudang gfg-sby, tab Stok, search QA4 (run 4 B3) | Same order as BB15 | As expected | PASS | run4 R4-B3 screenshot |
| BB17 | ADR 0026, decision n | UI boundary | Open `/warehouse/gfg-sby?take=500`, tab Stok (run 3 C7) | Page loads; take 500 stays | As expected | PASS | run3 C7 screenshot |
| BB18 | AC101 | API main + negative | Draft 6; edit 8; edit 11; draft 3; draft 2 (run 2) | 201 6/4; 200 8/2; 400 `STOCK_INSUFFICIENT`, stays 8; 400, no T2; 201, Tersedia 0 | As expected | PASS | run2 API01–API05 |
| BB19 | AC102 | API negative | FG draft with a REJECT line, REJECT 3 at gfg-sby (run 3) | 422; REJECT stays 3; no Dipesan | 422 `VALIDATION_ERROR`; REJECT 3 before and after; Dipesan 0 | PASS | run3 R3-AC102 |
| BB20 | AC33 | API negative | RM draft with an FG item (run 2) | Refused; message names the item type | 400 "Item harus bertipe RM sesuai jenis dokumen" | PASS | run2 API10 |
| BB21 | AC99 | API negative | RM draft line with `item_slug` (run 2) | 422 | 422 `VALIDATION_ERROR` | PASS | run2 API09. Picker clause: BB4, BB8 |
| BB22 | AC14 | API main + negative | RM grm-prd → gfg-sby; RM grm-prd → gfg-cbb (no route) (run 2) | 201; 400 `STOCK_TRANSFER_ROUTE_INVALID` | As expected | PASS | run2 API11, API12 |
| BB23 | AC12 | API main | Full cycle 6 grm-prd → gfg-sby with A and B (run 3) | After Send grm-prd 4, transit 6 (Tersedia 0); after receipt transit 0, gfg-sby +6, `COMPLETED` | As expected | PASS | run3 R3-AC12 |
| BB24 | AC103, AB9 | API race | Two drafts of 6 at once, Tersedia 10 (run 2) | One 201, one refused; Dipesan 6 | 201 and 400 `STOCK_INSUFFICIENT`; Dipesan 6 | PASS | run2 API29 |
| BB25 | AC105 | API main | Draft 8; prepare 5; Send (run 3) | On hand 5, Dipesan 0, Tersedia 5; transit +5 | As expected | PASS | run3 R3-AC105 |
| BB26 | AC106 | API main + negative | Submit; cancel with reason; cancel again (run 2) | 200, Dipesan 0, on hand 10; second cancel 409 | As expected | PASS | run2 API20, API21 |
| BB27 | AC107 | API negative + main | FG GOOD 10, Dipesan 8: OUT 3; OUT 2; reject 1 (run 3) | OUT 3 400 `STOCK_INSUFFICIENT` (available 2); OUT 2 201; reject 1 refused; GOOD 8 | As expected | PASS | run3 R3-AC107 |
| BB28 | AC108 | API main + negative | Draft 8, prepare 5, reduce to 6 with reason (run 4); reduce below prepared; no reason (run 2) | Dipesan 6, requested 8, prepared 5; history entry 8 → 6 with actor and reason; 422 `RESERVATION_BELOW_PREPARED`; 422 | As expected | PASS | run4 R4-AC108; run2 API (BB35) |
| BB29 | AC109 | API main + negative | Lower to 0; submit; edit; cancel (run 2) | Dipesan 0; submit 409 `STOCK_TRANSFER_NOTHING_RESERVED`; edit and cancel allowed | As expected | PASS | run2 API22–API25 |
| BB30 | AC110 | API main | CSV, print, Ringkasan of the RM Daftar (run 3) | CSV and print carry Good, Good Dipesan, Good Tersedia, Good Kurang; Ringkasan loads | As expected; QA3-RM-A row matches the screen | PASS | run3 R3-AC110-CSV, -PRINT, -SUM |
| BB31 | ADR 0026 | API boundary | `GET /rm?take=500`, `take=501`, no take (run 3) | 200 take 500; 422; 200 take 25 | As expected | PASS | run3 R3-ADR26 |
| BB32 | AC111 | API main | Item options grm-prd RM (run 2) | GOOD Tersedia shown; no REJECT offered | good_qty 10, good_available_qty 4; no REJECT | PASS | run2 API31. Old-record clause: BB37 |
| BB33 | AC122 | API main | Read an item transfer line (run 4) | `item` present; no `item_slug`, `rm_id`, `fg_id` | As expected | PASS | run4 R4-AC122. Old stock clause: WB4 |
| BB34 | AB27 | API negative + replay | Prepare 9 of 8; reduce below prepared (run 3); Send twice with the same key (run 4) | 422 `PREPARED_ABOVE_RESERVED`; 422 `RESERVATION_BELOW_PREPARED`; replay posts nothing twice | As expected. Replay 200; grm-prd 6 and transit 5 unchanged; movement count stays 2 | PASS | run3 R3-AB27; run4 R4-AB27 |
| BB35 | AB25 | UI | Read Dipesan per item; lower with reason; history (run 2) | Dipesan visible; reduction with reason and actor | As expected (the accepted risk itself is not testable) | PASS | run2 B2, B6, B7 |
| BB36 | 401 | API permission | `GET /api/app/warehouse/transfer` with no token (run 2) | 401 | 401 `UNAUTHORIZED` | PASS | run2 API38 |
| BB37 | AC111 (old record), AC100, AC104, AB28, 403 | test (cited) | No live path in the QA database: a LEGACY document cannot be created any more (BR30), an old record with the same SKU needs old data, Kurang cannot occur through S7c1 writes, and a two-request race and a 403 key set are route-test cases | See the cited tests | Route and service tests on a real Postgres pass at `07981335c` (API 10904 pass): `transfer.legacy.service.test.ts` "AC100: a LEGACY document stays readable with its data unchanged (BR49, A30)"; `transfer.routes.test.ts` "AC100: the list and the detail show a LEGACY document and its lines unchanged (BR49, A30)"; `tab.test.ts` "AC104: Dipesan above on hand gives Tersedia 0 and Kurang 2"; `tab.test.ts` "AC104: HOLD 5 is never Tersedia"; `transfer.item-draft.service.test.ts` "shows GOOD Tersedia 2 and offers no REJECT, not the old 100"; `transfer.item-race.test.ts` "AB28: Cancel against a reduction releases once"; `transfer.routes.test.ts` "403 for a token with only the prepare key, and the reservation stays" | PASS | ledger `verify` row at `07981335c` |

Note 1. The run 3 spec asked for "Tersedia 0" per location for Dalam Perjalanan. The Daftar has no per-location Tersedia: the GOOD group sums the listed Warehouses (`ui.md` → S7c1 "Item stock Daftar"). Tersedia 4 = Produksi 4 + Dalam Perjalanan 0, so transit is not counted. The spec text was wrong, not the screen.

Note 2. Out of scope, seen in run 3 C4: the transfer detail shows "Selisih 6" and "Selesaikan Selisih" while the goods are in transit. This is the behavior from before S7c1 (`transfer-detail-sections.tsx:71-72`, free difference = sent − received − returned − lost; transfer `ui.md` "Selesaikan Selisih (free difference above 0)").

## White box

36 rows from BR11, BR12, BR30 (create closure), BR31, BR49–BR56, SOP 40–47, and the AppError codes. The full table with code locations and verbatim test titles is `.design-board/qa/item-stock-s7c1/whitebox.md` (read at `9ef4c9cba`). Summary at the head commit:

| ID | BR / SOP | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1–WB11 | BR11, BR12, BR30, BR31, BR49, BR50, BR51, BR52 (cancel, Send) | `transfer.service.ts` (create, edit, send), `internal/transfer-item.shared.ts`, `stock-read.shared.ts` | ITEM vs LEGACY; within vs above Tersedia; edit delta; formula sides | `transfer.item-draft.service.test.ts`, `transfer.item-lifecycle.service.test.ts`, `transfer.legacy.service.test.ts`, `item-stock-s7c1.migration.test.ts`, `stock.summary.test.ts` (titles in whitebox.md) | PASS | |
| WB12 | BR52 (never expires) | `src/worker.ts` repeatable jobs | No job releases a reservation | `transfer.item-invariants.test.ts` → "every repeatable job that worker.ts registers is classified as touching item stock or not"; "a draft 400 days old keeps its Dipesan after every repeatable job of item stock and transfers has run" | PASS | Was FAIL (Q3); test added in `d484f8b5b` |
| WB13–WB20 | BR53–BR56, SOP 40, SOP 41 | `item-stock-ledger.ts`, `transfer.service.ts` (reduction), `stock-report` | Bounds, permission, scope, log, report columns | `stock.adjust.test.ts`, `transfer.reduction.service.test.ts`, `transfer.routes.test.ts`, `stock.report.test.ts`, `item-stock-ledger.test.ts` (titles in whitebox.md) | PASS | |
| WB21 | SOP 42 | create, edit, cancel, Send, no expiry job | All five sides | Create to Send: whitebox.md; no expiry job: the WB12 tests | PASS | Was FAIL (Q3) |
| WB22, WB23 | SOP 43, SOP 44 | LEGACY actions; body limit | Old path kept; 413 before the schema | `transfer.legacy.service.test.ts`, `transfer.routes.test.ts` | PASS | |
| WB24 | SOP 45 (lock order) | `internal/transfer-item.shared.ts` (Warehouse lock, then item lock, then balances) | Order transfer → Warehouses → items → balances, never back | `transfer.item-invariants.test.ts` → "Send of an ITEM document takes the four levels in that order and never goes back to an earlier level"; "Cancel of an ITEM document takes the four levels in that order and never goes back to an earlier level" | PASS | Was FAIL (Q2); test added in `d484f8b5b` |
| WB25, WB26 | SOP 46, SOP 47 | Ringkasan past range; item Trash guard | null Tersedia; 409 | `stock.summary.test.ts`, `item-stock-delete-guard.test.ts` | PASS | |
| WB27–WB36 | AppError codes | `STOCK_INSUFFICIENT`, `NOTHING_RESERVED`, `PREPARED_ABOVE_RESERVED`, `RESERVATION_BELOW_PREPARED`, `DOMAIN_INVALID`, `STATE_INVALID`, `STALE_VERSION`, `IDEMPOTENCY_CONFLICT`, `ITEM_HAS_ACTIVE_TRANSFER`, `SCOPE_FORBIDDEN` | Thrown path and the other side | Titles in whitebox.md | PASS | |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-12-04-item-stock-s7c1-be-security.md` | 0 (F1–F5 fixed; F5 medium in `69b271d52`) | PASS |
| fe | `docs/reviews/2026-12-04-item-stock-s7c1-fe-security.md` | 0 open. Q1 (FS12 on the other transfer actions) is an accepted risk of the user, decision (m) | PASS |

`check:security` at `07981335c`: PASS (141 files, 2 scopes), ledger `verify` row.

CODE review (another model family):
- be: `codex:gpt-6-luna` high, rounds r1, r2, adr26 r1, verdict APPROVED (`docs/reviews/2026-12-04-item-stock-s7c1-code-be-r1.md`, `-code-be-r2.md`, `-code-adr26-r1.md`).
- fe: `claude:claude-opus-5-5` medium, rounds r1, r2, adr26 r1 and r2, QA delta r1, verdict APPROVED (`-code-fe-r1.md`, `-code-fe-r2.md`, `-code-adr26-r1.md`, `-code-fe-qa-r1.md`).
- Whole branch: r1 APPROVED at `b91d21b0c` (`-code-branch-r1.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | high | fe security, FS10 and FS12 | The idempotency outcome layer covers create, edit, and reservation reduction only. Prepare, request-send, and the other transfer actions keep backlog row B5 of `docs/plans/2026-11-25-mutation-outcome-states.md`. A lost answer can lead the user to repeat an action | FE | accepted risk: user decision (m), 2026-12-04, recorded in the plan `Execution Context` |
| Q2 | low | WB24 (SOP 45) | No test asserted the lock order | BE | fixed in `d484f8b5b` |
| Q3 | low | WB12, WB21 (BR52, SOP 42) | No test for "a reservation never expires" | BE | fixed in `d484f8b5b` |
| Q4 | low | README BR11, BR12 | Stale code line references | ARC | fixed in `bf7430e1f` |
| Q5 | low | `9ef4c9cba` | Code commit after the branch CODE review, without a record | QA | closed: CODE delta review APPROVED (`-code-fe-qa-r1.md`) |
| Q6 | info | WB20 (SOP 41) | SOP 41 named the ledger as the only writer of `reserved_qty`; the line `reserved_qty` is written by the transfer service | ARC | fixed in `bf7430e1f` |
| Q7 | medium | run 2 BB11 | RM item destination list hid FG-type Warehouses (AC14) | FE | fixed in `bf778d091` (T36); source list in `b1408cb84` (AF-F1) |
| Q8 | medium | baseline O7 web | FD05 `fetchQuery` in two transfer components; flaky retry test | FE | fixed in `9ef4c9cba` |
| Q9 | medium | run 3 login (QA process) | The QA executor clicked "Tampilkan password"; account A's password appeared in the local agent transcript. No evidence file holds it; the transcript copy is redacted. The value is the development seed password that the tracked legacy plan `docs/superpowers/plans/2026-10-16-rbac-org-structure.md:1826` already holds (pre-existing, outside this branch) | QA | closed for the evidence; the user decides the rotation of that seed password wherever an account still uses it. Run 4 spec adds a login safety rule |

Run 2 BB7 (QA-GOR-30 "GOOD 10") is not a finding: run 1 created the item but never posted stock for it (`qa-api.out` run 1 has no FG adjust). The expectation was wrong.

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open. (Q1 is an accepted risk by the user, decision (m).)
- [x] No password, token, cookie, or reset link appears in the evidence. (Checked with `grep -F` of both QA passwords over `.design-board/qa/item-stock-s7c1/`: 0 files. Over `docs/`: only the pre-existing legacy plan of Q9.)

QA sign-off: Mikael, 2026-12-04. Black box sign-off: the user at the end stop.
