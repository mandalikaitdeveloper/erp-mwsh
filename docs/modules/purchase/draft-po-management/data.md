# Purchase — Draft PO management — Data

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../../forecast/purchase-estimate/README.md)). Text in this file about them is history.

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`. This file shows the
model and the decisions, not every column type. Global ERD: `apps/api/docs/DATABASE.md`.

Status of every item: `implemented` (plan `docs/plans/2026-12-28-purchase-draft-po-core.md`, records T63). Migrations: `20261230000200_po_change_draft_types` and `20261230000300_po_draft_core`; `PurchaseOrderBulkRequest` at `schema.prisma:2252`, `manual_priority` at `:2309`. The production database is never reset: every migration below is
data-preserving and runs with `prisma migrate deploy`.

## Model

```mermaid
erDiagram
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_ITEM : contains
    PURCHASE_ORDER_ITEM ||--o{ PO_WORK_ORDER_ALLOCATION : "WO part"
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_CHANGE : history
    PURCHASE_ORDER ||--o{ PURCHASE_APPROVAL : submissions
    PURCHASE_ORDER ||--o{ PURCHASE_ORDER_DECISION_REQUEST : "submit and approve keys"
    PURCHASE_ORDER_BULK_REQUEST }o..o{ PURCHASE_ORDER : "result names PO slugs (no FK)"
    PURCHASE_ORDER_ITEM {
        string slug
        decimal ordered_qty "0 allowed on a draft (widened CHECK)"
        decimal manual_qty
        decimal unit_price "0 allowed (existing)"
        enum manual_priority "new, nullable"
        string manual_reason
    }
    PO_WORK_ORDER_ALLOCATION {
        decimal allocated_qty
        decimal cancelled_qty
        enum work_order_priority "snapshot, null for legacy"
    }
    PURCHASE_ORDER_CHANGE {
        enum type "gains DRAFT_CREATED, DRAFT_GENERATED, DRAFT_UPDATED"
        string po_item_id "null on DRAFT_* rows (new CHECK)"
        json before
        json after
        string reason
    }
    PURCHASE_ORDER_BULK_REQUEST {
        string idempotency_scope
        uuid idempotency_key
        string request_hash
        json response "null until the first complete run"
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `PurchaseOrderItem` (`purchase_order_items`) | A PO line. New nullable column `manual_priority` (`RMWorkOrderPriority`) | `purchase_order_items_quantity_check` widened: `ordered_qty >= 0` (was `> 0`); every other clause unchanged | existing | implemented |
| `PurchaseOrderChange` (`purchase_order_changes`) | Domain history of a PO (S17: append-only). New types `DRAFT_CREATED`, `DRAFT_GENERATED`, `DRAFT_UPDATED` | new CHECK `purchase_order_changes_draft_row_check`: `type NOT IN ('DRAFT_CREATED','DRAFT_GENERATED','DRAFT_UPDATED') OR po_item_id IS NULL` | existing `@@index([po_id, created_at])` serves the history read | implemented |
| `PurchaseOrderBulkRequest` (`purchase_order_bulk_requests`, new) | Idempotency of a bulk submit: the claim of the key before any draft effect, then the whole result of the first complete run | `@@unique([idempotency_scope, idempotency_key])`; CHECK `purchase_order_bulk_requests_hash_check`: `char_length(request_hash) = 64` | the unique index | implemented |
| `PurchaseOrderDecisionRequest` (`purchase_order_decision_requests`) | Existing submit and approve idempotency. A bulk submit writes one row per submitted draft (scope `po:<po id>:submit:<actor id>`, the bulk key) | existing `@@unique([idempotency_scope, idempotency_key])` (`schema.prisma:2239`) | existing | implemented |
| `POWorkOrderAllocation` (`po_work_order_allocations`) | WO part of a line; the Priority snapshot | existing (`po_work_order_allocations_recommendation_pair_check`) | existing | implemented, unchanged |
| `PurchaseApproval` (`purchase_approvals`) | Submissions and decisions; the latest decision gives the tab "Revision" | existing `@@unique([purchase_order_id, submission_no])` serves the latest-decision lookup | existing | implemented, unchanged |
| `RecommendationLegacyUnit` (`recommendation_legacy_units`) | The legacy set; read by the Kandidat WO Lama page | existing | existing | implemented, unchanged |

`purchase_order_bulk_requests` columns: `id` (uuid), `idempotency_scope` (varchar 100: `po-bulk-submit:<actor id>`),
`idempotency_key` (uuid), `request_hash` (varchar 64), `response` (JSON, nullable: the bulk response without `replayed`),
`created_at`. No foreign key: one row names up to 100 PO, and a later draft delete must not touch it.

Row lifecycle ([flow.md](flow.md#bulk-submit)): the request inserts the row with `response` null in its own short
transaction before any draft effect (the claim of the key). After the draft loop, one conditional update
`SET response = <result> WHERE id = <row id> AND response IS NULL` stores the result; the first writer wins, and a second run
reads the stored value. `response` changes only from null to a value, never again. A row with `response` null means a run
is in progress or stopped after the claim; a resend with the same hash runs the loop again. No extra CHECK is needed: the
null state is a valid state, and the conditional update is the only writer of `response`.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `PurchaseOrderChangeType` | `PurchaseOrderChangeType` in `packages/shared/src/enums.ts` | existing values plus `DRAFT_CREATED`, `DRAFT_GENERATED`, `DRAFT_UPDATED` | implemented |
| `RMWorkOrderPriority` (reused for `manual_priority`) | `RM_WORK_ORDER_PRIORITY` (`enums.ts:421`) | `PRIORITY`, `NON_PRIORITY` (unchanged) | implemented |
| – (wire only, no column) | new in `packages/shared/src/purchase/po/`: list tab, Priority summary, blocker cause, owner, action, bulk outcome | see [api.md](api.md) | implemented |

`bun scripts/check-parity.ts --strict` fails when a Prisma enum and its `@erp/shared` list differ (D06).

## Line Priority

The Priority of a line is a read, never a stored line fact for a WO line:

1. The line holds at least one allocation → the allocation snapshot. A line with a `PRIORITY` allocation reads `PRIORITY`
   (existing rule, `po.service.ts:163-175`). A legacy allocation without a snapshot reads `NON_PRIORITY` (BR4). The stored
   rows do not change.
2. The line holds no allocation → `manual_priority`, or `NON_PRIORITY` when it is null (BR19; the manual lines of today stay null).

`priority_summary` of a PO: `PRIORITY` when every line reads `PRIORITY`, `NON_PRIORITY` when every line reads `NON_PRIORITY`,
`MIXED` when both occur, `null` with 0 lines (BR4).

The invariant "a WO line never takes a manual Priority" (BR5, BR19) crosses two tables (`purchase_order_items`,
`po_work_order_allocations`), so a CHECK cannot hold it. It holds by construction instead: rule 1 never reads
`manual_priority` on a line with an allocation, so a stored value cannot change any read. The write sets `manual_priority`
to null on a line with an allocation and refuses a different Priority with 409 (api.md). This is the documented exception to
D13 for this invariant.

## History row shape

A `DRAFT_*` row is one row per save at the PO level (README D2): `po_item_id` is null, `reason` is the optional
`change_reason`, `created_by` is the actor email. `before` and `after` hold only the changed values:

```json
{ "version": 3, "header": { "expected_delivery_date": "2027-01-10" }, "lines": { "<line slug>": { "unit_price": "1500.0000" } } }
```

- `header` keys (closed list): `supplier`, `po_date`, `currency`, `exchange_rate`, `exchange_rate_date`,
  `expected_delivery_date`, `notes`, `no_additional_charges`, `vat_exempt`, `charges` (an array of `{ label, charge_type,
  percent_value, amount }`), `payment_terms` (an array of `{ percent_of_total, due_date }`).
- `lines` keys (closed list): `item` (`{ id, sku, name }`), `unit`, `ordered_qty`, `unit_price`, `manual_priority`,
  `manual_reason`, `override_reason`, `notes`, `expected_delivery_date`. A line that exists on one side only is `null` on the
  other side (line added or removed). The key is the line slug, which a replace keeps for the same item and unit
  (`po.service.ts:2414-2418`).
- Decimals are strings with the column scale, so the row keeps the exact stored value (D07).
- `DRAFT_CREATED`: `before` is `{ "version": 0 }`; `after` holds every non-empty value of the new draft.
- `DRAFT_GENERATED`: as `DRAFT_CREATED`, plus `after.unit_label`, `after.recommendation_sign_off_id`, and
  `after.approver` (`{ email, name }` of the Manager SC). `created_by` is the system actor of the approve (recommendation BR10).
- `DRAFT_UPDATED`: written only when at least one value changed. A save with no change writes no row and keeps the version
  rule of the replace.

Bounds of the stored snapshot (L458): `reason` fits `VarChar(500)` (the request bound is 500); each value comes from a column
with its own bound; a draft has at most 100 lines, 20 charges, and the existing term bound, so one row stays bounded.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `PurchaseOrderItem` (`purchase_order_items`) | `id`, `slug` | `manual_priority` depends on the line only; it is not a copy of an allocation fact (rule 1 reads the allocation) | BCNF |
| `PurchaseOrderBulkRequest` (`purchase_order_bulk_requests`) | `id`, (`idempotency_scope`, `idempotency_key`) | `response` is a stored derived value on purpose: a replay must return the first result even after the drafts changed (S11) | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `PurchaseOrder` (draft) | hard delete with an audit row (existing, `deleted-draft.service.ts:249-258`) | `purchase_order_deletion_audits.snapshot` keeps the PO, the lines, and the change rows (`deleted-draft.service.ts:101-118`) | existing; unchanged by PU1 (BR21) |
| `PurchaseOrderChange` | never deleted, except the existing draft delete, which first copies every row to the deletion audit snapshot in the same transaction | the deletion audit | S17 allows no new delete path; PU1 adds none. The `DRAFT_*` rows follow the existing draft delete |
| `PurchaseOrderBulkRequest` | never | none (one small row per bulk request) | as `purchase_order_decision_requests` (no retention job exists there) |
| `PurchaseOrderItem.manual_priority` | goes with its line | – | – |

## Migrations

Two migrations, both data-preserving. The enum values must commit before a CHECK names them (PostgreSQL refuses a new enum
value in the transaction that added it).

| Order | Migration | Change | Data effect |
|---|---|---|---|
| 1 | `<ts>_po_change_draft_types` | `ALTER TYPE "PurchaseOrderChangeType" ADD VALUE 'DRAFT_CREATED'`, `'DRAFT_GENERATED'`, `'DRAFT_UPDATED'` | none |
| 2 | `<ts>_po_draft_core` | `ALTER TABLE purchase_order_items ADD COLUMN manual_priority "RMWorkOrderPriority"` (nullable, no default, no rewrite); drop and add `purchase_order_items_quantity_check` with `ordered_qty >= 0`; add `purchase_order_changes_draft_row_check`; create `purchase_order_bulk_requests` with its unique index and hash CHECK | none: no row changes. Every stored line has `ordered_qty > 0`, so it passes the wider CHECK; every stored change row has an old type, so it passes the new CHECK |

Widened CHECK (L261, L546): `purchase_order_items_quantity_check` is the only CHECK on the changed columns
(`20260825090000_add_purchase_order_list_indexes/migration.sql:12-16`; the first version is
`20260811160000_purchase_po_open_plan1/migration.sql:265`). `unit_price >= 0` is already wide enough. The
`purchase_orders_amounts_check` accepts totals of 0. The historical fixture of
`apps/api/src/test/migration/purchase-database-contract.test.ts:53-56` builds its own old table and is not affected.

Rehearsal: run both migrations on a clone of a fresh production dump before release, and compare the row counts of
`purchase_order_items` and `purchase_order_changes` before and after (they must be equal).

## Data rules

- `purchase_order_items_quantity_check`: `ordered_qty >= 0 AND cancelled_qty >= 0 AND cancelled_qty <= ordered_qty AND
  manual_qty >= 0 AND manual_qty <= ordered_qty AND unit_price >= 0`. A line of 0 is valid only while the PO is `DRAFT`; the
  submit and approve gate refuses a line with `ordered_qty <= 0` or `unit_price <= 0` (`completeness.utils.ts:46`), and the
  amend keeps its own request bound. The status lives on `purchase_orders`, so the CHECK cannot scope it by status.
- `purchase_order_items_owner_check` (existing): a line holds exactly one of `rm_id`, `item_id` (BR8: no line without item).
- `purchase_order_changes_draft_row_check` (new): a `DRAFT_*` row has no `po_item_id`, so the replace, which deletes and
  recreates the lines, never meets a Restrict FK from a draft history row.
- `purchase_order_bulk_requests` unique (`idempotency_scope`, `idempotency_key`): one claim and one stored result per actor
  and key (S11). The claim insert comes before any draft effect, so a parallel request with the same key meets P2002 first
  and compares its `request_hash` before it changes a draft.
- `purchase_order_decision_requests` unique (`idempotency_scope`, `idempotency_key`): one submit per draft, actor, and key,
  also inside a bulk request (S11).
- `manual_priority` (new): no DB constraint; see [Line Priority](#line-priority).
