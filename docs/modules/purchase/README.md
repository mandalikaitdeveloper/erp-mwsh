# Purchase — PO approval by Position hierarchy

Status: implemented (docs/plans/2026-10-26-open-issues-batch-2.md §B)
Owner modules: backend `apps/api/src/modules/application/purchase/po/`, contract `packages/shared/src/purchase/`, frontend `apps/web/src/features/purchase/po/`
Base path: `/api/app/purchase/po`
Plans: [2026-10-26-open-issues-batch-2](../../plans/2026-10-26-open-issues-batch-2.md)
Issue: #110. Depends on the organization structure of #109 (implemented).

The rest of the purchase module keeps its legacy docs: `docs/App/purchase/PRD.md`,
`docs/App/purchase/business-flow.md`, `apps/api/docs/application/purchase/`. This folder holds
only the approval hierarchy. The legacy files get one cross-link line, no new content.

Related: the Work Order approval signature snapshot and the candidates approver boxes are designed in [`../forecast/wo-signature/`](../forecast/wo-signature/README.md) (implemented).

Related: the PO cancel of a line with a unit conversion (allocation `cancelled_qty` in the item unit, close, repair migration) is in [`po-cancel-allocation-unit/`](po-cancel-allocation-unit/README.md) (designed).

Related: the PO number format per PO category (`POI`, `POL`, the fragrance prefix) is in [`po-number-format/`](po-number-format/README.md) (implemented). It replaces the number rules of `po-number-edit/` and `po-number-six-digits/`.

Related: the PO date rule (WO month or free month) and the change of the PO date and the PO number of an ordered PO are in [`po-number-edit/`](po-number-edit/README.md) (implemented on the feature branch).

## Purpose

> Replaced on 2026-11-22: the Position hierarchy below no longer applies. [Receipt flow BR11](receipt-flow/README.md#business-rules) decides: any holder of `purchase:po:<category>:approve` except the creator and the submitter ([plan 2026-11-22-po-approval-general](../../plans/2026-11-22-po-approval-general.md)). The text below is the #110 history.

A Purchase Order in `PENDING_APPROVAL` today can be decided by any account with
`purchase:po:<category>:approve` that did not create or submit it. The organization needs the
decision to follow the Position hierarchy: a higher Position in the same Division line, or a
cross-division Position, decides for a lower Position.

## Codebase findings

- Exists: Role = Jabatan = one Division × Position pair (`apps/api/prisma/schema.prisma:171-187`);
  `Position.rank Int?` (1..n, `null` for system Positions) and `Position.is_cross_division`
  (`schema.prisma:155-169`); `Division.parent_id` tree (`schema.prisma:138-153`);
  `Account.role_id` (`schema.prisma:189-204`).
- Exists: every PO actor field is an email (`PurchaseApproval.submitted_by`,
  `PurchaseOrder.created_by`), no account id (`schema.prisma:1161`, `:1413`).
- Exists: `assertPurchaseOrderPermission` is the only `is_system` bypass
  (`po.service.ts:151-158`). The creator/submitter check (SoD) applies to system accounts too
  (`po.service.ts:2926-2933`, repeated in `requestPurchaseOrderCorrection` at `:3008-3014`).
- Exists: the approval inbox `listApprovals` excludes rows created or submitted by the actor
  (`po.service.ts:1880-1890`). The PO detail page shows the approve controls from the key and
  the creator/submitter emails (`apps/web/src/features/purchase/po/components/po-detail.tsx:98-109`).
- Reuse: `readActorAccess` reads account access from the database inside the transaction, never
  from token claims (`apps/api/src/lib/rbac/role-assignment.ts:37-45`); `descendantIds` and
  `buildTree` (`apps/api/src/lib/rbac/division-tree.ts:5,18`).
- Not found: any business module that reads `rank` or `is_cross_division`; any helper that
  resolves an account email to its Position and Division for authorization.
- Recommendation: one `src/lib/rbac/` helper that resolves the actor and the submitter from the
  database in the decision transaction, used by approve, request correction, the inbox, and the
  detail flag. No schema change.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Approver | Approve or request a correction on a PO in `PENDING_APPROVAL` | `purchase:po:<category>:approve` | Hierarchy rule BR1 | implemented |
| System account | Same, without the hierarchy rule | bypass (`is_system`) | All PO; SoD BR2 still applies | implemented |

## Scope

In scope:
- Approve and request correction of a PO (`POST /:slug/approve`, `POST /:slug/request-correction`).
- The approval inbox `GET /approvals` ("Menunggu persetujuan Anda").
- A server-computed flag on the PO detail so the page shows the controls only to an eligible approver.

Out of scope:
- Work Order candidate approval: keeps the permission check only (user decision 2026-10-26).
- Approval preview (`GET /:slug/approval-preview`): stays a read for any approver with the key.
- A new permission key, a schema change, a fallback approver.

## Business rules

| ID | Rule | Enforced in | Status |
|---|---|---|---|
| BR1 | Approver X may decide a PO submitted by Y only when the rank of X's Position is smaller than the rank of Y's Position (rank 1 = highest), and X's Position is cross-division or X's Division is Y's Division or an ancestor of it. | service (approve, request correction, inbox, detail flag) | replaced 2026-11-22 by [receipt flow BR11](receipt-flow/README.md#business-rules): no rank or division check; the approve key of the category and SoD decide |
| BR2 | X is not the creator and not the submitter of the PO (existing SoD). This holds for system accounts too. | service | implemented |
| BR3 | A system account (`Position.is_system`) skips BR1. | service | replaced 2026-11-22 by [receipt flow BR11](receipt-flow/README.md#business-rules): no rank or division check; the approve key of the category and SoD decide |
| BR4 | Y is the submitter of the latest `PENDING` approval. When Y has no account, no Role, or a Position without a rank, only a system account can decide. | service | replaced 2026-11-22 by [receipt flow BR11](receipt-flow/README.md#business-rules): no rank or division check; the approve key of the category and SoD decide |
| BR5 | X's Position, rank, and Division are read from the database inside the decision transaction, never from token claims. After the PO row lock, the transaction takes `FOR SHARE` on the account rows of X and Y (id order), then on their Position rows (id order), and reads the Roles under those locks. A concurrent Role change (`FOR UPDATE` on the account, `role-assignment.ts:72-75`) or rank reorder (writes the Position rows) waits for the decision or makes it wait, so the decision never uses a Role or rank that another transaction is changing. | service | replaced 2026-11-22 by [receipt flow BR11](receipt-flow/README.md#business-rules): no rank or division check; the approve key of the category and SoD decide |
| BR7 | The decision takes the shared `DIVISION_TREE` advisory lock first; a Division move holds the exclusive form. The Division ancestry of Y is read under it, so a move either commits before the decision reads the tree or waits until the decision commits. | service | replaced 2026-11-22 by [receipt flow BR11](receipt-flow/README.md#business-rules): no rank or division check; the approve key of the category and SoD decide |
| BR6 | A refused decision returns 403 `PURCHASE_APPROVAL_HIERARCHY` with "Posisi Anda tidak berwenang memutuskan PO ini" and changes nothing. | service | replaced 2026-11-22 by [receipt flow BR11](receipt-flow/README.md#business-rules): no rank or division check; the approve key of the category and SoD decide |

## Acceptance criteria

Since 2026-11-22 [receipt flow BR11 and AC16](receipt-flow/README.md#business-rules) replace the hierarchy: AC2–AC5 and AC7 no longer hold (any holder of the approve key of the category decides, except the creator and the submitter); AC1, AC6, and AC8–AC10 still hold under that rule.

| ID | Given / when / then | Covered by |
|---|---|---|
| AC1 | Given a Staff in Division Purchasing submitted a PO, when a Manager of Purchasing approves, then the PO becomes `ORDERED`. | service test |
| AC2 | Given the same PO, when a Manager of the parent Division of Purchasing approves, then it succeeds (ancestor Division). | service test |
| AC3 | Given the same PO, when a Manager of another Division without cross-division approves, then 403 `PURCHASE_APPROVAL_HIERARCHY`. | service + route test |
| AC4 | Given the same PO, when a C-Level (cross-division) of any Division approves, then it succeeds. | service test |
| AC5 | Given a Manager submitted the PO, when another Manager (same rank) or a Staff of the same Division approves, then 403. | service test |
| AC6 | Given a system account, when it approves a PO it did not create or submit, then it succeeds for any submitter. | service test |
| AC7 | Given a submitter with no Role or a system Position, when a non-system approver decides, then 403; a system account succeeds. | service test |
| AC8 | Request correction follows AC1–AC7 with the same error. | service test |
| AC9 | The inbox lists only the PO that the actor may decide (AC1–AC7), with the same paging and filters. | service test |
| AC10 | The PO detail returns `viewer_can_decide`; the page shows the approve and correction controls only when it is true. | service test, UI test |

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Lateral approval | A Manager of another Division calls approve directly | 403, PO unchanged | BR1, S05 | `po.approval-hierarchy.test.ts` → AC3, routes | replaced 2026-11-22 (receipt flow BR11) |
| AB2 | Self approval | The submitter has the approve key and calls approve | 403 (SoD) | BR2, S14 | `po.approval-hierarchy.test.ts` → BR2, AB2 | implemented |
| AB3 | Stale hierarchy | The approver's Role changes after the inbox load, or a Role change runs at the same time as the decision | The decision reads the current Role under the account row lock; 403 when no longer eligible; a held-lock race test proves the order (L036) | BR5, D14 | `po.approval-hierarchy.test.ts` → AB3 race | replaced 2026-11-22 (receipt flow BR11) |
| AB4 | Forged token claim | A token claims another role or rank | Ignored; the database Role decides | BR5, S20 | covered by AB3 test | replaced 2026-11-22 (receipt flow BR11) |

## SOP decisions

History (#110). Since 2026-11-22 the decisions take the PO row lock first, check the approve key of the category and SoD, and take no `DIVISION_TREE` lock and no party rows (plan 2026-11-22-po-approval-general, N1); the inbox lists every pending PO of the approvable categories except the viewer's own.

| Rule | Decision | Reason |
|---|---|---|
| S05 | Hierarchy scope enforced in the service for approve, correction, inbox, and detail flag | The permission key alone is not enough |
| S14 | SoD unchanged and still applies to system accounts | Existing behavior; BR3 bypasses only BR1 |
| H06 | Additive `viewer_can_decide` boolean on the PO detail response | Safe change; the FE stops showing controls that would 403 |
| D14 | Lock order: shared `DIVISION_TREE` advisory lock → PO row `FOR UPDATE` → account rows of approver and submitter `FOR SHARE` (id order) → their Position rows `FOR SHARE` (id order) → Division rows read | Row locks conflict with the Role change (`FOR UPDATE` on accounts) and the rank reorder (updates positions) without a global advisory lock that would serialize every approval |
| D09 | The inbox resolves eligible submitters once per request (one account query and one Division query), then filters PO with `IN` | No query per PO row |

## Open questions

- ASSUMPTION: a deleted or suspended submitter account still counts as "no eligible submitter data" only when its Role is gone; a suspended account keeps its Role, so BR1 uses it. Owner: user. Blocks: nothing (default stands unless changed).
