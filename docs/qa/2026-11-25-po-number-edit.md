# QA: PO month and PO number edit

Date: 2026-11-25 · Branch: `feature/po-number-edit` · Plan: [2026-11-25-po-number-edit](../plans/2026-11-25-po-number-edit.md)
Modules: [purchase/po-number-edit](../modules/purchase/po-number-edit/README.md)
Head commit: `caecfbc03` (code), docs after it · Team mode: solo · QA holder: the orchestrator session (claude:claude-opus-5-5)
Result: PENDING (user black box sign-off; solo only) · Sign-off: pending

## Environment

- API and web: local dev (`bun run dev`, API :3000, web :3001) · Databases: `flamboyan_pne_contract` (dev slot) and `flamboyan_pne_contract_test` (tests). Never the production database.
- Accounts per role: a purchasing staff account with `purchase:po:<category>:amend` and `:write`; a staff account with `purchase:po:local:amend` only (AC17); an integration client with PO category scopes (AC23). No password in this file.
- Tools: browser (user), Postman collection `apps/api/docs/postman/erp-flamboyan.postman_collection.json` → "Amend PO (PO date and number)".
- Automated evidence on the merged tree: `bun run --cwd apps/api test` 7960 pass, 0 fail at `3561118c0` (`/tmp/po-number-edit/o7/api-test3.log`); the delta to `caecfbc03` is one test file (987/0 on `src/test/purchase/po`). Web `test:ui` 2847/0; gates, parity, `test:migration`, web build exit 0; `check:security` PASS (`/tmp/po-number-edit/o7/`).

## Black box

Solo mode: the user runs these cases in the web app or Postman and signs them. Each row names the automated
test that already proves the same behavior from the API; that test is not the black box sign-off.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | Approve a draft dated 2026-10-31, October sequence at 13 | Number `PO-202610-0013` | – | PENDING (user black box sign-off) | auto: `po.date-rule.test.ts` → AC1 |
| BB2 | AC2 | negative | Draft with only an October WO; save PO date 2026-11-25 | 422 "Tanggal PO harus di bulan WO (Oktober 2026)" under Tanggal PO; the picker allows only October | – | PENDING (user black box sign-off) | auto: `po.date-rule.test.ts` → AC2; `po-editor-date.test.tsx` |
| BB3 | AC3 | main | ORDERED WO-locked October PO; Ubah PO → Tanggal 2026-10-15 | Saved, number unchanged | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC3 |
| BB4 | AC4 | negative | One October WO line + one manual line; save 2026-11-02 | 422 (WO-locked) | – | PENDING (user black box sign-off) | auto: `po.date-rule.test.ts` → AC4 |
| BB5 | AC5 | main | Manual draft; save 2026-09-10 | Saved | – | PENDING (user black box sign-off) | auto: `po.date-rule.test.ts` → AC5 |
| BB6 | AC6 | boundary | Manual draft; save 2026-12-01 (first day after the current month) | 422 "Tanggal PO tidak boleh di bulan setelah bulan berjalan"; picker disables December | – | PENDING (user black box sign-off) | auto: `po.date-rule.test.ts` → AC6 |
| BB7 | AC7 | main | Draft with WOs of October and November; save 2026-09-30 | Saved (free PO) | – | PENDING (user black box sign-off) | auto: `po.date-rule.test.ts` → AC7 |
| BB8 | AC8 | main | Add To PO for an October WO, no draft | New draft dated 2026-10-31 | – | PENDING (user black box sign-off) | auto: `candidates.po-date.test.ts` → AC8 |
| BB9 | AC9 | main | Add To PO for a November WO | Draft dated today (business day) | – | PENDING (user black box sign-off) | auto: `candidates.po-date.test.ts` → AC9 |
| BB10 | AC10 | main | Add To PO for a December WO | Draft dated 2026-12-01 | – | PENDING (user black box sign-off) | auto: `candidates.po-date.test.ts` → AC10 |
| BB11 | AC11 | boundary | Clock at 2026-12-01 05:00 WIB; December WO | 2026-12-01 | – | n/a manual (clock) | auto: `candidates.po-date.test.ts` → AC11 |
| BB12 | AC12 | main | November draft exists; Add To PO for an October WO | New draft 2026-10-31; November draft unchanged | – | PENDING (user black box sign-off) | auto: `candidates.po-date.test.ts` → AC12 |
| BB13 | AC13 | main | October draft exists; Add To PO for another October WO | WO joins the October draft | – | PENDING (user black box sign-off) | auto: `candidates.po-date.test.ts` → AC13 |
| BB14 | AC14 | main | Manual ORDERED `PO-202611-0007`; Ubah PO → 2026-10-15, reason "PO Open Oktober" | New number `PO-202610-<next>`; header shows "Nomor lama: PO-202611-0007" | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC14; `po-number-history.test.tsx` |
| BB15 | AC15 | negative | PARTIALLY_RECEIVED PO; open Ubah PO | Date and number section blocked with the status text; API 422, nothing changes | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC15; `amend-po-number.test.tsx` STATUS |
| BB16 | AC16 | negative | ORDERED PO with a QC incoming | Blocked with the QC text; API 422 | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC16; `amend-po-number.test.tsx` HAS_QC_INCOMING |
| BB17 | AC17 | permission | Account with `purchase:po:local:amend` only; amend a fragrance PO | 403; action hidden in the web app | – | PENDING (user black box sign-off) | auto: `amend.number.routes.test.ts` → AC17 |
| BB18 | AC18 | negative | Manual ORDERED PO; Ubah PO → 2026-12-02 | 422 on Tanggal PO | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC18 |
| BB19 | AC19 | main | `PO-202611-0007` dated 2026-11-03; Ubah PO → 2026-11-20 | Number unchanged, no sequence change | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC19 |
| BB20 | AC20 | main | Ubah PO → 2026-10-15, toggle "Isi nomor manual", `0050` | Saved `PO-202610-0050`; next October approval gets `-0051` | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC20 |
| BB21 | AC21 | negative | Date 2026-10-15 with number of November, or 1–3 digits | 422 on Nomor PO; web shows "Isi 4 digit nomor PO" for short input | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC21; `amend-po-number.test.tsx` digits |
| BB22 | AC22 | negative | Manual number held by another PO | 409 "Nomor PO sudah dipakai" on Nomor PO; no stale reload | – | PENDING (user black box sign-off) | auto: `amend.number.routes.test.ts` → AC22 |
| BB23 | AC23 | main | Integration `GET /purchase-orders/PO-202611-0007` after BB14 | 200 with the current number | – | PENDING (user black box sign-off) | auto: `purchase-order.routes.test.ts` → AC23 |
| BB24 | AC24 | negative | Give another PO the retired `PO-202611-0007` | 409 | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC24, AB6 |
| BB25 | AC25 | negative + main | Empty or blank reason; then a valid reason | 400 on Catatan amend (web blocks first); valid: timeline "PO Diubah" shows old → new date and number, reason, actor, time | – | PENDING (user black box sign-off) | auto: `amend.number.routes.test.ts` → AC25 (both); `po-number-history.test.tsx` |
| BB26 | AC26 | negative | Free PO moved to a month where another active PO holds the RM | 422 naming that PO | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC26 |
| BB27 | AC27 | negative | Two tabs on the same version; save both | First 200, second 409 stale and reload prompt | – | PENDING (user black box sign-off) | auto: `amend.number.routes.test.ts` → AC27, AB2 |
| BB28 | AC28 | negative | Send the stored date and number | 422 "Tidak ada perubahan" | – | PENDING (user black box sign-off) | auto: `amend.number.test.ts` → AC28 |
| BB29 | AC29 | negative | Old draft, October WO, dated 2026-11-10; submit | 422 on po_date; status stays DRAFT | – | PENDING (user black box sign-off) | auto: `po.date-rule.test.ts` → AC29 |
| BB30 | AC30 | main | The BB29 draft; Edit draft, pick 2026-10-31, save, submit | Picker allows only October; submit succeeds | – | PENDING (user black box sign-off) | UI only (no automated test by design) |
| BB31 | AC31 | boundary | Clock at 2026-12-01 01:00 WIB; manual draft dated 2026-12-01 | Saved | – | n/a manual (clock) | auto: `po.date-rule.test.ts` → AC31; `po.publish-races.test.ts` boundary |
| BB32 | – | permission | No session; `PATCH /api/app/purchase/po/:slug/amend` | 401 | – | PENDING (user black box sign-off) | auto: `amend.number.routes.test.ts` → 401 |
| BB33 | – | states | Ubah PO sheet while saving; detail of a PO never renumbered | Busy button; no "Nomor lama" line | – | PENDING (user black box sign-off) | auto: `po.detail-number.test.ts` → empty list |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:68-72` | number from the `po_date` month sequence at ORDERED | `po.date-rule.test.ts` → AC1 | PASS | registry row via trigger |
| WB2 | BR2 | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:816`; callers `po.service.ts:1507`, `:1908`, `approval.service.ts:69`, `:144`, `amend.service.ts:71` | one WO month: other month → 422; same month → ok | `po.date-rule.test.ts` → AC2, AC4, AC29; `amend.number.test.ts` → AC3, CODE be r2 F5 | PASS | both sides tested |
| WB3 | BR3 | same rule function, `currentPeriodMonth(now)` Asia/Jakarta | free PO: later month → 422; past/current → ok | `po.date-rule.test.ts` → AC5, AC6, AC7, AC31; `amend.number.test.ts` → AC18, CODE be r1 F3 | PASS | number-only change also checked (be r1 F3) |
| WB4 | BR4 | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:529` (`addToPoDefaultDate`) | earlier / current / later WO month | `candidates.po-date.test.ts` → AC8–AC11 | PASS | |
| WB5 | BR5 | `candidates.service.ts` merge lookup by month | same-month draft → merge; other month → new draft | `candidates.po-date.test.ts` → AC12, AC13 | PASS | |
| WB6 | BR6 | `purchase-order.shared.ts:843` `findNumberChangeBlock`; `amend.service.ts:58` | STATUS, HAS_RECEIPT, HAS_QC_INCOMING, null | `po.detail-number.test.ts` → number_change_block (5 tests); `amend.number.test.ts` → AC15, AC16 | PASS | cancelled QC no longer blocks |
| WB7 | BR7 | `amend.route.ts:15` `requireAnyPerm`; service `assertPurchaseOrderPermission(..., "amend")` | other category key → 403; no token → 401 | `amend.number.routes.test.ts` → 401, AC17 | PASS | |
| WB8 | BR8 | `amend.service.ts` `numberWillChange` → `takePurchaseDocumentNumber` after `lockPurchaseDocumentSequences` (`purchase-order.shared.ts:694`) | month change, no number → next number | `amend.number.test.ts` → AC14, AB3 | PASS | locks in period_key order (D13) |
| WB9 | BR9 | `amend.service.ts` `numberWillChange` false | same month → number and sequence unchanged | `amend.number.test.ts` → AC19 | PASS | |
| WB10 | BR10 | `amend.service.ts:89` `assertManualNumberMonth`, `:92` registry check, `:393` 23505 → 409; `purchase-order.shared.ts:761` raise | format, month, taken (current/retired), parallel claim, sequence raise | `amend.number.test.ts` → AC20, AC21, AC22, AC24, CODE be r1 F2, BR10 parallel, AB1; migration test 23505 rows | PASS | PK of `purchase_order_numbers` is the last guard |
| WB11 | BR11 | trigger `purchase_orders_number_registry` (migration `20261125050202`); `po.service.ts:310-346`; integration `purchase-order.service.ts:132` | retire old row, insert new; detail list; lookup by retired number in category | migration test (trigger 9 rows); `po.detail-number.test.ts` → retired_po_numbers; `purchase-order.routes.test.ts` → AC23 (2) | PASS | v1 response shape unchanged |
| WB12 | BR12 | shared `amend.schema.ts:47` reason min 1; AMENDED row before/after; `amend.controller.ts:17` `logActivity` | blank → 400; valid → history + activity | `amend.number.routes.test.ts` → AC25 (2); `amend.number.test.ts` → AC25 | PASS | AC25 changed 422 → 400 (be r1 F1) |
| WB13 | BR13 | `amend.service.ts:76` → `po.service.ts:1327` `assertNoActivePoLineForRm` (`ORDER BY id`, D14) | non-manual PO moved → one-active rule; manual → skipped; lock order | `amend.number.test.ts` → AC26, D14 lock order | PASS | whole r1 F1 fixed `ea1d178db` |
| WB14 | BR14 | `amend.service.ts:45` stale, `:391` guarded update, `:296` no change | stale → 409; same values → 422 | `amend.number.routes.test.ts` → AC27; `amend.number.test.ts` → AC28 | PASS | |
| WB15 | data | migration `20261125050202` + `20261125052635` | backfill, CHECKs, unique current, cascade | `purchase-order-numbers.migration.test.ts` (19 tests) | PASS | `test:migration` exit 0 |
| WB16 | web | `apps/web/src/features/purchase/po/po-amend-payload.ts`, `amend-po-number.tsx`, `po-date-rule-hint.ts`, `date-picker.tsx` | payload sends only changed fields; 4 digits; picker range = server rule | `po-amend-payload.test.ts`, `amend-po-number.test.tsx`, `po-date-rule-hint.test.ts`, `date-picker.test.tsx`, `po-editor-date.test.tsx` | PASS | 17 other DatePickerForm callers unchanged |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2026-11-25-po-number-edit-backend-security.md` | 0 (medium F1 = AB1 by design) | PASS |
| fe | `docs/reviews/2026-11-25-po-number-edit-frontend-security.md` | 0 | PASS |

`check:security` on the branch: PASS (82–83 changed files, 2 security scopes).

CODE review (another model family): `codex:gpt-6-luna` (high). Track be r4 APPROVED
(`code-be-r1..r4`), track fe r2 APPROVED (`code-fe-r1..r2`), whole branch r3 APPROVED
(`docs/reviews/2026-11-25-po-number-edit-code-whole-r3.md`).

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | medium | CODE be r1 F1 | BE-local amend body schema relaxed the shared reason rule (AC25 said 422) | BE | fixed in `9a586963b` |
| Q2 | medium | CODE be r1 F2 | Stored number sent with another month allocated silently | BE | fixed in `9a586963b` |
| Q3 | medium | CODE be r1 F3 | Number-only change skipped the date rule | BE | fixed in `9a586963b` |
| Q4 | low | CODE be r1 F4, r2 F4 | Fixtures on the UTC wall clock (N5) | BE | fixed in `34d75ecbc` |
| Q5 | low | CODE be r2 F5 | Legacy WO-locked number-only case untested | BE | fixed in `34d75ecbc` |
| Q6 | medium | O7 baseline | Tied `created_at` under the frozen clock made one test flaky | BE | fixed in `e2999f2b3` |
| Q7 | high | CODE whole r1 F1 | RM rows locked in item order: parallel amends could deadlock (D14) | BE | fixed in `ea1d178db` |
| Q8 | medium | CODE whole r2 F2 | Lock-order test waiter not tied to the holder | BE | fixed in `5f9d51fc6` |
| Q9 | medium | CODE fe r1 F1 | Manual number with 1–3 digits gave a generic error | FE | fixed in `df3ecc519` |

## Sign-off

- [x] Every WB row is PASS.
- [ ] Every BB row is PASS (user black box sign-off, solo).
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: claude:claude-opus-5-5 (white box), 2026-11-25. Black box sign-off (solo mode): pending (user).
