# QC special test required per item (Wajib uji khusus)

Status: implemented (branch `feature/item-s12d-followups`, plan c of 4, tier Full; [plan](../../../plans/2026-12-22-qc-special-test-required.md))
Owner modules: backend `apps/api/src/modules/application/item/`, `apps/api/src/modules/application/qc/incoming/`; contract `packages/shared/src/item/`, `packages/shared/src/qc/incoming/`; frontend `apps/web/src/features/item/`, `apps/web/src/features/qc/incoming/`
Base path: `/api/app/item`, `/api/app/qc`
Plans: pending (`feature-plan`)
Builds on: [special-test](../special-test/README.md). Its rules stay; this change adds the item flag of issue
[#1028](https://github.com/mandalikaitdeveloper/erp-mwsh/issues/1028).

## Purpose

QC ticks "Ada uji khusus" per lot in "Cek Kualitas" today. QC can skip a special test for an item that needs one, and ERP
keeps no record that the item needs it. This change adds the item flag "Wajib uji khusus". For a flagged item, the check
must hold at least one special test.

## Problem and impact

- **Problem.** The special test tick is a form-only field (`apps/web/src/features/qc/incoming/incoming-decision-form.schema.ts:50`).
  The server receives only the optional `special_tests` array (`packages/shared/src/qc/incoming/incoming-decision.schema.ts:119-123`)
  and forces nothing. A check of an item that needs a leak test can be saved with the visual test only.
- **Who has it.** QC staff (save the check), Kepala QC (decides the lot), item editors (keep the item master),
  Purchasing (claims to the supplier rely on the test).
- **Outcome.** An item editor marks an item "Wajib uji khusus". Every check of a lot of that item that offers the special
  test shows the tick on and locked, and the server refuses a save without a special test.
- **Success signal.** On a flagged item, a check without a special test is refused by the API (422), also when the web
  is bypassed. Unflagged items behave as today.
- **Non-goals.** A list of default test names per item (an inspection plan per item). A bulk flag action in the item list
  (ASSUMPTION A1). A flag on an item that cannot arrive through a PO. Other QC flows (Goods Issue, Penyerahan, lot release).
- **Affected.** `items` (one column), item create, update, CSV import and export, item activity log, the RM side panel
  and the FG Builder; the QC Incoming check (service rule, detail response, "Cek Kualitas" dialog).

## Codebase findings

- Decision source: issue #1028 and [special-test README](../special-test/README.md) Clarifications ("a flag per RM item
  later, issue #1028"), both by Kujangga, 2026-12-21. No ADR exists for it (checked every branch, 2026-12-22). Since
  S12b, RM and FG are types of the one `items` master (`apps/api/prisma/schema.prisma:4812`).
- Purchasable items: `purchasableItemWhere` = not in Trash and (type RM, or type FG with `plan_purchase`)
  (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:348-352`). The PO line picker uses it
  (`purchase/po/item-options/item-options.service.ts:35-43`).
- Flag precedent: `plan_purchase` (migration `20261129130000_item_purchase_data`: column with default false, mirror on
  `items_archive`, CHECK `items_plan_purchase_fg_check`); retention copies the flags (`item/retention/item-retention.service.ts:63-67`).
- Item update keeps `plan_purchase` when omitted (`item.service.ts:679`) and resets `is_others` when omitted (`:672`).
- Item activity log: `item-log.service.ts:6-19` `TRACKED_FIELDS` (item README BR17, AC20).
- CSV: `packages/shared/src/item/import/import.schema.ts:9-17` (OTHERS for both types, PLAN PURCHASE for FG); the upsert
  COALESCEs flags (`item/import/bulk/bulk.upsert.ts:264-295`).
- Web: RM side panel `features/item/rm/components/rm-item-form-sheet.tsx` (Others at `:235`); FG Builder
  `features/item/fg/builder/components/fg-builder-step-detail.tsx:44`, review `fg-builder-step-review.tsx:66`.
- Integration catalog uses an explicit select and a strict response (`modules/integration/catalog/fg/fg.service.ts:14-23`):
  the new column does not leak.
- Lot → item: `QCLot.item_id` (`schema.prisma:3709`). The incoming detail builds `special_plan` and
  `special_test_blockers` in `qc/incoming/internal/incoming-decision-view.shared.ts:130-137`.
- Where the special test is offered: web `offered = stage === "FIRST" && samplePlan !== null`
  (`incoming-decision-forms.ts:198`); special-test BR16: a check with a new sample has its own tests; a follow-up that
  reuses the sample has none (`incoming-decision-rules.shared.ts:218-222`). Server refusals: tests on REJECT_LOT or on a
  reuse follow-up (`:168-170`), tests on a lot without a plan (422 `QC_SPECIAL_TEST_NOT_ALLOWED`, `:236-239`), a test
  without a version while no Default Uji Khusus exists (422 `QC_SPECIAL_DEFAULT_MISSING`, `:181-184`).
- The tick is disabled when no Default Uji Khusus exists and the user lacks `qc:incoming:sampling-choose`
  (`components/special-test-card.tsx:86`, `:99`).
- Dev data (`flamboyan`): 73 items (49 RM, 8 FG with `plan_purchase`, 16 FG without); 0 QC lots.
- Practice: SAP QM activates the goods-receipt inspection in the material master; the inspection plan per material holds
  the characteristics. The inspector does not decide whether a characteristic is inspected
  ([SAP Learning](https://learning.sap.com/learning-journeys/configuring-sap-s-4hana-quality-management/describing-quality-management-at-goods-receipt)) `[Likely]`.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Item editor | Set or clear the flag on an RM item | `item:rm:write` | all items | implemented |
| Item editor | Set or clear the flag on an FG item with Rencanakan Pembelian | `item:fg:write` | all items | implemented |
| QC staff | Save a check of a flagged item with a special test | `qc:incoming:decide` + the category scope of the PO | PO category | implemented |

## Scope

In scope:
- The item flag, its form fields, CSV column, list response, and activity log.
- The server rule and the locked tick in "Cek Kualitas".

Out of scope:
- Default test names per item, a bulk flag action, a flag filter in the item list (ASSUMPTION A1).
- Goods Issue, Penyerahan, and lot release: they need no flag.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An item has the flag "Wajib uji khusus", default off. Only a purchasable item holds it: an RM item, or an FG item with Rencanakan Pembelian. | Issue #1028; Kujangga 2026-12-21; user 2026-12-22 | DB CHECK, service | implemented |
| BR2 | The RM side panel shows the flag. The FG Builder shows it only while Rencanakan Pembelian is on. Turning Rencanakan Pembelian off clears the flag. | User 2026-12-22 (Kujangga decision) | form, service | implemented |
| BR3 | An item edit that changes the flag writes an activity log entry with the old and new value. | Item README BR17 | service | implemented |
| BR4 | The item CSV has the column `SPECIAL TEST REQUIRED` (RM and FG). Export writes `Ya` or `Tidak`. Import sets it; on an FG row without `PLAN PURCHASE` a `Ya` is a row error. | Precedent `OTHERS`, `PLAN PURCHASE` (`import.schema.ts:9-17`) | `@erp/shared`, import | implemented |
| BR5 | When a check offers the special test (a check with a new sample and a sampling plan) for a lot of a flagged item, "Ada uji khusus" shows on and locked, with the hint "Item ini wajib uji khusus". | Issue #1028; user 2026-12-22 | web | implemented |
| BR6 | The server refuses a check of a flagged item without a special test with 422 `QC_SPECIAL_TEST_REQUIRED`, when the check offers the special test and its result is not REJECT_LOT. | User 2026-12-22 (server enforces) | service | implemented |
| BR7 | The flag does not apply to a lot without a sampling plan, to a REJECT_LOT result, or to a follow-up that reuses the first sample. These save as today. | User 2026-12-22; special-test BR16 | service | implemented |
| BR8 | For a flagged item while no Default Uji Khusus exists, a user without `qc:incoming:sampling-choose` cannot save the check: 422 with the message "Item ini wajib uji khusus. Minta Kepala QC menetapkan Default Uji Khusus." A user with the key chooses a version. | User 2026-12-22; `special-test-card.tsx:86` | service, web | implemented |
| BR9 | The server reads the flag at save time. A flag that changes after the dialog opened applies at save; the dialog shows the 422 message and reloads the lot. | Coverage C6 (L459) | service, web | implemented |
| BR10 | A lot of an unflagged item keeps today's behavior: QC ticks per lot. | Issue #1028 | – | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given RM item `RM-01`, when a user with `item:rm:write` saves it with "Wajib uji khusus" on, then the item response holds `special_test_required: true` | `/item/rm` | API test |
| AC2 | BR1 | Given FG item `FG-01` without Rencanakan Pembelian, when the client sends `special_test_required: true`, then the answer is 422 and nothing changes | – | API test |
| AC3 | BR2 | Given FG item `FG-02` with both flags on, when the editor turns Rencanakan Pembelian off and saves, or the bulk action `PATCH /item/fg/plan-purchase` turns it off, then `special_test_required` is false in both cases | `/item/fg` | API test, UI test |
| AC4 | BR3 | Given the edit of AC1, when the user opens the item activity log, then it shows `special_test_required false -> true` (the log writes a field change as `field "old" -> "new"`) | `/item/rm` | API test |
| AC5 | BR4 | Given the RM export after AC1, then the row of `RM-01` has `SPECIAL TEST REQUIRED` = `Ya`; an import row of an FG without `PLAN PURCHASE` and `Ya` is a row error | `/item/rm` | API test |
| AC6 | BR5 | Given a lot of 500 units of `RM-01` with a sampling plan, when QC opens "Cek Kualitas", then "Ada uji khusus" is on, locked, and shows the hint | `/qc/incoming/$slug` | UI test, QA black box |
| AC7 | BR6 | Given the lot of AC6, when a client saves the check with result Release and no `special_tests`, then the answer is 422 `QC_SPECIAL_TEST_REQUIRED` and no decision is stored | – | API test |
| AC8 | BR6 | Given the lot of AC6 and a Default Uji Khusus, when QC saves the check with one special test, then the answer is 201 and the check holds the test | – | API test |
| AC9 | BR7 | Given the lot of AC6, when QC saves the check with result REJECT_LOT and no special test, then the answer is 201 | – | API test |
| AC10 | BR7 | Given a lot of `RM-01` without a sampling plan, when QC saves the check without a special test, then the answer is 201 | – | API test |
| AC11 | BR8 | Given the lot of AC6, no Default Uji Khusus, and a user without `qc:incoming:sampling-choose`, when the user saves the check, then the answer is 422 with the message of BR8 | `/qc/incoming/$slug` | API test |
| AC12 | BR9 | Given the dialog of AC6 open on an unflagged item, when an editor turns the flag on and QC then saves without a special test, then the answer is 422 `QC_SPECIAL_TEST_REQUIRED` | – | API test |
| AC13 | BR10 | Given a lot of an unflagged item, when QC saves the check without the tick, then the answer is 201 as today | – | existing special-test tests |

QA scope: report needed (joint QA of the branch): black box AC1–AC13, white box BR1–BR10.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Bypass the lock | A client omits `special_tests` for a flagged item through the API | 422 `QC_SPECIAL_TEST_REQUIRED`; no decision | BR6 | API test | implemented |
| AB2 | Flag on a non-purchasable item | A client sets the flag on an FG without Rencanakan Pembelian, by API or CSV | 422 or a row error; DB CHECK as the last guard | BR1, BR4 | API test | implemented |
| AB3 | Flag change by a QC user | A QC user without `item:rm:write` sends an item update | 403 | BR1 | existing item route tests | implemented |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | issue #1028 |
| C2 | Actors, permissions, scope | Clear | item write keys; QC decide key; PO category scope (plan d) |
| C3 | Scope and non-goals | Clear | user 2026-12-22; ASSUMPTION A1 |
| C4 | Rules and examples | Clear | BR1–BR10, AC1–AC13 |
| C5 | Data, lifecycle, delete strategy | Clear | one column on `items`; Trash and retention copy it like `plan_purchase` |
| C6 | States and transitions | Clear | BR9 |
| C7 | UX flow and list mode | Clear | RM side panel, FG Builder, "Cek Kualitas"; no new list |
| C8 | Edge, failure, and abuse cases | Clear | BR7, BR8, AB1–AB3 |
| C9 | Integrations and background work | Clear | catalog strict select; no job |
| C10 | Non-functional | Clear | activity log (BR3) |
| C11 | Impact on modules and the contract | Clear | `@erp/shared` item and QC schemas, migration |
| C12 | Terminology | Clear | "Wajib uji khusus", "Uji Khusus" (special-test README) |
| C13 | Completion signal | Clear | AC1–AC13 |

## Clarifications

### Session 2026-12-22

- Q: Which items can hold the flag, and what does it do in "Cek Kualitas"? → A: Any item that can arrive through a PO;
  flag on → tick on and locked; other items keep the per-lot tick (user).
- Q: How strict? → A: The server enforces it on every check that offers the special test; no Default Uji Khusus → 422
  with a message; a lot without a plan → the flag does not apply (user).
- Q: Where is the flag set, and by whom? → A: The user asked to follow Kujangga's decision. No ADR exists; issue #1028
  and the special-test Clarifications (Kujangga, 2026-12-21) put it on the item master, after the SAP QM material master
  practice. Applied: BR1, BR2, Actors.
- ASSUMPTION A1: no bulk flag action and no list filter; CSV and the forms only. The start bundle shows it.

### Session 2026-12-22 (build)

- BE-SEC-01: the bulk plan-purchase off action logs the SKUs whose flag was cleared. The CSV import logs only a batch
  summary (`apps/api/src/modules/application/item/import/import.controller.ts:34`), so a cleared flag there has no per-item
  entry (accepted).
- The FG Builder clears the flag in the form when Rencanakan Pembelian turns off (BR2): both the switch and the confirm "Matikan".
- The flag has no list column (ASSUMPTION A1). Its report key follows a host column of the list
  (`apps/web/src/features/item/components/item-report-keys.ts`):
  - FG list: the column `plan_purchase` (Rencanakan Pembelian) maps to the keys `plan_purchase`, `special_test_required`.
  - RM list: the column `others` (Others) maps to the keys `is_others`, `special_test_required`.
  The CSV export and the print hold `SPECIAL TEST REQUIRED` when the host column shows.

## Ready

Ready: 2026-12-22, user (Mikael).

### SA hand-off note (2026-12-22)

- SA executor: claude:claude-opus-5-5 (this session, orchestrator).
- Self-review SA: every BR1–BR10 has an AC; AC2, AC5, AC7, AC11, AC12 are negative examples; AB1–AB3 cover the bypass,
  the wrong item, and the wrong role. Every number was checked against its rule. Result: pass.
- Open for ARC: (1) the column, its CHECK with `plan_purchase`, and the `items_archive` mirror; (2) the lot field in the
  Incoming detail response (not on the strict `PurchaseItemRefSchema`); (3) where the server rule runs in
  `checkLot`/`planDecision` and its error code; (4) the CSV column and the import row error.
- SA part A (`ui.md`, 2026-12-22): Screen flow, Screen design decisions, Elements, and Permission matrix written; every
  Elements row names its data and AC; no empty matrix cell. Result: pass.
- Next: ARC (Mikael).
