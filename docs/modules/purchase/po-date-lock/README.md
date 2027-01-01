# PO date lock

Status: implemented ([plan](../../../plans/2027-01-01-po-date-lock.md))
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Plans: [2027-01-01-po-date-lock](../../../plans/2027-01-01-po-date-lock.md)

## Purpose

The PO date (`Tanggal PO`, `po_date`) of a new Draft PO is the Asia/Jakarta day on which the draft is created. The date is
locked while the PO is a draft. A correction goes only through the existing change action `Ubah PO` on an `ORDERED` PO, with a
reason. The PO detail also shows the creation date and time (`Tanggal Dibuat`, `created_at`), so the Purchase team can compare
the two dates.

## Problem and impact

- **Problem.** A Draft PO from a Recommendation approval gets a PO date from its WO month, not from the day it is created
  (po-number-edit BR4, `packages/shared/src/purchase/po/po-date-rule.ts:70`). A draft from a December WO that is created on
  5 January gets 31 December. A draft from a February WO gets 1 February. The manual form fills today but lets the user
  pick any allowed day (`apps/web/src/features/purchase/po/components/form/po-editor-defaults.ts:121`). The user does not know
  which date is the real one, and the detail does not show the creation date.
- **Who has it.** The Purchase team (buyers) and the approvers who read the PO date, the PO number, and the `Estimasi Tiba` of
  each item line.
- **Effects of the PO date today.** (1) The date part and the sequence period of the PO number at `ORDERED`, for example `POL20270105001` (`approval.service.ts:87`, po-number-format BR3, BR4).
  (2) The month filters of the PO list. (3) One active PO per item per month (po-qc-items BR11). (4) `Estimasi Tiba` of an item
  line = PO date + the supplier lead time of the item (`po.service.ts:365-413`, `purchase-order.mapper.shared.ts:305-308`).
- **Outcome.** One clear meaning: the PO date is the creation day of the draft, the system sets it, and only `Ubah PO` corrects it.
  No rule on the WO month refuses any action.
- **Success signal.** A new draft from a WO shows the same day in `Tanggal PO` and `Tanggal Dibuat`. No user gets the
  422 "Tanggal PO harus di bulan WO" again.
- **Non-goals.** (1) The `Estimasi Tiba` formula stays PO date + lead time (user 2027-01-01: "fokus ke tanggal PO dulu").
  (2) No change to the PO number format (po-number-format). (3) No data migration of stored PO dates. (4) No change to
  the rule of one active PO per item per month (po-qc-items BR11). (5) No change to the statuses or to who may run `Ubah PO`.
- **Affected modules and data.** `purchase/po` (draft create and replace, submit and approve, `Ubah PO`, split, merge, move
  and supplier change, detail), `forecast` Recommendation approval (the Draft PO writer in
  `purchase/po/recommendation-approval/`), `@erp/shared` PO date rule and PO request schema. Column `purchase_orders.po_date`
  and `purchase_orders.created_at` exist; no new column.

## Codebase findings

- Exists: `created_at` on every PO, set by the database at insert, also for a draft from the Recommendation approval.
  It already drives the draft deadline `Batas Ordered` (`apps/web/src/features/purchase/po/po-process-deadline.ts:25`) and the
  lower bound of `Tanggal Bayar` (`payment-form.schema.ts:28`), both read as the Asia/Jakarta day.
- Exists: `ordered_at` and `ordered_by` are set at `ORDERED`; the approval does not change `po_date` (`approval.service.ts:92`).
- Affected, draft create: `po_date = body.po_date ?? todayUtc()` (`po.service.ts:2409`); `todayUtc` is the UTC day, not the
  Asia/Jakarta day (`po.service.ts:2329`). Between 00:00 and 07:00 WIB it gives the day before.
- Affected, draft replace: `po_date = body.po_date ?? po.po_date` (`po.service.ts:3034`), so a draft save can move the date.
- Affected, Recommendation approval: `draftPoDateOf` → `addToPoDefaultDate` (`recommendation-approval.write.shared.ts:187-214`).
- Affected, the WO month rule `assertPurchaseOrderDateAllowed` (`internal/purchase-order.shared.ts:1126-1137`), called at draft
  create (`po.service.ts:2423`), draft replace (`po.service.ts:3047`), submit and approve (`approval.service.ts:84`, `:269`),
  `Ubah PO` (`amend.service.ts:337`), split (`split.service.ts:218`), merge (`merge.service.ts:361`), and move and supplier change
  (`supplier-change.service.ts:493`). The same function also holds the "not after the current month" rule (po-number-edit BR3).
- Affected, web: the PO date field of the draft form (`po-editor-sections.tsx`, `po-date-rule-hint.ts:31-37` locks the picker
  to the WO month), the PO detail summary shows only `Tanggal PO` (`po-detail-summary.tsx:28`), the header shows the PO date
  (`po-detail-header.tsx:81`), and `Ubah PO` uses the same hint (`amend-drawer.tsx`, `amend-po-number.tsx`).
- Affected, copies: split and move drafts copy the origin header, PO date included (`draft-action.create.shared.ts:25`); a
  revision split creates PO B as `ORDERED` with the PO date of PO A (`revision/split-ab.apply.shared.ts:292`).
- Not affected: the one-active-PO-per-item-per-month check skips lines with a Recommendation allocation (BR26,
  `po.service.ts:2015-2021`). `assertPoDateIsNotInClosedMonth` has no caller (`po.service.ts:2085`).
- Not found: no screen shows `created_at` on the PO detail.
- Practice: SAP fills the purchasing document date (`EKKO-BEDAT`) with the current date when the PO is created, and an automatic
  PO takes the system date ([SAP Note 2552411](https://userapps.support.sap.com/sap/support/knowledge/en/2552411)).
- Practice: Business Central fills the Order Date with the current date; the expected receipt date is the order date plus the
  lead time ([Microsoft Learn](https://learn.microsoft.com/en-ca/dynamics365/business-central/purchasing-date-calculation-for-purchases)).
- Practice: Odoo keeps the confirmation date `date_approve` as a separate read-only field, set at confirmation
  ([Odoo 18 source](https://sources.debian.org/src/odoo/18.0.0%2Bdfsg-2/addons/purchase/models/purchase_order.py)).
- Practice: Dynamics 365 (public sector) recalculates the line delivery date from the confirmation date and the lead time
  ([Microsoft Learn](https://learn.microsoft.com/en-us/dynamics365/finance/public-sector/po-delivery-date)).
- Recommendation: set the PO date from `created_at` on the server, lock it on every draft write, remove the WO month check from
  every action, keep `Ubah PO` as the only correction path, and show `created_at` on the detail. No migration is needed.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Buyer | Create and save a Draft PO; cannot set the PO date | existing PO `write` key of the PO category | PO category | implemented |
| Buyer with `amend` | Correct the PO date of an `ORDERED` PO with `Ubah PO` | existing PO `amend` key of the PO category (po-number-edit BR7) | PO category | implemented |
| Reader of the PO | See `Tanggal PO` and `Tanggal Dibuat` on the detail | existing PO `read` key of the PO category | PO category | implemented |

No new permission key.

## Scope

In scope:
- The PO date of every new Draft PO: manual form and Recommendation approval.
- The lock of the PO date on every draft write.
- The removal of the WO month rule from every PO action.
- `Tanggal Dibuat` on the PO detail.

Out of scope:
- The `Estimasi Tiba` formula (non-goal 1).
- Stored PO dates of existing POs (BR7).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A new Draft PO gets the PO date = the Asia/Jakarta calendar day of its `created_at`. This holds for the manual form and for the Recommendation approval. A PO date that the client sends is not used. | user 2027-01-01 ("kunci tanggal PO"; "hari saat draft PO terbentuk"); SAP and Business Central practice | service | implemented |
| BR2 | The PO date does not change while the PO has status `DRAFT` (a `Revisi` draft included) or `PENDING_APPROVAL`. A draft save keeps the stored PO date. The draft form shows the PO date as read-only text. | user 2027-01-01 ("kunci tanggal PO") | service + form | implemented |
| BR3 | The only path that changes the PO date is `Ubah PO` on an `ORDERED` PO, with its existing conditions: no purchase receipt, no QC incoming, the `amend` key, and a reason in the history (po-number-edit BR6, BR7, BR12). | user 2027-01-01 ("koreksi lewat Ubah PO") | service | implemented (unchanged) |
| BR4 | No rule on the WO month refuses an action. Draft create, draft save, submit, approve, `Ubah PO`, split, merge, move, and supplier change accept a PO date in any month of the WO. This replaces po-number-edit BR2 and BR4. | user 2027-01-01 ("pastikan tidak menjadi blocker") | service + form | implemented |
| BR5 | `Ubah PO` still refuses a PO date in a month after the current business month, with 422 "Tanggal PO tidak boleh di bulan setelah bulan berjalan" (po-number-edit BR3, kept). | po-number-edit BR3; ASSUMPTION A4 | service + form | implemented (unchanged) |
| BR6 | The PO detail shows `Tanggal Dibuat`: the Asia/Jakarta date and time of `created_at`, for every status, next to `Tanggal PO`. | user 2027-01-01 ("tampilkan juga data kapan PO di created") | form (detail) | implemented |
| BR7 | A PO created before this release keeps its stored PO date. An open draft with a WO month date keeps it until `Ubah PO` corrects it after `ORDERED`. | user 2027-01-01 (Q1 answer "1") | none (no migration) | implemented |
| BR8 | A new draft of a split, a move, or a supplier change copies the PO date of its origin PO. A revision split keeps the PO date of PO A for PO B. | ASSUMPTION A1; `draft-action.create.shared.ts:25`, `split-ab.apply.shared.ts:292` | service | implemented (unchanged) |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a WO of December 2026 in a Recommendation unit, when the approver approves it on 2027-01-05 10:00 WIB, then the new Draft PO has PO date 2027-01-05 (not 2026-12-31) | `/purchase/po/$slug` | service test |
| AC2 | BR1 | Given a WO of February 2027, when the approver approves it on 2027-01-05 10:00 WIB, then the new Draft PO has PO date 2027-01-05 (not 2027-02-01) | `/purchase/po/$slug` | service test |
| AC3 | BR1 | Given the clock at 2027-01-04T19:30:00Z (2027-01-05 02:30 WIB), when a buyer creates a manual draft, then its PO date is 2027-01-05 (not 2027-01-04) | `/purchase/po/new` | service test |
| AC4 | BR1 | Given the clock at 2027-01-05 10:00 WIB, when a client creates a manual draft with `po_date` 2026-12-20, then the stored PO date is 2027-01-05 | - | route test |
| AC5 | BR2 | Given a Draft PO with PO date 2027-01-05, when the buyer saves the draft on 2027-01-08 with `po_date` 2027-01-02, then the stored PO date stays 2027-01-05 | `/purchase/po/$slug/edit` | route test |
| AC6 | BR2 | Given a Draft PO, when the buyer opens the edit form, then the PO date shows as read-only text and no date picker exists for it | `/purchase/po/$slug/edit` | UI test |
| AC7 | BR4 | Given a Draft PO with PO date 2027-01-05 and only WO lines of December 2026, when the buyer submits it and the approver approves it, then both succeed, no 422 "Tanggal PO harus di bulan WO" appears, and the PO number of a local supplier starts with `POL20270105` (po-number-format BR3) | `/purchase/po/$slug` | route test |
| AC8 | BR3, BR4 | Given an `ORDERED` PO with PO date 2027-01-05, WO lines of December 2026, no receipt, and no QC incoming, when the buyer runs `Ubah PO` with PO date 2026-12-20 and a reason, then the PO date becomes 2026-12-20 and the history stores the old and new date with the reason | `/purchase/po/$slug` Ubah PO | route test |
| AC9 | BR5 | Given an `ORDERED` PO on 2027-01-05, when the buyer runs `Ubah PO` with PO date 2027-02-03, then the response is 422 on `po_date` "Tanggal PO tidak boleh di bulan setelah bulan berjalan" and nothing changes | `/purchase/po/$slug` Ubah PO | route test |
| AC10 | BR4 | Given a Draft PO with PO date 2027-01-05 and WO lines of December 2026, when the buyer splits it, moves a line, changes the supplier, or merges it with another draft, then the action succeeds without a WO month refusal | `/purchase/po/$slug` | service test |
| AC11 | BR6 | Given a Draft PO created at 2027-01-05 10:15 WIB, when a reader opens its detail, then the detail shows `Tanggal PO` 5 Januari 2027 and `Tanggal Dibuat` with the date 5 Januari 2027 and the time 10.15 | `/purchase/po/$slug` | UI test |
| AC12 | BR6 | Given an `ORDERED` PO created at 2026-12-28 09:00 WIB with PO date 2026-12-20 after `Ubah PO`, when a reader opens its detail, then `Tanggal PO` shows 20 Desember 2026 and `Tanggal Dibuat` shows 28 Desember 2026 09.00 | `/purchase/po/$slug` | UI test |
| AC13 | BR7 | Given an open Draft PO stored before the release with PO date 2026-12-31 and created on 2027-01-03, when the release runs and the buyer saves the draft, then the PO date stays 2026-12-31 | `/purchase/po/$slug/edit` | route test |
| AC14 | BR8 | Given a Draft PO with PO date 2027-01-05, when the buyer splits it on 2027-01-08, then the new draft has PO date 2027-01-05 and `Tanggal Dibuat` 2027-01-08 | `/purchase/po/$slug` | service test |

QA scope: report needed: black box AC1–AC14, white box BR1–BR8.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Backdated draft | A client sends `po_date` on draft create or draft save to move the PO number date or the one-active-PO month | The server ignores or refuses the value; the stored PO date is the creation day or stays unchanged | BR1, BR2, S10 | route test (AC4, AC5) | implemented |
| AB2 | Date change without trace | A user changes the PO date outside `Ubah PO` | No draft, submit, or approve path writes `po_date`; only `Ubah PO` does, with a reason and a history row | BR2, BR3, S02 | route test (AC5, AC8) | implemented |
| AB3 | Cross-category read | An actor without the read key of the PO category requests the detail | 403 or 404 as today; `Tanggal Dibuat` is not exposed | S05 | existing route tests | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | `po_date` stays in the draft request schema, accepted and ignored | No client gets a new 400; precedent `destination_warehouse_slug` (`po.schema.ts:248`) |
| S10 | The server sets `po_date`; a client value never reaches the column on a draft write | AB1; the PO number date and the one-active-PO month come from it |
| S02 | The only change path is `Ubah PO`, which stores a reason and a history row | BR3; po-number-edit BR12 |
| D12 | No new state and no new transition | BR2 locks a field, not a status |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2027-01-01; Problem and impact |
| C2 | Actors, permissions, scope | Clear | existing PO keys; po-number-edit BR7; no new key |
| C3 | Scope and non-goals | Clear | user 2027-01-01 ("fokus ke tanggal PO dulu"); Scope |
| C4 | Rules and examples | Clear | BR1–BR8, AC1–AC14 |
| C5 | Data, lifecycle, delete strategy | Clear | no new column; `created_at`, `po_date` exist; no migration (BR7) |
| C6 | States and transitions | Clear | BR2 (draft statuses), BR3 (`ORDERED` only); statuses unchanged |
| C7 | UX flow and list mode | Clear | BR2 read-only PO date, BR6 detail field; no new list |
| C8 | Edge, failure, and abuse cases | Clear | AC3 (WIB midnight), AC13 (old draft), AB1–AB3 |
| C9 | Integrations and background work | N/A | no job, sheet, or integration reads the draft PO date default |
| C10 | Non-functional, privacy, compliance | Clear | audit through the `Ubah PO` history (po-number-edit BR12) |
| C11 | Impact on modules and the contract | Clear | Codebase findings; `@erp/shared` PO date rule and request schema |
| C12 | Terminology | Clear | `Tanggal PO`, `Tanggal Dibuat`, `Ubah PO` exist in the UI |
| C13 | Completion signal | Clear | AC1–AC14 |

## Clarifications

### Session 2027-01-01

- Q: Does `Estimasi Tiba` of a draft item use the RM lead time? → A: verified: PO date + `item_suppliers.lead_time` of the PO supplier (test "computes each item's estimated arrival from PO date and supplier lead time" passed). (code)
- Q: Should the PO date exist only at `ORDERED`? → A: no; ERP practice keeps the PO date from the draft and stores the approval date separately (`ordered_at`). (user accepted after research)
- Q: What is "today" for the default? → A: the day the Draft PO is created, in Asia/Jakarta. (user)
- Q: The WO month rule (po-number-edit BR2)? → A: it must never block. (user: "pastikan tidak menjadi blocker")
- Q: Can the Purchase team edit the PO date of a draft? → A: no; lock it. Correct it only with `Ubah PO`. (user: "kunci tanggal PO, koreksi lewat Ubah PO")
- Q: Show the creation date? → A: yes, on the PO detail. (user)
- Q: Change the PO date of open drafts at the release? → A: no; keep them. (user: "1")
- Q (design): How does the form show the locked date? → A: read-only text with a helper line. (user)
- Q (design): Where does `Tanggal Dibuat` go on the detail? → A: right after `Tanggal PO` in the facts row. (user)
- ASSUMPTION A1: a new draft of a split, a move, or a supplier change copies the PO date of its origin PO (BR8), because it continues the origin order. The start bundle shows it.
- ASSUMPTION A2: `Tanggal Dibuat` shows date and time in Asia/Jakarta on the detail only; the list keeps `Batas Ordered`. The start bundle shows it.
- ASSUMPTION A3: an old open draft whose PO date is in a WO month keeps that date until `Ubah PO` after `ORDERED` (BR7). The start bundle shows it.
- ASSUMPTION A4: `Ubah PO` still refuses a PO date in a month after the current business month (BR5). With the lock, the rule applies only to `Ubah PO`. The start bundle shows it.

## Ready

Ready: 2027-01-01, user — the Definition of Ready holds (`feature-discovery` step 7). Next: SA (`ui.md` requirements).

SA hand-off (2027-01-01): part A self-review PASS (every answer in the docs, four ASSUMPTION rows, AC1–AC14 testable, `ui.md` with the Screen design decisions table). SA executor: this session (Opus). Open questions for ARC: none. Same holder continues as ARC (user 2027-01-01, "Lanjut di sesi ini").
