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
| BB11 | AC11 | boundary | Clock at 2026-12-01 05:00 WIB; December WO | 2026-12-01 | – | PENDING (user black box sign-off) | the clock boundary is proved by the automated test `candidates.po-date.test.ts` → "AC11: at 2026-12-01 05:00 WIB a December WO gives 2026-12-01"; the user signs at the end stop |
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
| BB31 | AC31 | boundary | Clock at 2026-12-01 01:00 WIB; manual draft dated 2026-12-01 | Saved | – | PENDING (user black box sign-off) | the clock boundary is proved by the automated test `po.date-rule.test.ts` → "AC31: at 2026-12-01 01:00 WIB a December date is in the current business month"; the user signs at the end stop |
| BB32 | – | permission | No session; `PATCH /api/app/purchase/po/:slug/amend` | 401 | – | PENDING (user black box sign-off) | auto: `amend.number.routes.test.ts` → 401 |
| BB33 | – | states | Ubah PO sheet while saving; detail of a PO never renumbered | Busy button; no "Nomor lama" line | – | PENDING (user black box sign-off) | auto: `po.detail-number.test.ts` → empty list |

## White box

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `apps/api/src/modules/application/purchase/po/approval/approval.service.ts:71` (`formatPurchaseDocumentNumber` of the `po_date` month) | approve → number of the `po_date` month | `apps/api/src/test/purchase/po/po.date-rule.test.ts` → "AC1: approve of an October-dated draft gives PO-202610-0013 and its registry row" | PASS | registry row via the trigger |
| WB2 | BR2 | `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:816` (`assertPurchaseOrderDateAllowed`); callers `apps/api/src/modules/application/purchase/po/po.service.ts:1507`, `:1908`, `approval.service.ts:69`, `:144`, `apps/api/src/modules/application/purchase/po/amend/amend.service.ts:71` | one WO month: other month → 422; same month → ok | `po.date-rule.test.ts` → "AC2: a November date on a draft whose only WO is October gives 422 on po_date", "AC4: one October WO line plus one manual line still locks the date to October", "AC29: submit of an October-WO draft dated November gives 422 on po_date and leaves the status DRAFT"; `amend/amend.number.test.ts` → "AC3: a WO-locked ORDERED PO keeps its number when the date moves inside the WO month", "CODE be r2 F5: a legacy WO-locked PO refuses a number-only change on po_date" | PASS | both sides tested |
| WB3 | BR3 | same function, `purchase-order.shared.ts:816` with `currentPeriodMonth(now)` (Asia/Jakarta) | free PO: later month → 422; past or current → ok | `po.date-rule.test.ts` → "AC5: a manual draft keeps a past date", "AC6: a manual draft rejects a date in a month after the current business month", "AC7: WOs of two months make a free PO that accepts a past date", "AC31: at 2026-12-01 01:00 WIB a December date is in the current business month"; `amend.number.test.ts` → "AC18: a free PO refuses a date in a month after the current business month", "CODE be r1 F3: a number-only change on a legacy PO dated after the current month is refused on po_date" | PASS | |
| WB4 | BR4 | `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:529` (`addToPoDefaultDate`), `:543` (new draft `po_date`) | earlier, current, later WO month | `candidates/candidates.po-date.test.ts` → "AC8: an October WO gives 2026-10-31, the last day of a past WO month", "AC9: a November WO gives 2026-11-25, the business day of the current WO month", "AC10: a December WO gives 2026-12-01, day 1 of a later WO month", "AC11: at 2026-12-01 05:00 WIB a December WO gives 2026-12-01" | PASS | |
| WB5 | BR5 | `candidates.service.ts:533` → `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts:20-30` (`findMergeDrafts`, draft month window of `poDate`) | same-month draft → merge; other month → new draft | `candidates.po-date.test.ts` → "AC12: a November draft does not take an October WO; a new 2026-10-31 draft is created", "AC13: a 2026-10-31 draft takes an October WO of another RM" | PASS | |
| WB6 | BR6 | `purchase-order.shared.ts:843` (`findNumberChangeBlock`); `amend.service.ts:58-62` | STATUS, HAS_RECEIPT, HAS_QC_INCOMING, null | `po.detail-number.test.ts` → "an ORDERED PO with no receipt and no QC incoming allows the change", "a cancelled QC incoming no longer blocks the change", "an active QC incoming blocks the change", "a purchase receipt blocks the change and wins over an incoming", "a DRAFT and a PARTIALLY_RECEIVED PO report the status block"; `amend.number.test.ts` → "AC15: a PARTIALLY_RECEIVED PO refuses the change and stays as it was", "AC16: an ORDERED PO with a QC incoming refuses the change and stays as it was" | PASS | |
| WB7 | BR7 | `apps/api/src/modules/application/purchase/po/amend/amend.route.ts:15` (`requireAnyPerm`); `amend.service.ts:41` (`assertPurchaseOrderPermission(..., "amend")`) | no token → 401; other category key → 403 | `amend/amend.number.routes.test.ts` → "401 without a token", "AC17: a local amend key cannot change a fragrance PO (403)" | PASS | |
| WB8 | BR8 | `amend.service.ts:84-85` (`numberWillChange`), `:97` (`lockPurchaseDocumentSequences`, period_key order), `:104` (`takePurchaseDocumentNumber`) | month change, no number → next number of the new month | `amend.number.test.ts` → "AC14: a manual PO moved to another month takes the next number of that month", "AB3: two POs moved to the same month in parallel take two different numbers" | PASS | D13 |
| WB9 | BR9 | `amend.service.ts:84-85` (`numberWillChange` false), `:95` (no sequence lock) | same month, no number → number and sequence unchanged | `amend.number.test.ts` → "AC19: a date change inside the same month keeps the number and touches no sequence" | PASS | |
| WB10 | BR10 | `amend.service.ts:89` (`assertManualNumberMonth`), `:90-92` (registry check), `:393` (23505 → 409); `purchase-order.shared.ts:761` (`raisePurchaseDocumentSequence`) | format, month, taken current or retired, parallel claim, sequence raise | `amend.number.test.ts` → "AC20: a manual number is saved and the month sequence moves above it", "AC21: a manual number of another month is refused on po_number", "CODE be r1 F2: the stored number sent with a date of another month is refused on po_number", "AC22: a number held by another PO is refused with 409", "AC24, AB6: a retired number is refused with 409", "BR10: two POs claim the same manual number in parallel and the second gets 409", "AB1: a far-ahead manual number pushes the sequence to 10000 and the next approval gets 409" | PASS | registry primary key is the last guard |
| WB11 | BR11 | `apps/api/prisma/migrations/20261125050202_purchase_order_numbers/migration.sql:48-73` (trigger function and trigger); `apps/api/src/modules/application/purchase/po/po.service.ts:310-312`, `:346` (`retired_po_numbers`); `apps/api/src/modules/integration/purchase-order/purchase-order.service.ts:132` (current or retired number in the category filter) | retire old row and insert new; detail list; lookup by a retired number | `apps/api/src/test/migration/purchase-order-numbers.migration.test.ts` → "retires the old row and inserts the new row when the number changes", "refuses to set a PO back to its own retired number (23505)"; `po.detail-number.test.ts` → "every replaced number is kept, oldest first, and the current number is not listed", "a PO that was never renumbered has an empty list"; `apps/api/src/test/integration/purchase-order.routes.test.ts` → "AC23: an old number of the client's category answers 200 with the current number", "AC23, S05: an old number of another category gets the same 404 as an unknown number" | PASS | v1 response shape unchanged |
| WB12 | BR12 | `packages/shared/src/purchase/po/amend/amend.schema.ts:47` (`reason` min 1, max 500); `amend.route.ts:15` (validate 400); `apps/api/src/modules/application/purchase/po/amend/amend.controller.ts:17` (`logActivity`) | blank → 400; valid → history and activity log | `amend.number.routes.test.ts` → "AC25: an empty or blank reason is refused by the shared schema and writes nothing", "AC25: a valid change answers 200, the shared detail schema parses, and the activity log names it"; `amend.number.test.ts` → "AC25: the AMENDED row carries the old and new date and number, the reason, and the actor" | PASS | AC25 changed 422 → 400 (be r1 F1) |
| WB13 | BR13 | `amend.service.ts:73-76` → `apps/api/src/modules/application/purchase/po/po.service.ts:1327-1341` (`assertNoActivePoLineForRm`, `ORDER BY id`) | non-manual PO moved → one-active rule; manual → skipped; lock order | `amend.number.test.ts` → "AC26: a free PO moved to a month where another PO holds the RM is refused on po_date", "the amend waits on the lowest RM id first, so a second holder takes the other RM at once" | PASS | whole r1 F1 fixed in `ea1d178db` |
| WB14 | BR14 | `amend.service.ts:45` (stale version), `:391` (guarded update), `:296` (no change) | stale → 409; same values → 422 | `amend.number.routes.test.ts` → "AC27, AB2: two parallel changes on one version give one 200 and one stale 409"; `amend.number.test.ts` → "AC28: the stored date and number as the request gives 422 Tidak ada perubahan" | PASS | |
| WB15 | data | `apps/api/prisma/migrations/20261125050202_purchase_order_numbers/migration.sql:12` (primary key), `:16` (unique `current_po_id`), `:29`, `:33` (named CHECKs), `:38` (backfill), `:73` (trigger); `apps/api/prisma/migrations/20261125052635_purchase_order_numbers_cascade/migration.sql:7` (FK cascade) | backfill, CHECKs, unique current, cascade | `purchase-order-numbers.migration.test.ts` → "gives one current row per numbered PO and none for an unnumbered PO", "rejects a current row without current_po_id (CHECK current_matches_retired, 23514)", "rejects a current_po_id that differs from po_id (CHECK current_is_owner, 23514)", "rejects a second current number for one PO (unique current_po_id, 23505)", "deletes the current and retired registry rows with their PO and keeps another PO's rows (FK Cascade, N7)" | PASS | `test:migration` exit 0 |
| WB16 | web | `apps/web/src/features/purchase/po/po-amend-payload.ts:46-48` (changed fields only); `apps/web/src/features/purchase/po/components/actions/amend-drawer.tsx:97` (4 digits); `apps/web/src/features/purchase/po/po-date-rule-hint.ts:20` (`poDateRuleHint`); `apps/web/src/components/ui/form/date-picker.tsx:35`, `:54` (`isDateDisabled`) | payload sends only changed values; 4-digit check; picker range equals the server rule | `apps/web/src/test/purchase/po/po-amend-payload.test.ts` → "sends po_date only when the PO date changed", "omits po_number when the manual value equals the stored number"; `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx` → "the manual toggle with %j digits shows Isi 4 digit nomor PO on the field and sends nothing", "blocked %s shows its note, hides the date and number controls, and keeps Catatan perubahan enabled", "a taken manual number shows Nomor PO sudah dipakai on the number field, not a stale notice (AC22)"; `apps/web/src/test/purchase/po/po-date-rule-hint.test.ts` → "rejects a day before or after the WO month"; `apps/web/src/test/components/ui/form/date-picker.test.tsx` → "disables a day that isDateDisabled rejects and does not pick it", "keeps every day enabled when isDateDisabled is absent"; `apps/web/src/test/purchase/po/form/po-editor-date.test.tsx` → "disables the days outside the WO month and keeps the days inside it enabled" | PASS | 17 other DatePickerForm callers unchanged |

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
