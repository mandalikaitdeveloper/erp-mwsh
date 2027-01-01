# Purchase — PO month and PO number edit

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this module folder about them is history.

Status: implemented on the feature branch ([plan](../../../plans/2026-11-25-po-number-edit.md)).
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Plans: [2026-11-25-po-number-edit](../../../plans/2026-11-25-po-number-edit.md)

Other files: [ui.md](ui.md), [api.md](api.md), [data.md](data.md), [flow.md](flow.md).

Replaced rules: [po-number-format](../po-number-format/README.md) (implemented) replaces BR1, BR8, BR9, and BR10 (the number form, the number after a date change, and the manual number). Their Status cells say so; the other rules stay.

## Purpose

A Purchase Order can be worked on in one month for the needs of an earlier month. For example, a
user works on it in November, but it is the Open PO of October. The PO number must show the month
of the PO. The user also needs a way to correct the PO month and the PO number after the PO has a
number.

## Problem and impact

- Problem: when the PO date month is wrong at the time the PO gets its number, the number is wrong
  for its whole life. No screen can correct the PO date or the PO number after `ORDERED`.
- Who: purchasing staff who create and publish Purchase Orders (write, order, and amend keys per
  PO category).
- Outcome: the PO month and the PO number agree, and an authorized user can correct both on a
  numbered PO with an audit record.
- Success signal: a PO made in November with PO date in October carries `PO-202610-NNNN`. A
  numbered PO with a wrong month can be corrected without a cancel and a new PO.
- Non-goals: changing the number format `PO-YYYYMM-NNNN` for new POs; a closed-period
  (accounting close) feature; renumbering receipts (`RCV-...`).
- Affected modules and data: `purchase` (PO header, number sequence, amend, list filter by month),
  `qc` (shows `po_number`), `forecast` RM (shows `po_number`), integration API for the QC app
  (looks up a PO by `po_number`).

## Codebase findings

- Exists: a DRAFT PO date can be any date, also a past month. The draft create and replace do not
  run the closed-month check since commit `57b0c5c48` (2026-11-04). Edit of a PO is allowed only
  in `DRAFT` (`apps/api/src/modules/application/purchase/po/po.service.ts:1829`).
- Exists: the PO number is allocated once, when the PO goes to `ORDERED` (approve, or submit when
  the PO approval is off). The month comes from `po_date`, not from today:
  `purchasePeriodKey(po.po_date)` → `lockPurchaseDocumentSequence(tx, "PO", periodKey)` →
  `PO-YYYYMM-NNNN` (`apps/api/src/modules/application/purchase/po/approval/approval.service.ts:68-72`,
  `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:686-737`,
  `apps/api/src/modules/application/purchase/internal/purchase.coverage.shared.ts:280-281`).
  So the November work with PO date in October already gets `PO-202610-NNNN` today.
- Exists: the closed-month rule on submit (`assertPoDateIsNotInClosedMonth`,
  `po.service.ts:1339-1348`) is off by a hotfix of 2026-11-04 (user decision,
  `approval.service.ts:133-134`). Submit accepts a PO date in an earlier month.
- Exists: the sequence table `purchase_document_sequences` keeps one `next_value` per
  (`document_type`, `period_key`); it only goes up, max 9999 per month
  (`purchase-order.shared.ts:686-728`).
- Exists: `purchase_orders.po_number` is `@unique`, `VarChar(20)`, nullable until `ORDERED`
  (`apps/api/prisma/schema.prisma:1819`).
- Exists: amend works on `ORDERED` and `PARTIALLY_RECEIVED`
  (`apps/api/src/modules/application/purchase/po/amend/amend.service.ts:32-33`). It changes lines,
  quantities, prices, charges, and terms. It does not change `po_date` or `po_number`. The amend
  controller writes the activity log (`amend.controller.ts:16-17`). Permission keys
  `purchase:po:<category>:amend` exist per category (`packages/shared/src/rbac/permissions.ts:147`,
  `:159`, `:171`).
- Affected: the PO list filter by month and year reads `po_date`
  (`po.service.ts:389-421`, `:470-473`). A changed PO date moves the PO to the other month in the
  list.
- Affected: the integration API for the QC app reads a PO by its number:
  `GET /:po_number` (`apps/api/src/modules/integration/purchase-order/purchase-order.route.ts:17`,
  `purchase-order.service.ts:128`). The list returns `updated_at`
  (`purchase-order.service.ts:69`). A changed number breaks a lookup that the QC app stored
  with the old number.
- Affected: `qc` incoming, handover, and lot reads show `po.po_number` through the PO relation
  (`apps/api/src/modules/application/qc/incoming/incoming.service.ts:224`,
  `qc/handover/handover.service.ts:876`, `qc/internal/qc.shared.ts:387`). They follow the new
  number with no change, because they join by id.
- Affected: forecast RM shows and sorts by `po_number`
  (`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:907-958`,
  `rm-forecast.reset.shared.ts:37`). It follows the new number with no change.
- Affected: the web app shows `po_number` in 17 non-test files under `apps/web/src`. The PO form
  date field is `DatePickerForm name="po_date"`
  (`apps/web/src/features/purchase/po/components/form/po-editor.tsx:268`).
- Not found: a history table for old PO numbers, and a manual PO number input.
- Practice: ERP systems keep a document number stable after the order is confirmed. Odoo makes the
  PO reference read-only after confirm; editing it needs an add-on
  ([Odoo Apps: editable_name_knk](https://apps.odoo.com/apps/modules/17.0/editable_name_knk)).
- Practice: when a change gives a document a new sequence number, the old number is treated as
  deleted, recorded in the audit trail with a reason, and never reused
  ([Oracle PeopleSoft: Changing or Deleting Documents with Document Sequence Numbers](https://docs.oracle.com/cd/F96358_01/fscm92pbr51/eng/fscm/fare/ChangingorDeletingDocumentswithDocumentSequenceNumbers-9f6413.html)).
- Practice: a manual number interrupts the sequence; the system then counts from the custom value
  ([Procurify: PO numbers](https://success.procurify.com/hc/en-us/articles/115010349747)).

Recommendation: keep the automatic number for new POs. Add one "change PO month / number" action
on a numbered PO, with a required reason, an audit record of the old and new values, and the old
number kept as a lookup alias for the integration API. Reason: the sources treat a confirmed PO
number as a controlled document key, and the QC app looks up POs by number.

### Weak points of the request

1. The first part already works. A DRAFT with a PO date in October gets `PO-202610-NNNN` at
   `ORDERED` (`approval.service.ts:68-72`). The open gap is only a PO that already has a number.
2. A free manual number can collide with the sequence. Example: the October counter is at 12 and a
   user types `PO-202610-0050`. When the counter reaches 50, the next approve fails on the unique
   index. The design must move the counter or check the number.
3. The QC app stores PO numbers. A rename without an alias breaks its `GET /:po_number` lookup.
4. A changed PO date moves the PO to another month in the list and in the month reports. This is
   the purpose, but it also changes numbers that people already reported for that month.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing staff | Change the PO date and the PO number of a numbered PO | `purchase:po:<fragrance\|import\|local>:amend` (existing, `packages/shared/src/rbac/permissions.ts:147`, `:159`, `:171`) | The PO category of the key | implemented |
| Purchasing staff | Create and edit a draft (date rules BR2–BR5 apply) | `purchase:po:<category>:write` (existing) | The PO category of the key | implemented |
| QC app (integration client) | Read a PO by its current or a retired number | existing integration scopes (`purchase-order.route.ts:15-17`) | PO category per scope | implemented |

No new permission key (Q6). A system position passes every permission check.

## Scope

In scope:
- Month rule for the PO date of every PO: a PO whose WO allocations come from one month is locked
  to that month; any other PO is free within past months up to the current business month.
- Default PO date of a new draft from Add To PO, from the WO month.
- Add To PO merges only into a draft of the same month.
- One action "Ubah Tanggal/Nomor PO" on an `ORDERED` PO without receipt or QC incoming: new PO
  date, automatic or manual PO number, required reason, history with the retired number.
- The integration API finds a PO by a retired number.

Out of scope:
- A different number prefix for WO POs and manual POs. The user expects it later (session
  2026-11-25); it needs its own discovery.
- Receipt numbers (`RCV-...`), an accounting period close, and edits on `PARTIALLY_RECEIVED`,
  `RECEIVED`, or `CANCELLED` POs.

## Business rules

Terms: **change action**: the `po_date` and `po_number` fields of the existing amend request (`PATCH /:slug/amend`), entered in the section "Tanggal & Nomor PO" of the "Ubah PO" sheet (design D1). Its reason is the amend reason. **Business day** and **business month** use `Asia/Jakarta`
(`packages/shared/src/lib/period-month.ts:11`, `currentPeriodMonth`). **WO-locked PO**: a PO
with at least one WO allocation, where every allocated WO has the same month and year; that
month is its **WO month**. A PO with WO lines and manual lines is WO-locked when its WOs share one
month. **Free PO**: a PO without WO allocations (source `MANUAL`), or a PO whose WOs come from
two or more months.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | At `ORDERED`, the PO number is `PO-<YYYYMM of po_date>-<next sequence of that month>`. | `approval.service.ts:68-72`; request | service | replaced by [po-number-format](../po-number-format/README.md) (implemented) |
| BR2 | The PO date of a WO-locked PO must be in its WO month. This holds at draft save, at submit or publish, and in the change action. | user 2026-11-25 ("dari WO sesuaikan dengan WO bulan apa itu"; Q-lock) | service + form | implemented; removed by [po-date-lock](../po-date-lock/README.md) BR4 (planned) |
| BR3 | The PO date of a free PO must be in a past month or the current business month; a later month is rejected. This holds at draft save, at submit or publish, and in the change action. | user Q12, Q-manual, Q-mixed | service + form | implemented; kept for `Ubah PO` only by [po-date-lock](../po-date-lock/README.md) BR5 (planned) |
| BR4 | A new draft from Add To PO gets the PO date from the WO month: the current business day when the WO month is the current business month, the last day of the WO month when it is earlier, and day 1 of the WO month when it is later. | user Q5, Q9, Q-future | service | implemented; replaced by [po-date-lock](../po-date-lock/README.md) BR1 (planned) |
| BR5 | Add To PO merges a WO only into a draft of the same supplier and currency whose PO date month equals the date that BR4 gives; otherwise it creates a new draft. | user Q10 | service | implemented |
| BR6 | The change action runs only on a PO with status `ORDERED` that has no purchase receipt and no QC incoming. | user Q3 | service | implemented |
| BR7 | The actor of the change action needs the `amend` key of the PO category. | user Q6 | route + service | implemented |
| BR8 | When the change action moves the PO date to another month and no manual number is given, the PO gets the next sequence number of the new month. | user Q1 | service | replaced by [po-number-format](../po-number-format/README.md) (implemented) |
| BR9 | When the PO date month does not change and no manual number is given, the PO number does not change. | derived from Q1 | service | replaced by [po-number-format](../po-number-format/README.md) (implemented) |
| BR10 | A manual PO number matches `PO-YYYYMM-NNNN`, its `YYYYMM` equals the new PO date month, `NNNN` is 0001–9999, and no current or retired PO number has the same value. After the save, the sequence of that month is at least `NNNN + 1`. | user Q2; weak point 2 | service + DB unique | replaced by [po-number-format](../po-number-format/README.md) (implemented) |
| BR11 | A replaced PO number is retired: it is never given again, and the integration API returns the PO with its current number for a retired number, with the v1 response shape unchanged. | user Q4, design r1 F2; Oracle practice | registry primary key + service | implemented |
| BR12 | The change action needs a reason (the amend reason, max 500). The history stores the old and new PO date, the old and new PO number, the reason, the actor, and the time; the activity log records the change. | user Q7; S02 | service + controller | implemented |
| BR13 | A free PO with WO lines that moves to another month passes the one-active-PO-per-RM check of the new month (BR-1 of the PO module); a manual PO skips it, as today. | user Q8; `po.service.ts:1273-1288` | service | implemented |
| BR14 | The change action needs the current PO version; a stale version gets 409. A request that changes neither the date nor the number is rejected. | D12; amend pattern | service | implemented |

## Acceptance criteria

Dates assume today = 2026-11-25 (business day), unless the row says otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a draft with PO date 2026-10-31 and the October sequence at next value 13, when it is approved, then its number is `PO-202610-0013` | `/purchase/po/$slug` | service test |
| AC2 | BR2 | Given a draft whose only WO is October 2026, when the user saves PO date 2026-11-25, then 422 "Tanggal PO harus di bulan WO (Oktober 2026)" | `/purchase/po/new`, `/purchase/po/$slug/edit` | route test |
| AC3 | BR2 | Given an `ORDERED` WO-locked PO of October with PO date 2026-10-31, when the change action sets 2026-10-15, then the date is saved and the number stays the same (BR9) | `/purchase/po/$slug` Ubah PO | service test |
| AC4 | BR2 | Given a PO with one October WO line and one manual line, when the user saves PO date 2026-11-02, then 422 (WO-locked) | `/purchase/po/new`, `/purchase/po/$slug/edit` | route test |
| AC5 | BR3 | Given a manual draft, when the user saves PO date 2026-09-10, then it is saved | `/purchase/po/new`, `/purchase/po/$slug/edit` | route test |
| AC6 | BR3 | Given a manual draft, when the user saves PO date 2026-12-01, then 422 "Tanggal PO tidak boleh di bulan setelah bulan berjalan" | `/purchase/po/new`, `/purchase/po/$slug/edit` | route test |
| AC7 | BR3 | Given a draft with WOs of October and November, when the user saves PO date 2026-09-30, then it is saved (free PO) | `/purchase/po/new`, `/purchase/po/$slug/edit` | route test |
| AC8 | BR4 | Given no draft for the supplier, when Add To PO runs for an October 2026 WO, then the new draft has PO date 2026-10-31 | `/purchase/candidates/*` | service test |
| AC9 | BR4 | Given a November 2026 WO, when Add To PO runs, then the PO date is 2026-11-25 | `/purchase/candidates/*` | service test |
| AC10 | BR4 | Given a December 2026 WO, when Add To PO runs, then the PO date is 2026-12-01 | `/purchase/candidates/*` | service test |
| AC11 | BR4 | Given now = 2026-11-30T22:00Z (2026-12-01 05:00 WIB) and a December 2026 WO, when Add To PO runs, then the PO date is 2026-12-01 | `/purchase/candidates/*` | service test |
| AC12 | BR5 | Given a draft of the same supplier and currency with PO date 2026-11-20, when Add To PO runs for an October WO, then a new draft with PO date 2026-10-31 is created and the November draft does not change | `/purchase/candidates/*` | service test |
| AC13 | BR5 | Given a draft of the same supplier and currency with PO date 2026-10-31, when Add To PO runs for another October WO, then the WO joins that draft | `/purchase/candidates/*` | service test |
| AC14 | BR6, BR8 | Given manual `ORDERED` PO `PO-202611-0007` with PO date 2026-11-03, no receipt, and the October sequence at 13, when the change action sets 2026-10-15 with reason "PO Open Oktober", then the number is `PO-202610-0013`, the October sequence is 14, and the November sequence does not change | `/purchase/po/$slug` Ubah PO | service test |
| AC15 | BR6 | Given a `PARTIALLY_RECEIVED` PO, when the change action runs, then 422 and nothing changes | `/purchase/po/$slug` Ubah PO | route test |
| AC16 | BR6 | Given an `ORDERED` PO with one QC incoming, when the change action runs, then 422 and nothing changes | `/purchase/po/$slug` Ubah PO | route test |
| AC17 | BR7 | Given an actor with `purchase:po:local:amend` only, when the change action runs on a fragrance PO, then 403 | `/purchase/po/$slug` Ubah PO | route test |
| AC18 | BR3 | Given a manual `ORDERED` PO, when the change action sets 2026-12-02, then 422 | `/purchase/po/$slug` Ubah PO | route test |
| AC19 | BR9 | Given manual `PO-202611-0007` with PO date 2026-11-03, when the change action sets 2026-11-20 with no manual number, then the number stays `PO-202611-0007` and no sequence changes | `/purchase/po/$slug` Ubah PO | service test |
| AC20 | BR10 | Given the October sequence at 13, when the change action sets PO date 2026-10-15 and manual number `PO-202610-0050`, then the number is saved and the October sequence is 51; the next October approval gets `PO-202610-0051` | `/purchase/po/$slug` Ubah PO | service test |
| AC21 | BR10 | Given PO date 2026-10-15, when the manual number is `PO-202611-0050`, then 422 (month differs); when it is `PO-2026-10-50`, then 422 (format) | `/purchase/po/$slug` Ubah PO | route test |
| AC22 | BR10 | Given another PO holds `PO-202610-0005`, when the manual number is `PO-202610-0005`, then 409 "Nomor PO sudah dipakai" | `/purchase/po/$slug` Ubah PO | route test |
| AC23 | BR11 | Given AC14 is done, when the QC app calls `GET /po/PO-202611-0007`, then 200 with `po_number` `PO-202610-0013` | - | route test |
| AC24 | BR11 | Given `PO-202611-0007` is retired, when another PO gets the manual number `PO-202611-0007`, then 409 | `/purchase/po/$slug` Ubah PO | route test |
| AC25 | BR12 | Given a valid change, when the reason is empty or only spaces, then 400 with the field error on `reason` (the existing amend body validation; CODE be r1 F1); when the reason is "PO Open Oktober", then the history shows the old and new values, the reason, the actor, and the time | `/purchase/po/$slug` Ubah PO | route test + QA black box |
| AC26 | BR13 | Given a free `ORDERED` PO with RM X from WOs of two months and another active non-manual PO holds RM X in October, when the change action moves it to October, then 422 naming that PO | `/purchase/po/$slug` Ubah PO | service test |
| AC27 | BR14 | Given two users read the PO at version 5, when both send the change action, then the first gets 200 and the second gets 409 stale | `/purchase/po/$slug` Ubah PO | route test |
| AC28 | BR14 | Given PO date and number as stored, when the change action sends the same values, then 422 "Tidak ada perubahan" | `/purchase/po/$slug` Ubah PO | route test |
| AC29 | BR2 | Given a draft made before this change, with its only WO in October 2026 and PO date 2026-11-10, when the user submits or publishes it, then 422 on `po_date` "Tanggal PO harus di bulan WO (Oktober 2026)" and the status stays `DRAFT` | `/purchase/po/$slug` | route test |
| AC30 | BR2 | Given the draft of AC29, when the user opens Edit draft, picks 2026-10-31 (the picker allows only October 2026), saves, and submits, then the submit succeeds | `/purchase/po/$slug/edit` | QA black box |
| AC31 | BR3 | Given now = 2026-11-30T18:00Z (2026-12-01 01:00 WIB) and a manual draft, when the user saves PO date 2026-12-01, then it is saved (the current business month is December 2026, not the UTC month) | `/purchase/po/new` | route test |

QA scope: report needed: black box AC1–AC31, white box BR1–BR14 (endpoint, screen, and form change).

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Number squatting | A user sets a manual number far ahead (`PO-202610-9999`) | The sequence moves to 10000 and the next October approval gets 409 "melebihi batas"; the history names the actor and the reason | BR10, BR12 | service test | implemented; the cap is now 999999 ([po-number-six-digits](../po-number-six-digits/README.md) BR3, AB3) |
| AB2 | Double submit | The same change sent twice, or in parallel | One effect; the second gets 409 stale | BR14, S11 | route test | implemented |
| AB3 | Parallel renumber | Two POs move to October in parallel | Two different numbers from the locked sequence; no duplicate | BR8, D13 | service test | implemented |
| AB4 | Cross-scope edit | An actor without the PO category key sends the change for that PO | 403; nothing changes | BR7, S05 | route test | implemented |
| AB5 | Number in the draft body | A client sends `po_number` in the draft replace body | The field is ignored or rejected; only the change action writes it | BR10, S10 | route test | implemented |
| AB6 | Reuse of a retired number | A user tries a retired number to impersonate an old PO for the QC app | 409 | BR11 | route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D11 | The application never deletes a registry row; FK `po_id` `ON DELETE CASCADE` (user decision O6) | The application deletes only drafts, which have no number; `Restrict` broke 50 test cleanups and the dev reset script |
| D12 | The change rides on amend: `expected_version` and a `version` bump | One transaction with the other amend fields; existing stale flow |
| D13 | Registry `purchase_order_numbers`: primary key on `po_number` (a number is given once, ever), unique `current_po_id` + CHECKs for the current row, trigger `purchase_orders_number_registry` routes every `po_number` write through the registry (plan finding: 19 test files write numbers directly); lock the sequence rows of the old and new month in `period_key` order before any number write | Database constraint for the invariant (design r1 F1); retired-number check and manual-number write never race |
| S02 | Before and after values in the `AMENDED` change row, activity log `UPDATE` | Existing amend audit |
| S05 | `amend` key per PO category | Q6 |
| H06 | Every contract change is additive | Integration clients and older web builds keep working |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | request; Problem and impact |
| C2 | Actors, permissions, scope | Clear | Q6 |
| C3 | Scope and non-goals | Clear | Q3, mixed-WO answer |
| C4 | Rules and examples | Clear | BR1–BR14, AC1–AC31 |
| C5 | Data, lifecycle, delete strategy | Clear | Q4 (retired numbers kept, never deleted), Q7 (history) |
| C6 | States and transitions | Clear | Q3: change action on `ORDERED` without receipt or QC incoming; no status change |
| C7 | UX flow and list mode | Clear | Q11: one dialog on the PO detail; no new list (list mode N/A) |
| C8 | Edge, failure, abuse cases | Clear | AB1–AB6, AC11, AC27 |
| C9 | Integrations and background work | Clear | Q4: integration lookup by retired number; no job |
| C10 | Non-functional, privacy, compliance | Clear | Q7 audit; no personal data |
| C11 | Impact on modules and the contract | Clear | findings |
| C12 | Terminology | Clear | WO-locked PO, free PO, retired number defined above |
| C13 | Completion signal | Clear | AC1–AC31 |

## Clarifications

### Session 2026-11-25

- Q1 Number after a month change → new automatic number from the new month sequence; the old number is retired.
- Q2 Manual number format → `PO-YYYYMM-NNNN`, `YYYYMM` = PO date month, unique; the sequence moves past it.
- Q3 Status for the change → `ORDERED` without receipt (and without QC incoming).
- Q4 Old number → kept as an alias for the integration lookup.
- Q5 Add To PO default PO date → from the WO month.
- Q6 Permission → existing `amend` key per category.
- Q7 Reason → required, stored in the history.
- Q8 One active PO per RM in the target month → reject with a message.
- Q9 Past WO month → last day of the WO month.
- Q10 Merge → only into a draft of the same month.
- Q11 UX → one dialog "Ubah Tanggal/Nomor PO".
- Q12 Range of a moved PO date → past months up to the current month (now: free POs only).
- Q13 Future WO month → first "today"; replaced by Q-future.
- User note → "Kalau dari WO sesuaikan dengan WO bulan apa itu; kalau manual bebas dipilih PO untuk bulan apa."
- Q-lock WO PO month → locked to the WO month, also in the change action.
- Q-future Future WO month → day 1 of the WO month (replaces Q13).
- Q-manual Manual PO range → past months up to the current month (not next months).
- Q-mixed-lines PO with WO lines and manual lines → WO rule.
- Q-mixed-months PO with WOs of several months → manual PO rule. The user expects WO POs and manual POs to get different numbers later (out of scope).
- Q-where Rules at draft save and submit too → yes: the month rules hold at draft save, submit or publish, and the change action (confirmed at the Ready stop).

### Design session 2026-11-25

- D1 Place of the action → the user: "Ubah PO" already exists; put it there. The date and number become the first section of the "Ubah PO" sheet and ride on the amend request.
- D2 Eligibility in the UI → the server sends `number_change_block` (`STATUS`, `HAS_RECEIPT`, `HAS_QC_INCOMING`, or null).
- D3 Wizard date field → the picker allows only the days of the rule, with helper text; the server still rejects.
- D4 Integration → first: list and detail add `retired_po_numbers`. Replaced after design r1 F2 (the v1 response schema is `.strict()`, H06): the v1 shape stays; only the lookup by a retired number is added.
- D5 Number input → automatic preview with a toggle "Isi nomor manual"; the prefix `PO-YYYYMM-` follows the picked date.

## Ready

Ready: 2026-11-25, user (solo). Q-where confirmed at the Ready stop: the month rules hold at draft save, submit or publish, and the change action. Next: SA writes the `ui.md` requirements (screens exist).
