# PO and receipt number with six digits

Status: implemented ([plan](../../../plans/2026-11-26-po-number-six-digits.md))
Owner modules: backend `apps/api/src/modules/application/purchase/`, contract `packages/shared/src/purchase/po/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase` (no new endpoint)
Plans: [2026-11-26-po-number-six-digits](../../../plans/2026-11-26-po-number-six-digits.md)

Replaced rules: [po-number-format](../po-number-format/README.md) (implemented) replaces BR1, BR6, BR7, and BR3 for PO numbers. The Purchase receipt rules (BR2, BR3) stay. The Status cells of the replaced rows say so.

## Purpose

The monthly sequence part of the purchase order (PO) number and the Purchase receipt number
changes from 4 to 6 digits. The monthly capacity rises from 9999 to 999999 documents per type.
Existing numbers stay as they are. An old PO number changes to 6 digits only through the
existing PO number change of the amend action.

## Problem and impact

- Problem: the sequence part has 4 digits. The sequence stops at 9999 documents per month and
  type, and the user wants the 6-digit form (user Q1: "Kapasitas + format").
- Who has it: Purchasing users who issue PO and Purchase receipt numbers; the QC app reads PO
  numbers through the integration API.
- Outcome: every new PO number is `PO-YYYYMM-NNNNNN`. Every new Purchase receipt number is
  `RCV-YYYYMM-NNNNNN`. Up to 999999 numbers per month and type.
- Success signal: the first PO approved after the release in a month with last number
  `PO-202611-0123` gets `PO-202611-000124`. A list sorted by PO number shows
  `PO-202611-0123` before `PO-202611-000124`.
- Non-goals: a backfill of existing numbers (user Q2); a number change for a Purchase receipt;
  a new action that changes many numbers at once (user Q4); a change to other document
  numbers (`SO-`, `SUP-`, stock documents).
- Affected modules and data: `purchase` (approval, amend, receipt, list sort), `qc/incoming`
  (reads `receipt_number`), `integration/purchase-order` (reads `po_number`),
  `forecast/rm` (open PO lines sorted by `po_number`). Tables `purchase_orders`,
  `purchase_receipts`, `purchase_document_sequences`, `purchase_order_numbers`.

## Codebase findings

- Exists: one formatter builds PO and RCV numbers with `padStart(4, "0")`
  (`apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:787-794`).
  Approval uses it (`purchase/po/approval/approval.service.ts:71-75`); amend uses it through
  `takePurchaseDocumentNumber` (`purchase/po/amend/amend.service.ts:104`).
- Exists: a second RCV formatter with its own `padStart(4, "0")` and a `next_value <= 9999`
  guard (`purchase/internal/purchase.coverage.shared.ts:276-294`).
- Exists: the cap 9999 for both document types in `incrementLockedSequence`
  (`purchase-order.shared.ts:724-727`, message "Nomor dokumen bulan ini sudah melebihi batas (9999)").
- Exists: the sequence is an integer per `(document_type, period_key)`
  (`apps/api/prisma/schema.prisma:2355-2371`). A width change needs no sequence reset.
- Exists: `PurchaseOrderNumberSchema` accepts only 4 digits
  (`packages/shared/src/purchase/po/po-date-rule.ts:78-82`). Two users: the amend request
  (`packages/shared/src/purchase/po/amend/amend.schema.ts:51`) and the amend audit in the
  response (`packages/shared/src/purchase/po/po.schema.ts:396`). The audit holds old 4-digit
  numbers, so a 6-only schema breaks the audit response. The request and the stored form need
  two schemas.
- Exists: `purchaseOrderNumberYyyymm` (`slice(3, 9)`) and `manualNumberSequence` (`slice(10)`)
  read both widths correctly (`po-date-rule.ts:85`, `purchase/po/amend/amend.utils.ts:116`).
- Exists: the number registry `purchase_order_numbers` holds every PO number ever given. The
  trigger `purchase_orders_number_registry` retires the old number on a change
  (`apps/api/prisma/migrations/20261125050202_purchase_order_numbers/migration.sql:48-75`).
  The integration detail resolves a retired number (AC23 of po-number-edit,
  `apps/api/src/test/integration/purchase-order.routes.test.ts:180`). Uniqueness is per string:
  `PO-202611-0123` and `PO-202611-000123` do not collide today.
- Exists: the number change block. A number changes only in status `ORDERED` without a
  Purchase receipt and without a non-cancelled QC incoming
  (`purchase-order.shared.ts:843-856`).
- Exists: string sort on `po_number` in the PO list (`sort_by: "po_number"`,
  `packages/shared/src/purchase/po/po.schema.test.ts:921`; `purchase/po/po.service.ts:460`),
  the retired-number list (`po.service.ts:314`), and the RM forecast open PO lines
  (`forecast/rm/internal/rm-forecast.read.shared.ts:952`). No sort on `receipt_number` found.
- Exists: the amend form takes 4 digits (`apps/web/src/features/purchase/po/components/actions/amend-po-number.tsx:76-82`:
  `maxLength={4}`, `slice(0, 4)`, label "Empat digit nomor PO";
  `amend-drawer.tsx:98`: `/^\d{4}$/`, "Isi 4 digit nomor PO").
- Exists: column widths. `po_number`, `receipt_number`, and the registry key are `VarChar(20)`
  (`schema.prisma:1821, 2290, 2380`). `PO-YYYYMM-NNNNNN` has 16 characters and
  `RCV-YYYYMM-NNNNNN` has 17. No migration for width.
- Exists: the integration API path parameter accepts any string of 1–20 characters
  (`packages/shared/src/integration/purchase-order/purchase-order.schema.ts:25`).
- Affected tests: `po.flag-off-publish.test.ts:115` (`/^PO-\d{6}-\d{4}$/`),
  `receipt.fixtures.test.ts:51-52` (length 18), `po-date-rule.test.ts:113-145`.
- Not found: a Purchase receipt number change action. Old RCV numbers stay 4 digits forever.
- Exists (found in live QA, 2026-11-26): `purchase_orders.po_number` holds legacy formats from imports. A clone of the
  development database held 81 of 107 numbers outside `PO-YYYYMM-NNNN`: `POI99999999999` (45), `POL99999999999` (16),
  `PRO99999999999` (9), `FOM99999999-999` (7), and others. The stored-number schema of the amend audit accepted only
  `PO-YYYYMM-NNNN` (main) or both `PO-` widths (this branch), so an amend of a legacy number saved the change, answered
  500, and every later detail read of that PO answered 500 (ZodError on `PersistedAmendPayloadSchema`,
  `purchase-order.mapper.shared.ts:481`).
- Not found: a format check of `po_number` on the QC app side (outside this repo).
- Practice: text sort of zero-padded numbers is correct only at one fixed width. `"000124" < "0123"`
  in text order, because `'0' < '1'` at the fifth character. Source: string comparison in
  JavaScript and PostgreSQL text order (deterministic for ASCII digits). [Certain]
- Recommendation: one width rule in `@erp/shared` (stored form: 4 or 6 digits; new and manual
  form: 6 digits), one backend formatter for PO and RCV, the cap 999999, a numeric sort key
  (month, sequence value), and a numeric-equivalence check on the manual number.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Purchasing approver | Approve a PO; the PO gets a 6-digit number | Existing approve key, unchanged | Existing PO category scope | implemented |
| Purchasing user with amend key | Change a PO number to a 6-digit manual number | Existing amend key of the category, unchanged | Existing PO category scope | implemented |
| Warehouse or Purchasing user | Post a Purchase receipt; it gets a 6-digit RCV number | Existing receipt key, unchanged | Existing | implemented |
| Integration client (QC app) | Read a PO by its current or retired number | Existing integration scope, unchanged | Existing PO category scope | implemented |

No new permission key.

## Scope

In scope:
- 6-digit sequence part for new PO numbers and new Purchase receipt numbers.
- Cap 999999 per month and type.
- 6-digit manual number in the amend PO number change.
- Numeric-equivalence check of the manual number against current and retired PO numbers.
- Numeric sort by PO number (month, then sequence value).
- Read of old 4-digit numbers everywhere they appear today.

Out of scope:
- Backfill of old numbers (user Q2).
- A Purchase receipt number change (no such action exists).
- A bulk "change to 6 digits" action (user Q4).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | A new PO number has the form `PO-YYYYMM-NNNNNN`, with `NNNNNN` from `000001` to `999999`. This covers the approval number and the automatic number of an amend to another month. | user Q1, Q2 | service | replaced by [po-number-format](../po-number-format/README.md) (implemented) |
| BR2 | A new Purchase receipt number has the form `RCV-YYYYMM-NNNNNN`, with `NNNNNN` from `000001` to `999999`. | user Q3 | service | implemented |
| BR3 | The monthly sequence of each document type stops at 999999. The next request gets 409 and changes nothing. The PO message becomes "Nomor dokumen bulan ini sudah melebihi batas (999999)"; the RCV message stays "Nomor receipt bulanan sudah habis" (`purchase.coverage.shared.ts:291`). | user Q1 | service + DB CHECK | implemented for the Purchase receipt number; replaced for the PO number by [po-number-format](../po-number-format/README.md) |
| BR4 | The sequence continues across the width change: the next number of a month is the current `next_value`, with no reset. | `schema.prisma:2355-2371` | service | implemented |
| BR5 | Existing PO and RCV numbers stay unchanged and stay readable in detail, list, search, print, amend audit, and the integration API. This covers the 4-digit `PO-YYYYMM-NNNN` numbers and every legacy format the data holds (for example `POI…`, `POL…`, `PRO…`, `FOM…`, `OFM…`). | user Q2; live QA 2026-11-26 (Q2 finding) | contract + service | implemented |
| BR6 | A manual PO number in the amend has exactly 6 sequence digits: `PO-YYYYMM-NNNNNN`, `NNNNNN` from `000001` to `999999`. Its `YYYYMM` equals the month of the PO date (po-number-edit BR10). | user Q7 | contract + form | replaced by [po-number-format](../po-number-format/README.md) (implemented) |
| BR7 | An old 4-digit PO number changes to 6 digits only through the existing amend number change, under the existing block (status `ORDERED`, no Purchase receipt, no non-cancelled QC incoming). The old number becomes a retired number. | user Q4; `purchase-order.shared.ts:843-856` | service | replaced by [po-number-format](../po-number-format/README.md) (implemented) |
| BR8 | A manual PO number is rejected when its month and sequence value equal a current or retired number of another PO, in either width. The same PO may take its own number in the other width. | user Q5 | service + DB trigger | implemented |
| BR9 | A sort by PO number orders by month, then by the numeric sequence value, for both widths. | user Q6 | service | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given no PO sequence row for `202612`, when the approver approves a PO with PO date 2026-12-03, then its number is `PO-202612-000001` (16 characters) | `/purchase/po` | service test |
| AC2 | BR1, BR4 | Given the last PO number of `202611` is `PO-202611-0123` (`next_value` 124), when the approver approves a PO with PO date 2026-11-26, then its number is `PO-202611-000124` | `/purchase/po` | service test |
| AC19 | BR1 | Given the PO approval is off and no PO sequence row for `202612`, when the user submits a PO with PO date 2026-12-04, then the PO is `ORDERED` with number `PO-202612-000001` | `/purchase/po` | service test |
| AC20 | BR2 | Given a posted Purchase receipt `RCV-202612-000001` and the `202612` RCV `next_value` 2, when the receipt is reversed in December 2026, then the reversal number is `RCV-202612-000002` | `/purchase/po/<slug>` | service test |
| AC21 | BR5, BR7 | Given an ORDERED PO with the legacy number `POI20261003001`, PO date 2026-10-03, without receipt and QC incoming, when the user amends it with manual number `PO-202610-000013`, then the response is 200, the number is `PO-202610-000013`, `POI20261003001` is retired, and `GET /api/app/purchase/po/<slug>` answers 200 with the amend audit `POI20261003001` → `PO-202610-000013` | `/purchase/po/<slug>` | route test |
| AC3 | BR1 | Given an `ORDERED` PO without WO lines, `PO-202611-0123`, PO date 2026-11-10, and `202610` `next_value` 51, when the user amends the PO date to 2026-10-31 without a manual number, then the number is `PO-202610-000051` | `/purchase/po/<slug>` | service test |
| AC4 | BR2 | Given no RCV sequence row for `202612`, when a Purchase receipt is posted on 2026-12-02, then its number is `RCV-202612-000001` (17 characters) | `/purchase/po/<slug>` | service test |
| AC5 | BR3 | Given the `202612` PO `next_value` is 999999, when the approver approves a PO dated 2026-12-05, then its number is `PO-202612-999999` | - | service test |
| AC6 | BR3 | Given the `202612` PO `next_value` is 1000000, when the approver approves a PO dated 2026-12-05, then the response is 409 "Nomor dokumen bulan ini sudah melebihi batas (999999)" and the PO keeps its status and has no number | - | service test |
| AC7 | BR3 | Given the `202612` RCV `next_value` is 1000000, when a Purchase receipt is posted on 2026-12-05, then the response is 409 `PURCHASE_DOCUMENT_SEQUENCE_EXHAUSTED` "Nomor receipt bulanan sudah habis" and no receipt is created | - | service test |
| AC8 | BR5 | Given a `RECEIVED` PO `PO-202610-0050` with receipt `RCV-202610-0007`, when a user opens the PO detail and the integration client calls `GET /purchase-orders/PO-202610-0050`, then both return 200 with `PO-202610-0050`, and the receipt shows `RCV-202610-0007` | `/purchase/po/<slug>` | route test |
| AC9 | BR5 | Given an amend audit with `po_number` before `PO-202611-0123` and after `PO-202611-000123`, when a user opens the PO history, then the response is 200 and shows both numbers | `/purchase/po/<slug>` | route test |
| AC10 | BR6 | Given an `ORDERED` PO with PO date 2026-11-20 and `202611` `next_value` 125, when the user amends with manual number `PO-202611-000200`, then the number is `PO-202611-000200` and `next_value` is at least 201 | `/purchase/po/<slug>` | route test |
| AC11 | BR6 | Given the same PO, when the user sends manual number `PO-202611-0200`, then the response is 400 `VALIDATION_ERROR` on `po_number` "Format nomor PO: PO-YYYYMM-NNNNNN" (shared schema at the route) | `/purchase/po/<slug>` | route test + shared test |
| AC12 | BR6 | Given the same PO, when the user sends `PO-202611-000000` or `PO-202611-1000000`, then the response is 400 `VALIDATION_ERROR` on `po_number` with the same message | - | shared test |
| AC13 | BR6 | Given the amend form, when the user types 4 digits and saves, then the field shows "Isi 6 digit nomor PO" and no request is sent | `/purchase/po/<slug>` | web logic test |
| AC14 | BR7 | Given an `ORDERED` PO `PO-202611-0123` without receipt and QC incoming, when the user amends with manual number `PO-202611-000123`, then the number is `PO-202611-000123`, `PO-202611-0123` is retired, and the integration call `GET /purchase-orders/PO-202611-0123` returns that PO | `/purchase/po/<slug>` | route test |
| AC15 | BR7 | Given a `RECEIVED` PO `PO-202610-0050`, when the user amends with manual number `PO-202610-000050`, then the response is 422 on `po_number` with the existing blocked text and the number stays `PO-202610-0050` | `/purchase/po/<slug>` | route test |
| AC16 | BR8 | Given PO A has current number `PO-202611-0123`, when the user amends PO B (PO date in November 2026) with manual number `PO-202611-000123`, then the response is 409 on `po_number` "Nomor PO sudah dipakai" | `/purchase/po/<slug>` | route test |
| AC17 | BR8 | Given PO A had `PO-202611-0124` and it is now retired, when the user amends PO B with `PO-202611-000124`, then the response is 409 on `po_number` "Nomor PO sudah dipakai" | - | route test |
| AC18 | BR9 | Given three POs in November 2026 with numbers `PO-202611-0123`, `PO-202611-000124`, and `PO-202611-000050`, and one PO `PO-202610-0999`, when the user sorts the PO list by PO number ascending, then the order is `PO-202610-0999`, `PO-202611-000050`, `PO-202611-0123`, `PO-202611-000124` | `/purchase/po` | service test |

QA scope: report needed: black box AC1–AC21, white box BR1–BR9.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Equivalent number race | Two amends in parallel give two POs one sequence value in the two widths; or two direct SQL inserts into `purchase_order_numbers` of `PO-202611-0123` (PO A) and `PO-202611-000123` (PO B) run in parallel | Amend: one success, the other 409 "Nomor PO sudah dipakai". SQL: one commits, the other fails with 23505. No month holds two POs with one sequence value | D13, D14 | route test + parallel SQL test | implemented |
| AB2 | Old format by direct API | A client sends manual number `PO-202611-0123` to the amend endpoint, bypassing the form | 400 `VALIDATION_ERROR` on `po_number`; the number does not change | S10 | route test | implemented |
| AB3 | Cap bypass by manual number | A client sends manual number `PO-202611-999999` to push the sequence past the cap | The number is saved; the next automatic number gets 409 at the cap (BR3); no number above 999999 exists | S10, BR3 | service test | implemented |
| AB4 | Cross-scope read | An integration client without the FRAGRANCE scope asks a retired 4-digit FRAGRANCE number | 404 `NOT_FOUND`, as today | S09 | existing route test | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D13, D14 | BR8: a service check after the lock of the sequence row of the month, plus a guard trigger with an advisory lock per normalized number on `purchase_order_numbers`; not a unique index and not a `btree_gist` exclusion constraint | The same PO may hold both widths (current and retired), so a unique index refuses a valid row. The repo has trigger-check precedent (`purchase_order_charge_choice_check`) and no `btree_gist` extension ([data.md](data.md)) |
| - (BR9) | A trigger-filled sort key `po_number_sort` with an index, instead of a raw SQL sort expression or a column collation | Prisma `orderBy` cannot sort by an expression; the repo has trigger precedent (`purchase_orders_number_registry`) and no generated-column or ICU collation precedent; the trigger covers every writer, test fixtures included |
| H06 | Response number schema widens (4 or 6 digits); the amend request narrows to 6 digits | Old numbers stay in audit responses (BR5); the web app changes in the same branch |
| - (BR5) | No backfill of numbers | User Q2; the number change block protects printed receipt and QC documents |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user Q1 |
| C2 | Actors, permissions, scope | Clear | Existing keys and scopes; no new key (Codebase findings) |
| C3 | Scope and non-goals | Clear | user Q2, Q3, Q4 |
| C4 | Rules and examples | Clear | BR1–BR9, AC1–AC21 |
| C5 | Data, lifecycle, delete strategy | Clear | No backfill (user Q2); registry keeps retired numbers (migration `20261125050202`) |
| C6 | States and transitions | Clear | Unchanged; number change block stays (`purchase-order.shared.ts:843`) |
| C7 | UX flow and list mode | Clear | Amend form input only; list mode unchanged |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB4, AC6, AC7, AC15–AC17 |
| C9 | Integrations and background work | Clear | ERP side accepts any 1–20 character number (`integration/purchase-order/purchase-order.schema.ts:25`); the QC app pulls and shows PO data (user); not built yet; it must take `po_number` as text of up to 20 characters (user, Clarifications) |
| C10 | Non-functional, privacy, compliance | Clear | `VarChar(20)` fits 16 and 17 characters; audit keeps old numbers (S02) |
| C11 | Impact on modules and the contract | Clear | `@erp/shared` number schemas, purchase, qc/incoming read, integration read, forecast/rm sort |
| C12 | Terminology | Clear | "PO number", "Purchase receipt" (`docs/product-context.md`); "retired number" from po-number-edit |
| C13 | Completion signal | Clear | AC1–AC21 |

## Clarifications

### Session 2026-11-26

- Q: Job type → A: feature, tier escalated to Full (both tracks, shared contract used by both apps, cross-module reads) (user + agent)
- Q1: Why 6 digits? → A: capacity and format; the cap rises to 999999 (user)
- Q2: Old 4-digit numbers? → A: first "change all old numbers"; after the agent showed the number change block and the missing RCV alias: "Data baru 6, lama bisa di edit dan jadi 6 digit" — no backfill; new numbers 6 digits; an old PO number changes through edit (user)
- Q3: RCV too? → A: PO and RCV (user)
- Q4: Path for an old PO number → A: the existing amend number change, under the existing block (user)
- Q5: Same value, other width, other PO → A: reject, except the same PO (user)
- Q6: Sort in a mixed month → A: numeric sort per month (user)
- Q7: Manual input width → A: 6 digits only (user)
- Q: Ready → A: ya (user)
- Live QA correction (2026-11-26): legacy formats are existing numbers under BR5; the stored-number schema of the amend audit accepts any stored number (1–20 characters); AC21 added. The manual number stays `PO-YYYYMM-NNNNNN` (BR6)
- Design correction (code facts, no rule change): the RCV cap keeps its own message and code (`purchase.coverage.shared.ts:291`); a manual number with the wrong format gets 400 from the shared schema at the route (`amend.route.ts:15`, `amend.number.routes.test.ts:142`), not 422; the sequence CHECK `next_value BETWEEN 1 AND 10000` (`migrations/20260811160000_purchase_po_open_plan1/migration.sql:279`) needs a migration for BR3
- Q: Does the QC app check the PO number format? → A: the QC app pulls the PO data from the ERP after the QC incoming is confirmed, and shows it for its own process (user). The integration API sends `po_number` only; no `receipt_number` leaves the ERP (`apps/api/src/modules/integration/purchase-order/`)
- Q: Does the QC app source exist? → A: not built yet (user). A1 closes: the QC app is built after this change. Its requirement: store and show `po_number` as text of up to 20 characters, with no fixed digit count, the same bound as `integration/purchase-order/purchase-order.schema.ts:25`

## Ready

Ready: 2026-11-26, user — the Definition of Ready holds (`feature-discovery` step 7). No ASSUMPTION is open.

Next: SA (`ui.md` requirements for the amend number input, `feature-design` step 6 part A).

## Open questions

- None.
