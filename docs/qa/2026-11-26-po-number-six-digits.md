# QA: PO and receipt number with six digits

Date: 2026-11-26 · Branch: `feature/po-number-six-digits` · Plan: [2026-11-26-po-number-six-digits](../plans/2026-11-26-po-number-six-digits.md)
Modules: [purchase/po-number-six-digits](../modules/purchase/po-number-six-digits/README.md)
Head commit: `dcafd113d` (code) · Team mode: solo · QA holder: Mikael Aditya N (agent session claude-opus-5-5)
Result: PASS · Sign-off: Mikael Aditya N, 2026-11-26

## Environment

- API: in-process Hono app through `app.request(...)` in the route tests; no dev server was started · Web: Vitest
  (`test:logic`, `test:ui`, jsdom) · Database: `flamboyan_po6_contract_test` and `flamboyan_po6_be_test`, parallel
  clones `<name>_w1..wN` (never the production database)
- Accounts per role: test tokens from `encryptAccess` (system actor, category `amend` holder, category `read` only,
  other category key); no password
- Tools: `bun test` (API, shared), Vitest (web), Postgres 14+ and Redis on `127.0.0.1:6391` and `:6380`
- Black box BB1–BB27 runs through the public HTTP routes and the rendered components in tests. Live browser QA
  (BB28–BB32, user yes at the end stop): API and web from this worktree on `localhost:3000`/`3001`, database
  `flamboyan_po6_qa` (a clone of the development database with the branch migrations), account `qa.po6@erp.local`
  (role `staff-purchase`, created only in the clone), Orca browser split pane

## Black box

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Approve a PO dated in a month without a sequence row | `PO-YYYYMM-000001`, 16 characters | As expected | PASS | `po.date-rule.test.ts` → "AC1: approve of an October-dated draft gives its six-digit number and its registry row" |
| BB2 | AC2 | boundary | Month with last number `PO-202611-0123` (`next_value` 124); approve | `PO-202611-000124` | As expected | PASS | `po.date-rule.test.ts` → "AC2: the sequence continues across the width change: 202611 next_value 124 gives PO-202611-000124" |
| BB3 | AC3 | main | Amend an ORDERED PO to another month without a manual number | Six-digit number of that month | As expected | PASS | `amend.number.test.ts` → "six-digit AC3: an amend to another month without a manual number takes the six-digit number of that month" |
| BB4 | AC4 | main | Post a Purchase receipt in a month without a RCV row | `RCV-202612-000001`, 17 characters | As expected | PASS | `incoming.receive.test.ts` → "AC4: no sequence row of 202612 gives RCV-202612-000001 (17 characters)" |
| BB5 | AC5 | boundary | PO `next_value` 999999; approve | `PO-YYYYMM-999999` | As expected | PASS | `po.service.test.ts` → "uses 999999 as the last number of the month" |
| BB6 | AC6 | negative | PO `next_value` 1000000; approve and flag-off submit | 409 "Nomor dokumen bulan ini sudah melebihi batas (999999)"; PO unchanged | As expected | PASS | `po.service.test.ts` → "returns 409 with the cap message when the monthly sequence passes 999999"; `po.decision.routes.test.ts` → "409 CONFLICT with the cap message when the monthly PO number passes 999999 (flag off)"; "409 CONFLICT with the cap message when the monthly PO number passes 999999" (both flag states) |
| BB7 | AC7 | boundary | RCV `next_value` 999999; post a receipt | `RCV-YYYYMM-999999` | As expected | PASS | `incoming.receive.test.ts` → "AC7: RCV next_value 999999 gives RCV-YYYYMM-999999, the last number under the six-digit cap" |
| BB8 | AC7 | negative | RCV `next_value` 1000000; post a receipt | 409 `PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED`; no receipt | As expected | PASS | `incoming.receive.test.ts` → "AC7: RCV next_value 1000000 gives 409 PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED and creates no receipt" |
| BB9 | AC8 | main | Open the detail of a RECEIVED PO `PO-202610-0050` with receipt `RCV-202610-0007`; integration lookup by the old number | 200, numbers as stored | As expected | PASS | `po.routes.test.ts` → "detail returns an old 4-digit PO number and its receipt number as stored (AC8)"; `integration/purchase-order.routes.test.ts` (existing retired and current lookups) |
| BB10 | AC9 | main | Open the history of a PO with an amend audit 4-digit → 6-digit | 200; both numbers shown; response parses with the shared schema | As expected | PASS | `po.routes.test.ts` → "PO history shows an amend audit with a 4-digit before and a 6-digit after (AC9)" |
| BB11 | AC10 | main | Amend with manual `PO-202611-000200` (`next_value` 125) | Number saved; `next_value` ≥ 201 | As expected | PASS | `amend.number.routes.test.ts` → "six-digit AC10: a six-digit manual number is saved and the month sequence moves at least above it" |
| BB12 | AC11 | negative | Amend with manual `PO-202611-0200` | 400 `VALIDATION_ERROR` on `po_number` "Format nomor PO: PO-YYYYMM-NNNNNN" | As expected | PASS | `amend.number.routes.test.ts` → "six-digit AC11: a short manual number is 400 VALIDATION_ERROR on po_number and changes nothing"; `amend.schema.test.ts` → "AC11: rejects a four-digit manual number" |
| BB13 | AC12 | boundary | Manual `PO-202611-000000` and `PO-202611-1000000` | 400 on `po_number`, same message | As expected | PASS | `po-date-rule.test.ts` and `amend.schema.test.ts` → "AC12: gives each row the master pair when the charges changed"; "AC12: rejects an all-zero and a seven-digit sequence"; "AC12: rejects an all-zero and a seven-digit sequence with the same message" |
| BB14 | AC13 | negative (UI) | In "Ubah PO", toggle "Isi nomor manual", type "", "1", or "1234", save | Field error "Isi 6 digit nomor PO"; no request | As expected | PASS | `amend-po-number.test.tsx` → "the manual toggle with %j digits shows Isi 6 digit nomor PO on the field and sends nothing" |
| BB15 | AC13 | boundary (UI) | Type `12a34b5678` into the manual input | Input keeps `123456`; `maxLength` 6; label "Enam digit nomor PO" | As expected | PASS | `amend-po-number.test.tsx` → "the manual number input keeps six digits, drops non-digits and stops at six characters" |
| BB16 | AC14 | main | Amend own `PO-202611-0123` to `PO-202611-000123`; integration lookup of `PO-202611-0123` | 200; old number retired; lookup returns the PO | As expected | PASS | `integration/purchase-order.routes.test.ts` → "the amend retires PO-202611-0123 and the old number still returns the PO" |
| BB17 | AC15 | negative | Amend a RECEIVED PO with manual `PO-202610-000050` | 422 on `po_number` with the blocked text; number unchanged | As expected | PASS | `amend.number.routes.test.ts` → "six-digit AC15: a RECEIVED PO refuses the six-digit number with 422 and keeps its four-digit number" |
| BB18 | AC16 | negative | PO A holds `PO-202611-0123`; PO B asks `PO-202611-000123` | 409 "Nomor PO sudah dipakai" | As expected | PASS | `amend.number.routes.test.ts` → "six-digit AC16: a six-digit number equal to another PO's current four-digit number is 409" |
| BB19 | AC17 | negative | PO A retired `PO-202611-0124`; PO B asks `PO-202611-000124` | 409 "Nomor PO sudah dipakai" | As expected | PASS | `amend.number.routes.test.ts` → "six-digit AC17: a six-digit number equal to another PO's retired four-digit number is 409" |
| BB20 | AC18 | main | Sort the PO list by PO number with `0123`, `000124`, `000050`, `PO-202610-0999` | `PO-202610-0999`, `000050`, `0123`, `000124` (desc reversed) | As expected, Prisma and search paths | PASS | `po.service.test.ts` → "orders a mixed-width PO number by month, then by sequence value (AC18)", "orders the search path by the same mixed-width key (AC18)" |
| BB21 | AC19 | main | Flag-off submit of the first PO of `202612` | ORDERED `PO-202612-000001` | As expected | PASS | `po.flag-off-publish.test.ts` → "AC19: a date change inside the same month keeps the number and touches no sequence"; "AC19: the first flag-off submit of 202612 gives ORDERED with PO-202612-000001" |
| BB22 | AC20 | main | Reverse a receipt after `RCV-202612-000001` | `RCV-202612-000002` | As expected | PASS | `receipt.service.test.ts` → "AC20: a manual number is saved and the month sequence moves above it"; "AC20: a reversal in 202612 after RCV-202612-000001 gives RCV-202612-000002" |
| BB23 | AB1 | race | Two parallel amends of one value in two widths; two parallel SQL inserts | One success, one 409 (or 23505 in SQL) | As expected | PASS | `amend.number.test.ts` → "six-digit AB1: two parallel amends of one sequence value in the two widths give one success and one 409"; migration test "AB1 equivalent number race" |
| BB24 | AB2 | negative | 4-digit manual number by the API, past the form | 400 on `po_number`; no change | As expected | PASS | `amend.number.routes.test.ts` → "six-digit AB2: a four-digit manual number is 400 VALIDATION_ERROR on po_number and changes nothing" |
| BB25 | AB3 | boundary | Manual `PO-YYYYMM-999999`, then an automatic number of that month | Saved; next automatic 409 at the cap | As expected | PASS | `amend.number.test.ts` → "six-digit AB3: a far-ahead manual number pushes the sequence to the cap and the next approval gets 409" |
| BB26 | AB4 | permission | Integration client without the FRAGRANCE scope asks a retired number | 404 | As expected (unchanged route) | PASS | `integration/purchase-order.routes.test.ts` → retired-number scope cases (AC23 of po-number-edit) |
| BB27 | – | permission | Amend without a session; with a key of another category | 401; 403 | As expected (unchanged route) | PASS | `amend.number.routes.test.ts` → existing 401 and 403 cases |
| BB28 | AC13 | live (browser) | Account `qa.po6@erp.local` (role `staff-purchase`); PO `PO-202610-0011` → Ubah PO → "Isi nomor manual" → type `1234` → Simpan | Field error "Isi 6 digit nomor PO"; no PATCH | As expected; API log shows no PATCH | PASS | `.design-board/qa/po-number-six-digits/02-four-digits-refused.png` |
| BB29 | AC16 | live (browser) | Same sheet, type `000012` (`PO-202610-0012` belongs to another PO) → Simpan | 409 "Nomor PO sudah dipakai" on the field | PATCH 409; field error shown | PASS | `03-equivalent-taken-409.png` |
| BB30 | AC14 | live (browser) | Same sheet, type `000011` → Simpan | 200; title `PO-202610-000011`; "Nomor lama: PO-202610-0011" | As expected; registry: old number retired | PASS | `04-own-number-six-digits.png` |
| BB31 | AB4 | live (browser) | List "Semua", search `PO-202610`, sort Nomor PO ascending, account without the fragrance key | Fragrance POs `PO-202610-0001`…`0010` hidden | Only `PO-202610-000011`, `PO-202610-0012` shown | PASS | `05-list-sort-numeric.png` |
| BB32 | AC21 | live (browser) | PO `POI20261003001` (legacy, ORDERED) → Ubah PO → manual `000013` → Simpan; then open the detail | 200; detail readable | Before the fix: PATCH 500 with the change saved, detail GET 500 (Q2). After `dcafd113d` (API restarted): the same PO detail GET 200, title `PO-202610-000013`, "Nomor lama: POI20261003001" | PASS (after fix) | `06-legacy-detail-after-fix.png` |
| BB33 | AC21 | live (browser) | PO `POI20261003002` (legacy) → Ubah PO → type `1234` (summary), then `000014` → Simpan | Summary `POI20261003002 → PO-202610-…` at 4 digits (Q3); PATCH 200; title `PO-202610-000014`; "Nomor lama: POI20261003002" | As expected | PASS | `07-legacy-amend-ok.png` |
| BB34 | AC3 | live (API, then browser) | PO `POI20261003003`: amend `po_date` 2026-11-05 without a manual number (November `next_value` 16) | Automatic six-digit number of November | `PO-202611-000016`; detail shows "Nomor lama: POI20261003003" | PASS | `08-automatic-six-digits.png` |
| BB35 | AC18 | live (browser) | List "Semua", search `PO-202610`, sort Nomor PO ascending | `PO-202610-000011`, `PO-202610-0012`, `PO-202610-000013`, `PO-202610-000014` (text order would put `0012` last) | As expected | PASS | `09-list-sort-numeric.png` |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1, BR2 | `apps/api/src/modules/application/purchase/internal/purchase-document-number.shared.ts:20` | PO and RECEIPT prefix, pad 6 | BB1, BB4, BB21, BB22 tests | PASS | One formatter; no import cycle (A03) |
| WB2 | BR3 | `purchase-order.shared.ts:725`; `purchase.coverage.shared.ts:291`; migration `:13` (CHECK 1–1000000) | `nextValue` at 999999 and above; RCV `<=` guard; DB bound | BB5–BB8; migration "accepts the last number 999999 and the next_value 1000000 (BR3)", "refuses 1000001, one above the next_value bound (23514)", "refuses 0" | PASS | Cap constant `purchase-document-number.shared.ts:10` |
| WB3 | BR4 | `purchase-order.shared.ts` `incrementLockedSequence` (no reset) | `next_value` 124 → `000124` | BB2 | PASS | |
| WB4 | BR5 | `packages/shared/src/purchase/po/po-date-rule.ts:83` (stored schema 4 or 6) | both widths valid in responses | BB9, BB10; `po-date-rule.test.ts` "accepts PO-YYYYMM-NNNN and PO-YYYYMM-NNNNNN" | PASS | No backfill in the migration |
| WB5 | BR6 | `po-date-rule.ts:95` (manual schema); `amend.utils.ts:106`; `amend-drawer.tsx:98`; `amend-po-number.tsx:78,82` | route 400, direct caller 422, form check | BB12–BB15; "six-digit BR6: a direct caller below the route gets the six-digit format message for a four-digit number" | PASS | |
| WB6 | BR7 | `amend.service.ts:34-37` (status gate, T8 deviation), existing `findNumberChangeBlock` | non-amendable status; ORDERED free; own old number retired | BB16, BB17 | PASS | Deviation accepted (ledger T8, CODE be r1) |
| WB7 | BR8 | `amend.service.ts:101` (4-digit form after the sequence lock); `amend.utils.ts:123`; migration `:53` (advisory lock), `:69` (guard trigger); `purchase-order.shared.ts:807` (23505/P2002 → 409) | other PO current, other PO retired, same PO allowed, race | BB18, BB19, BB23; migration trigger cases | PASS | Lock order: sequence row, then advisory lock (L061) |
| WB8 | BR8 (approval) | `approval.service.ts:88` | collision on the automatic number | `po.approval.test.ts` → "O3: a colliding automatic number maps to 409 PURCHASE_ORDER_NUMBER_TAKEN and writes nothing" | PASS | Security O3 fix |
| WB9 | BR9 | `po.service.ts:466,488,512,651`; `rm-forecast.read.shared.ts:954`; migration `:38` (sort trigger), `:79` (backfill) | Prisma path, search path, line list, RM open PO; nulls last | BB20; `po.lines.service.test.ts` and `rm-forecast.read.shared.test.ts` mixed-width cases; migration backfill cases | PASS | `po_number_sort` not in any response (`purchase-order.mapper.shared.ts:201`) |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-26-po-number-six-digits-be-security.md` | 0 (4 low with dispositions; O3 fixed in `ed068e112`) | PASS |
| fe | `docs/reviews/2026-11-26-po-number-six-digits-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna` (medium). Track fe r1 APPROVED
(`docs/reviews/2026-11-26-po-number-six-digits-code-fe-r1.md`); track be r1 APPROVED
(`docs/reviews/2026-11-26-po-number-six-digits-code-be-r1.md`); whole branch r1 APPROVED
(`docs/reviews/2026-11-26-po-number-six-digits-code-branch-r1.md`). O7 baseline on `984138014`: API 8264 pass, web
4010 + 2913 pass, `check:security` PASS.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | T10 run | One unnamed test failure in 1 of 10 runs of the purchase scope (output was piped) | BE | Not reproduced: 9 later scoped runs, the final be run (1441 pass), and the O7 full suite (8264 pass) were green; watch in CI |
| Q2 | high | BB32 | An amend of a PO with a legacy number (`POI…`, `POL…`, `PRO…`, `FOM…`) saves the change, answers 500, and every later detail read of that PO answers 500. Cause: the stored-number schema of the amend audit validates a `PO-` format (`packages/shared/src/purchase/po/po-date-rule.ts:83`; read at `purchase-order.mapper.shared.ts:481`). Present on main too (narrower schema) | BE (contract, be) | fixed in `b91e5eda4` (merged `dcafd113d`); CODE branch r3 APPROVED; live retest BB32, BB33 PASS |
| Q3 | low | BB28 | The "Ringkasan" box of the sheet shows `PO-202610-1234` while the field still refuses the 4-digit input | FE | fixed in `8699811e7` (merged `dcafd113d`); live retest BB33 PASS |

## Sign-off

- [x] Every BB and WB row is PASS (BB32 after the Q2 fix).
- [x] No high or medium finding is open (Q2 fixed).
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: Mikael Aditya N (agent session), 2026-11-26. Black box sign-off (solo mode): Mikael Aditya N, 2026-11-26 ("ya" at the end stop, after live QA BB28–BB35).
