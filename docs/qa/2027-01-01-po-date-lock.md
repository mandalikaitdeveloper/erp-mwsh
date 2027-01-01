# QA: PO date lock

Date: 2027-01-02 · Branch: `feature/po-date-created-day` · Plan: [2027-01-01-po-date-lock](../plans/2027-01-01-po-date-lock.md)
Modules: [purchase/po-date-lock](../modules/purchase/po-date-lock/README.md)
Head commit: `4572f217c` · Team mode: team · QA holder: mikaeladityan.99
Result: PASS · Sign-off: mikaeladityan.99, 2027-01-02

## Environment

- API: `localhost:3281` · Web: `localhost:3282` (Vite dev) · Database: `flamboyan_pdl_qa`, a local clone of the development database (never the production database), `REDIS_DB` 3
- Accounts per role: all PO categories → `qa-full` (local clone only)
- Tools: Orca browser (Chromium), driven by a Haiku QA agent; the orchestrator checked the screenshots. `curl` for `/api/app/me`.
- Setup note: the first run stopped, because the clone account had no linked `users` row. `GET /api/app/me` answered 401, and the form stayed on "Memuat Pesanan Pembelian (PO)...". A clone-only `users` row fixed it. This was test data, not a product defect.
- Live run: draft `po-4fca9af1-8f4`, category LOCAL, supplier `SUP-005`, item `KTB-GOR`, quantity 10. It showed no error toast and no console error.
- Live limit 1: the clone has no `ORDERED` PO with item lines. `Ubah PO` (AC8, AC9, and the `ORDERED` case of AC12) ran only in automated tests.
- Live limit 2: these cases also ran only in automated tests: Recommendation approval, WO month mismatch, submit and approve, split, move, supplier change, merge, old drafts, retries, and permissions.
- Evidence folder: `.design-board/qa/po-date-lock/` (local, not committed). A restart deletes this folder.
- QA did not run the tests again. The plan ledger records the runs (`docs/plans/2027-01-01-po-date-lock.md`, rows `baseline frontend`, `baseline backend`, `baseline fix`).
- The API baseline had one failure in a date-bound tracking test. `a6e687b6b` fixed that test, and its file then passed 17 of 17.

## Black box

"Test" in the Evidence column means that the case did not run live. File paths are under `apps/api/src/test/purchase/po/`, unless the path starts with `apps/` or `packages/`.

| ID | AC | Type | Steps | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| BB1 | AC1 | main | approve a Recommendation unit of a December 2026 WO at 2027-01-05 10:00 WIB | the Draft PO has PO date 2027-01-05 | as expected | PASS | Test: `recommendation-approval/recommendation-approval.approve.test.ts` → "approve writes (flow.md → Approve algorithm, step 6)" → "po-date-lock AC1, AC2, BR1: Given a WO of December 2026 and a WO of February 2027, when approved on 2027-01-05 10:00 WIB, then each Draft PO has PO date 2027-01-05" |
| BB2 | AC2 | main | approve a unit of a February 2027 WO at 2027-01-05 10:00 WIB | the Draft PO has PO date 2027-01-05 | as expected | PASS | Test: the same test as BB1 |
| BB3 | AC3 | boundary | create a manual draft at 02:30 WIB on 2027-01-05 | the PO date is the WIB day, not the UTC day | as expected. Live: a draft created at 01.26 WIB on 2 January 2027 shows `Tanggal PO` 2 Jan 2027 | PASS | Test: `po.date-rule.test.ts` → "T7 PO date rule at draft save" → "po-date-lock AC3, BR1: a create at 02:30 WIB takes the WIB day, not the UTC day". Live: `.design-board/qa/po-date-lock/3-1440-detail.png` |
| BB4 | AC3, AC6 | main | log in, open the new draft form at 1440 px, save the draft | "Hari ini, otomatis" as text, the help text, no date picker, a success toast | as expected: help text "Ikut tanggal draft dibuat. Koreksi lewat Ubah PO setelah Ordered.", toast "Draf PO berhasil disimpan" | PASS | Live: `.design-board/qa/po-date-lock/2-1440-new-po-form.png` |
| BB5 | AC4 | negative | `POST` a draft with `po_date` 2026-12-20 on 2027-01-05 | 201; the stored PO date is 2027-01-05 | as expected | PASS | Test: `po.routes.test.ts` → "po-date-lock: the server owns the PO date (BR1, BR2, AB1)" → "AC4: a create with po_date 2026-12-20 stores the creation day" |
| BB6 | AC5 | negative | on 2027-01-08, `PUT` the draft with `po_date` 2027-01-02 | 200; the stored PO date stays 2027-01-05 | as expected | PASS | Test: `po.routes.test.ts` → "po-date-lock: the server owns the PO date (BR1, BR2, AB1)" → "AC5: a save with po_date 2027-01-02 keeps the stored PO date" |
| BB7 | AC5 | main | edit the live draft, change a note, select "Simpan Draf" | the detail shows the same PO date | `Tanggal PO` 2 Jan 2027 before and after | PASS | Live: `.design-board/qa/po-date-lock/4-1440-detail-after-edit.png`. The save ran on the creation day, so BB6 proves the later-day case |
| BB8 | AC6 | main | open the edit page of the draft at 1440 px | the PO date is read-only text with the help text; no date picker | as expected: "2 Jan 2027" | PASS | Live: `.design-board/qa/po-date-lock/4-1440-edit-before.png`. Test: `apps/web/src/test/purchase/po/form/po-editor-date.test.tsx` → "PO date of the draft wizard is read-only (po-date-lock BR2, AC6)" → "shows the stored PO date and the lock helper, with no date picker" |
| BB9 | AC7 | main | submit and approve a December 2026 WO draft dated 2027-01-05 | both succeed; the PO number starts with `POL20270105` | as expected | PASS | Test: `po.routes.test.ts` → "po-date-lock: the server owns the PO date (BR1, BR2, AB1)" → "AC7: submit and approve of a December-WO draft dated 2027-01-05 succeed with a POL20270105 number" |
| BB10 | AC8 | main | `Ubah PO` on 2027-01-05: move a December WO PO from 2027-01-05 to 2026-12-20 with a reason | the PO date is 2026-12-20; the history stores both dates and the reason | as expected | PASS | Test: `amend/amend.number.test.ts` → "amendPurchaseOrder — PO date rule (BR2, BR3)" → "po-date-lock AC8, BR3, BR4: Ubah PO moves a December-WO PO dated 2027-01-05 to 2026-12-20 and stores the history" |
| BB11 | AC9 | negative | `Ubah PO` on 2027-01-05 with PO date 2027-02-03 | 422 on `po_date` "Tanggal PO tidak boleh di bulan setelah bulan berjalan"; date and version unchanged | as expected | PASS | Test: `amend/amend.number.test.ts` → "amendPurchaseOrder — PO date rule (BR2, BR3)" → "po-date-lock AC9, BR5: Ubah PO refuses a PO date in a month after the current business month" |
| BB12 | AC9 | boundary | read the picker range of `Ubah PO` for a WO PO | the last day of the business month is allowed; the next day is not; the helper names the month | as expected | PASS | Test: `apps/web/src/test/purchase/po/po-date-rule-hint.test.ts` → "isOutsidePoDateRange" → "accepts any past day and the last day of the business month" and "rejects the first day of the next month". `apps/web/src/test/purchase/po/components/amend-po-number.test.tsx` → "AmendDrawer section Tanggal dan Nomor PO" → "a WO PO shows the up-to-current-month helper under Tanggal PO" |
| BB13 | AC10 | main | split a December 2026 WO draft on 2027-01-08 | the split succeeds | as expected | PASS | Test: `split/split.service.test.ts` → "a split by lines and quantity (BR10, BR11; AC16)" → "po-date-lock AC10, AC14, BR4, BR8: a split of a December-WO draft on 2027-01-08 succeeds and copies the origin PO date" |
| BB14 | AC10 | main | move a WO line to a new draft of another supplier, with a WO month mismatch | the move succeeds | as expected | PASS | Test: `supplier-change/supplier-change.move.test.ts` → "T23 follow-up: BR19 PO date rule on every result draft" → "po-date-lock AC10, BR4: a new draft whose WO month differs from the PO date is accepted". See Q2 for the whole-draft supplier change |
| BB15 | AC10 | main | move a WO line to an existing draft with a WO month mismatch | the move succeeds | as expected | PASS | Test: `supplier-change/supplier-change.move.test.ts` → "T23 follow-up: BR19 PO date rule on every result draft" → "po-date-lock AC10, BR4: an existing target that receives a WO line outside its PO date month is accepted" |
| BB16 | AC10 | main | merge drafts when the main PO date is outside the WO month | the merge succeeds | as expected | PASS | Test: `merge/merge.service.test.ts` → "BR19: the result passes the PO date rule" → "po-date-lock AC10, BR4: a main draft whose po_date is outside the WO month of the merged lines merges" |
| BB17 | AC11 | main | open the live draft detail at 1440 px | `Tanggal PO` and `Tanggal Dibuat` with date and time; `Batas Ordered` stays | "2 Jan 2027", "2 Jan 2027, 01.26", "09/01/2027". The format matches `ui.md` (`d MMM yyyy, HH.mm`) | PASS | Live: `.design-board/qa/po-date-lock/3-1440-detail.png` |
| BB18 | AC11 | boundary | read a draft with `created_at` 2027-01-05T03:15:00Z | order `Supplier`, `Tanggal PO`, `Tanggal Dibuat`; "5 Jan 2027" and "5 Jan 2027, 10.15" | as expected | PASS | Test: `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx` → "shows Tanggal Dibuat with the Asia/Jakarta time right after Tanggal PO (AC11)" |
| BB19 | AC12 | main | read an `ORDERED` PO with PO date 2026-12-20, created 2026-12-28 09:00 WIB | "20 Des 2026" and "28 Des 2026, 09.00" | as expected | PASS | Test: `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx` → "shows the PO date and the creation date apart on an ORDERED PO (AC12)" |
| BB20 | AC11 | boundary | live draft detail at 368 px, then open the header facts | no sideways page overflow; both date facts show after the open (`ui.md`) | `scrollWidth > clientWidth` is false; "2 Jan 2027" and "2 Jan 2027, 01.26" show | PASS | Live: `.design-board/qa/po-date-lock/5-368-detail-info-section.png`. See Q4 |
| BB21 | AC13 | boundary | save a draft with PO date 2026-12-31, created 2027-01-03, with another `po_date` | 200; the PO date stays 2026-12-31 | as expected. The test edits the row to make the old draft; no release ran | PASS | Test: `po.routes.test.ts` → "po-date-lock: the server owns the PO date (BR1, BR2, AB1)" → "AC13: a save of a draft from before the release keeps its stored PO date" |
| BB22 | AC14 | main | split a draft dated 2027-01-05 on 2027-01-08 | the new draft has PO date 2027-01-05 and creation date 2027-01-08 | as expected | PASS | Test: the same split test as BB13 |
| BB23 | AC7, AC10 | state | look for "bulan WO" or a block on the detail (1440 px, 368 px), the edit page, and the new form | no WO month text and no WO month block | none found | PASS | Live: `.design-board/qa/po-date-lock/notes-run2.md` |
| BB24 | AC4, AC5 | permission | create and replace without a token, then with a token without the write permission | 401; 403 | as expected | PASS | Test: `po.routes.test.ts` → "purchase PO route auth matrix" → "create: 401 without a token", "create: 403 without its exact permission (is_system: false)", "replace: 401 without a token", "replace: 403 without its exact permission (is_system: false)" |
| BB25 | AC8 | permission | `Ubah PO` without a token, then with the write key and no amend key | 401; 403; the PO number stays | as expected | PASS | Test: `amend/amend.number.routes.test.ts` → "PATCH /:slug/amend — auth and scope" → "401 without a token", "403 for the local write key without the amend key" |
| BB26 | AC11 | permission | read the detail without a token, then without a read permission (AB3) | 401; 403 | as expected | PASS | Test: `po.routes.test.ts` → "purchase PO route auth matrix" → "detail: 401 without a token", "detail: 403 without its exact permission (is_system: false)" |

## White box

API paths are under `apps/api/src/modules/application/purchase/`. Test paths follow the Black box rule.

| ID | BR / AC | Code location | Path or branch | Test that proves it | Result | Note |
|---|---|---|---|---|---|---|
| WB1 | BR1 | `po/po.service.ts:2411` | no `po_date` → the business day of the write clock | `po.date-rule.test.ts` → "po-date-lock AC3, BR1: a create at 02:30 WIB takes the WIB day, not the UTC day" | PASS | `created_at` uses the same clock value (`po.service.ts:2464`, `:2491`) |
| WB2 | BR1 | `po/po.controller.ts:42` | the create handler drops a client `po_date` | `po.routes.test.ts` → "AC4: a create with po_date 2026-12-20 stores the creation day" | PASS | The service keeps `po_date` as an internal test seam (plan N2) |
| WB3 | BR1 | `po/recommendation-approval/recommendation-approval.write.shared.ts:204` | the approval sets the business day | `recommendation-approval/recommendation-approval.approve.test.ts` → "po-date-lock AC1, AC2, BR1: Given a WO of December 2026 and a WO of February 2027, when approved on 2027-01-05 10:00 WIB, then each Draft PO has PO date 2027-01-05" | PASS | One `now` for both values (`recommendation-approval.service.ts:223`) |
| WB4 | BR1 | `packages/shared/src/purchase/po/po-date-rule.ts:56` | `businessDayOf` returns the Jakarta day at UTC midnight | `packages/shared/src/purchase/po/po-date-rule.test.ts` → "businessDayOf (po-date-lock BR1)" → "returns UTC midnight, the DATE column form" | PASS | |
| WB5 | BR2 | `po/po.controller.ts:53`, `po/po.service.ts:3033` | a replace sends no `po_date`; the stored date stays | `po.routes.test.ts` → "AC5: a save with po_date 2027-01-02 keeps the stored PO date" | PASS | |
| WB6 | BR2 | `apps/web/src/features/purchase/po/components/form/po-editor-sections.tsx:96` | stored PO → its date; new draft → "Hari ini, otomatis" | `apps/web/src/test/purchase/po/form/po-editor-date.test.tsx` → "shows the stored PO date and the lock helper, with no date picker" and "shows 'Hari ini, otomatis' and the lock helper for a new draft, with no date picker" | PASS | |
| WB7 | BR2 | `apps/web/src/features/purchase/po/components/form/po.form.schema.ts:74` | the form and the payload hold no `po_date` | `apps/web/src/test/purchase/po/form/po-form-wizard-payload.test.ts` → "a create payload carries no po_date (po-date-lock BR1, BR2)" and "a replace payload carries no po_date (po-date-lock BR1, BR2)" | PASS | |
| WB8 | BR2 | `apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts:10` | preview date: stored date, or the Jakarta today; an unreadable date gives empty text | `apps/web/src/test/purchase/po/form/po-editor-defaults.test.ts` → "the shown PO date of a new draft is the Asia/Jakarta day, not the UTC day" and "the shown PO date of a saved draft is its stored po_date" | PASS | The unreadable-date branch has no test |
| WB9 | BR3 | `po/amend/amend.service.ts:333` | `Ubah PO` writes the new date with a reason and history | `amend/amend.number.test.ts` → "po-date-lock AC8, BR3, BR4: Ubah PO moves a December-WO PO dated 2027-01-05 to 2026-12-20 and stores the history" | PASS | Receipt and QC blocks did not change |
| WB10 | BR4 | `internal/purchase-order.shared.ts:1110` | the rule is always `UP_TO_MONTH`, also for a WO PO | `po.detail-number.test.ts` → "detail — po_date_rule (po-date-lock BR4, BR5)" → "a PO whose lines draw from one WO month is not locked to that month" | PASS | |
| WB11 | BR4 | `po/po.service.ts:2411` | draft create accepts any WO month | `po.date-rule.test.ts` → "po-date-lock BR4: a draft whose only WO is October accepts a November date" and "po-date-lock BR4: one October WO line plus one manual line does not lock the date to October" | PASS | Through the internal test seam |
| WB12 | BR4, BR7 | `po/approval/approval.service.ts` | the date check is gone from submit and approve | `po.date-rule.test.ts` → "po-date-lock BR4, BR7: a legacy draft dated day 1 of a later WO month submits and approves" and "po-date-lock BR4, BR7: submit of an October-WO draft dated November succeeds" | PASS | `assertPurchaseOrderDateAllowed` has one caller, `amend.service.ts:333` |
| WB13 | BR4 | `po/supplier-change/supplier-change.service.ts`, `po/merge/merge.service.ts`, `po/split/split.service.ts` | the date check is gone from move, merge, and split | `supplier-change/supplier-change.move.test.ts` → "po-date-lock BR4, BR7: a legacy draft dated in a later month can still move its WO line"; `merge/merge.service.test.ts` → "po-date-lock AC10, BR4: a main draft whose po_date is outside the WO month of the merged lines merges"; `split/split.service.test.ts` → "po-date-lock AC10, AC14, BR4, BR8: a split of a December-WO draft on 2027-01-08 succeeds and copies the origin PO date" | PASS | |
| WB14 | BR5 | `internal/purchase-order.shared.ts:1117` | a later month is refused; the current and earlier months pass | `amend/amend.number.test.ts` → "po-date-lock AC9, BR5: Ubah PO refuses a PO date in a month after the current business month"; `packages/shared/src/purchase/po/po-date-rule.test.ts` → "purchaseOrderDateRuleOf (po-date-lock BR4, BR5)" → "allows a date in an earlier month and rejects a later month (AC8, AC9)" | PASS | |
| WB15 | BR5 | `apps/web/src/features/purchase/po/po-date-rule-hint.ts:15` | maximum day and helper text; no minimum day | `apps/web/src/test/purchase/po/po-date-rule-hint.test.ts` → "hintForRule" → "allows a past month up to the current month" and "ends a month at its last day, including February of a leap year" | PASS | |
| WB16 | BR6 | `apps/web/src/features/purchase/po/po-detail-date.ts:14` | Jakarta date and time; an unreadable value gives "—" | `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx` → "shows Tanggal Dibuat with the Asia/Jakarta time right after Tanggal PO (AC11)" | PASS | The unreadable-value branch has no test |
| WB17 | BR6 | `apps/web/src/features/purchase/po/components/po-detail-summary.tsx:29` | the fact has the same phone visibility as `Tanggal PO` | `apps/web/src/test/purchase/po/components/po-detail-page.test.tsx` → "Tanggal Dibuat follows the Tanggal PO visibility" | PASS | |
| WB18 | BR7 | `po/po.service.ts:3033` | no migration; an old draft keeps its date | `po.routes.test.ts` → "AC13: a save of a draft from before the release keeps its stored PO date" | PASS | |
| WB19 | BR8 | `po/draft-action/draft-action.create.shared.ts:25` | split, move, and supplier change drafts copy the origin date | `split/split.service.test.ts` → "po-date-lock AC10, AC14, BR4, BR8: a split of a December-WO draft on 2027-01-08 succeeds and copies the origin PO date"; `supplier-change/supplier-change.move.test.ts` → "DPO-001 keeps Botol and Tutup Botol; a new SINAR draft holds Label with its allocation, Priority, and the header of the origin" | PASS | |
| WB20 | BR8 | `po/revision/split-ab.apply.shared.ts:292` | a revision split gives PO B the PO date of PO A | No test asserts this date | PASS | Unchanged code, checked by code read only (Q3). BR8 has tests in WB19 |

## Security review

| Track | Evidence file | High/medium open | Result |
|---|---|---|---|
| be | `docs/reviews/2027-01-01-po-date-lock-be-security.md` | 0 | PASS |
| fe | `docs/reviews/2027-01-01-po-date-lock-fe-security.md` | 0 | PASS |

CODE review (another model family): `codex:gpt-6-luna` high, round 1, on `236e2b7be`. The loop closed with no high or medium finding open.

- Slice A: `REVISE` with one low finding only (Q1), record `docs/reviews/2027-01-01-po-date-lock-code-r1-A.md`.
- Slice B: `APPROVED`, record `docs/reviews/2027-01-01-po-date-lock-code-r1-B.md`.

## Findings

| ID | Severity | Found in | Description | Owner position | Status |
|---|---|---|---|---|---|
| Q1 | low | BE security review; CODE r1 F1 | A create retry that crosses the deploy, with the same key and an old `po_date`, answers 409 `IDEMPOTENCY_CONFLICT`. It creates no second PO. No test covers it | BE | accepted (orchestrator decision, 2027-01-02) |
| Q2 | low | BB14 | No test changed the supplier of a whole draft with a WO month mismatch (AC10). The same service runs the line move, which has tests | BE | fixed in `4572f217c` (test only): `supplier-change/supplier-change.move.test.ts` → "po-date-lock AC10, BR4: a whole-draft supplier change with a WO month mismatch is accepted" |
| Q3 | low | WB20 | No test asserted that a revision split keeps the PO date of PO A for PO B (BR8). The branch does not change this code | BE | fixed in `4572f217c` (test only): `revision/split-ab.apply.test.ts` → "po-date-lock BR8: the PO date of a revision split" → "po-date-lock BR8: a revision split gives PO B the PO date of PO A" |
| Q4 | low | BB20 | The screenshot at 368 px seemed to cut the "Pembayaran" value at the right edge. A measure with the header facts open shows no cut: the value ends at 352 px of 368, and its `scrollWidth` 105 equals its `clientWidth` 105. The result is the same with `Tanggal Dibuat` hidden. The text only touches the vertical scroll bar of the header | FE | closed, not reproduced (orchestrator measure, 2027-01-02) |

## Sign-off

- [x] Every BB and WB row is PASS.
- [x] No high or medium finding is open.
- [x] No password, token, cookie, or reset link appears in the evidence.

QA sign-off: mikaeladityan.99, 2027-01-02.
