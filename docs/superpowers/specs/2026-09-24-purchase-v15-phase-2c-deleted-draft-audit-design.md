# Purchase V1.5 — Phase 2c: Deleted Draft Audit Snapshot (Design)

**Date:** 2026-09-24
**Branch:** `feature/purchase-v15-phase2`
**Source requirement:** `docs/App/purchase/Purchase_Module_V1.5_Adjustment_Plan.md` §8.3
**Classification:** backend-only (new table + bug fix on an existing path)
**Sibling specs:** `2026-09-24-purchase-v15-phase-2a-payment-unpay-design.md`,
`2026-09-24-purchase-v15-phase-2b-discrepancy-report-design.md`

---

## 1. Purpose and scope

§8.3 states the requirement literally:

```text
DRAFT tetap boleh dihapus dari operational data.
Sebelum delete, tulis immutable audit record:
  action = DRAFT_DELETED
  purchase_order_id
  actor_id
  snapshot
  reason?
  created_at
Tidak perlu soft-delete PO.
```

This sub-phase writes that audit record — and fixes a latent bug that makes the
obvious implementation impossible until it is resolved.

### 1.1 The bug this sub-phase must fix first

**[Certain]** `deleteDraft` (`apps/api/src/modules/application/purchase/po/po.service.ts:3061-3095`)
deletes allocations → items → PO. It never removes `purchase_order_changes` or
`purchase_approvals`, both of which are `onDelete: Restrict`. Reproduction:

```text
create draft → submit → request-correction  (status is DRAFT again)
             → DELETE /purchase/po/:slug
⇒ P2003 foreign key violation ⇒ HTTP 500, not a business error
```

`requestPurchaseOrderCorrection` (`po.service.ts:2516-2517`) returns the PO to
`DRAFT` while leaving behind one `purchase_approvals` row (decision
`CORRECTION_REQUESTED`) and two `purchase_order_changes` rows (`SUBMITTED` from
`:2440`, `CORRECTION_REQUESTED` from `:2517`). A never-submitted draft has none
of these, which is why the existing test (`po.service.test.ts:1726-1735`) passes
and the bug went unnoticed. The comment at `po.service.ts:3087-3088` — "P2025/P2003
are not reachable" — is wrong for the corrected-draft path.

This blocks §8.3 directly: the natural home for a `DRAFT_DELETED` record would
be `purchase_order_changes`, but its FK is `Restrict` **and** the PO row is
about to disappear. §8.3's own field list says `purchase_order_id`, not a
relation — the audit record cannot carry a foreign key at all.

### 1.2 Not in scope

- **Any read surface.** §8.3 asks only that the record be written. No endpoint,
  no page, no export. Recorded as risk R6 and named as a candidate for a
  separate sub-phase.
- **Any frontend change.** `apps/web/**` is untouched; enforced as acceptance
  criterion 10.
- **Soft-delete.** §8.3: "Tidak perlu soft-delete PO."
- **Retention policy for the audit table.** Recorded as R1.
- **Changing any FK `onDelete`.** The fix is in deletion order, not in the
  schema; enforced as acceptance criterion 11.

---

## 2. Current behavior (verified in code)

| Fact | Evidence |
|---|---|
| `purchase_order_changes.po_id → PurchaseOrder` is `Restrict` | `schema.prisma:1004` |
| `purchase_order_changes.po_item_id → PurchaseOrderItem` is **also** `Restrict` | `schema.prisma:1005` — forces changes to be deleted **before** items |
| `purchase_approvals.purchase_order_id → PurchaseOrder` is `Restrict` | `schema.prisma:1025` |
| `purchase_approval_corrections.purchase_approval_id → PurchaseApproval` is `Restrict` | `schema.prisma:1047` — a three-level chain |
| `po_work_order_allocations.po_item_id` is `Restrict` | `schema.prisma:986` |
| `purchase_order_items.po_id` is `Restrict` | `schema.prisma:921` |
| `purchase_order_charges.po_id` and `purchase_order_payment_terms.po_id` are **`Cascade`** | `schema.prisma:947`, `:967` — deleted silently by the database |
| A corrected draft keeps its approval rows | `requestPurchaseOrderCorrection` sets status `DRAFT` (`po.service.ts:2516`) without deleting the `purchase_approvals` row it just updated (`:2512`) |
| Approval history must not be destroyed | `Adjustment_Plan.md:211` — "Approval history tidak boleh dihapus atau ditulis ulang." |
| A DRAFT may be deleted | `Adjustment_Plan.md:176` state table — DRAFT · Delete · Yes |
| Receipts cannot exist on a DRAFT | `po/receipt/receipt.service.ts:299` allows receipts only for `ORDERED` / `PARTIALLY_RECEIVED` |
| `deleteDraft` already locks and version-checks | `lockPurchaseOrder` (`po.service.ts:485`), `assertDraftPaymentTermsMutable` (`:1024`), `ConflictError` with `STALE_PURCHASE_ORDER_VERSION` (`:3078`) |
| `versionSchema` is shared by delete, submit and approve | `po.route.ts:50`, used at `:111`, `:112`, `:120` |
| The actor trail in purchase tables is email-based | `created_by String @db.VarChar(100)` throughout; `RequestUser` carries both `id` and `email` (`apps/api/src/types/index.ts:1-7`) |
| The FE sends exactly `{ expected_version }` | `apps/web/src/features/purchase/po/use.po.ts:277` |

---

## 3. Design decisions

| # | Decision | Rationale |
|---|---|---|
| **D1** | **New table `purchase_order_deletion_audits`**, not a new `purchase_order_changes` type and not `logging_activity` | §8.3 says "Tidak perlu soft-delete PO", so the record must outlive the PO. Reusing `purchase_order_changes` would require making `po_id` nullable with `SetNull`, forcing every reader — including `mapPurchaseOrderTimeline` — to handle orphan rows. `logging_activity.description` is truncated to 255 chars (`activity-logger.ts:6-9`), so a snapshot cannot fit. |
| **D2** | **No foreign key to `purchase_orders`** | The PO row is gone by the time this record is read. `Restrict` would make the delete impossible; `Cascade` would delete the audit with it. The absence of an FK is what makes the record immutable in §8.3's sense. |
| **D3** | **Snapshot first, then delete the child rows** — corrections → approvals → changes → allocations → items → PO, in one transaction | The only reading consistent with both `Adjustment_Plan.md:176` (DRAFT is deletable) and `:211` (approval history must survive): the history is not destroyed, it moves into an immutable record. Blocking the delete instead would trap the user, because `cancelPurchaseOrder` only accepts `ORDERED`+ POs. |
| **D4** | **Snapshot covers every table this transaction destroys**, including the `Cascade` ones | Stated as an invariant in §5.4 and pinned by test T4. Anything less turns the D3 fix into a silent deletion of approval history. |
| **D5** | **Write-only** — no endpoint, no page | §8.3 asks only for the write. This sub-phase already carries a migration plus a three-level FK fix; adding a read surface would blur regression attribution, which is the reason Phase 2 was split. |
| **D6** | **`reason` is optional** | §8.3 writes `reason?` while §8.1 writes "reason wajib" — the document distinguishes them deliberately. Making it mandatory would force a FE dialog change into a backend-only sub-phase. |
| **D7** | **Store both `actor_id` and `actor_email`** | §8.3 asks for `actor_id`, but every purchase table records the actor by email (`created_by`). Storing only one makes the audit impossible to correlate with the `purchase_order_changes` rows nested inside its own snapshot. |
| **D8** | **A dedicated `RequestPurchaseOrderDeleteSchema`**, not `reason` added to `versionSchema` | `versionSchema` is shared with submit and approve (`po.route.ts:111-112`). Adding `reason` there would make both silently accept a field they ignore. |
| **D9** | **No `PurchaseOrderDeletionAction` enum** | §8.3 lists `DRAFT_DELETED` as the only value. A single-valued enum is an abstraction for a case that does not exist; the table name already states the action. |
| **D10** | **Decimals serialized as strings, dates as ISO strings** | `Decimal(18,2)` above 2^53 loses precision as a JSON number. An audit that rounds is not an audit. ISO dates match the existing convention in `purchase_order_changes.before/after` (`po.service.ts:2601`). |
| **D11** | **Snapshot stores raw rows, not DTOs** | DTOs change with API versions; an audit record's shape must not. `mapPurchaseOrderDetail` is deliberately not used. |

---

## 4. Design — Database

### 4.1 New model

```prisma
model PurchaseOrderDeletionAudit {
  id                String   @id @default(uuid())
  purchase_order_id String   @db.VarChar(36)   // dangling by design — see D2
  po_slug           String   @db.VarChar(255)
  po_number         String?  @db.VarChar(20)
  supplier_id       Int
  po_version        Int
  actor_id          String   @db.VarChar(36)
  actor_email       String   @db.VarChar(100)
  reason            String?  @db.VarChar(500)
  snapshot          Json
  created_at        DateTime @default(now())

  @@index([purchase_order_id])
  @@index([created_at])
  @@index([supplier_id, created_at])
  @@map("purchase_order_deletion_audits")
}
```

| Choice | Reason |
|---|---|
| No `po PurchaseOrder` relation | D2. |
| No `updated_at`, no `@updatedAt` | The record is never modified. Its absence is part of the immutability contract. |
| `po_slug`, `po_number`, `supplier_id`, `po_version` promoted out of `snapshot` | The only way to find a record without unpacking JSON. `purchase_order_id` alone is useless — nobody remembers a deleted draft's UUID. |
| `@@index([supplier_id, created_at])` | The realistic audit question is "which drafts for supplier X were deleted this month". Without it that is a full scan. |
| No `slug` | No endpoint fetches a single record (D5). A slug with no reader is a dead column. |
| `purchase_order_id` as `VarChar(36)` | Matches `PurchaseOrderItem.rm_id` (`schema.prisma:906`), which also stores a UUID as VarChar(36). |
| `reason` at `VarChar(500)` | Matches `purchase_order_changes.reason` (`schema.prisma:998`). |

### 4.2 Migration

`2026XXXXXXXXXX_purchase_v15_deleted_draft_audit` — one `CREATE TABLE` plus
three indexes. **No `ALTER` on any existing table.** The `Restrict` FKs that
cause the bug are deliberately left alone: the fix lives in deletion order
(§5.2), not in the schema. The migration is purely additive and reversible.

---

## 5. Design — Service

All changes are inside `deleteDraft` (`po.service.ts:3061-3095`) plus one
private helper. No new exported function, no new module.

### 5.1 Final shape

```ts
export const deleteDraft = async (
  slug: string,
  body: Required<Pick<RequestPurchaseOrderDTO, "expected_version">> &
        Pick<RequestPurchaseOrderDTO, "reason">,
  actor: RequestUser,
  actorEmail: string,
): Promise<{ deleted_slug: string; matched_version: number }> => {
  await prisma.$transaction(async (tx) => {
    const po = await lockPurchaseOrder(tx, slug);
    assertPurchaseOrderPermission(actor, supplierFromLockedPo(po), "delete");
    if (po.status !== "DRAFT") throw new ValidationError("Hanya draft yang dapat dihapus");
    await assertDraftPaymentTermsMutable(tx, po.id);
    if (po.version !== body.expected_version) {
      throw new ConflictError("Purchase Order telah berubah; muat ulang data terbaru",
                              "STALE_PURCHASE_ORDER_VERSION");
    }

    // 1. READ everything this transaction is about to destroy.
    const snapshot = await collectDeletedDraftSnapshot(tx, po.id);

    // 2. WRITE the audit record first — if it fails, nothing is deleted.
    await tx.purchaseOrderDeletionAudit.create({ data: { ... } });

    // 3. DELETE children in FK-safe order, then the PO.
    await tx.purchaseApprovalCorrection.deleteMany({ where: { approval: { purchase_order_id: po.id } } });
    await tx.purchaseApproval.deleteMany({ where: { purchase_order_id: po.id } });
    await tx.purchaseOrderChange.deleteMany({ where: { po_id: po.id } });
    await tx.pOWorkOrderAllocation.deleteMany({ where: { po_item: { po_id: po.id } } });
    await tx.purchaseOrderItem.deleteMany({ where: { po_id: po.id } });
    await tx.purchaseOrder.delete({ where: { id: po.id } });
  });
  return { deleted_slug: slug, matched_version: Number(body.expected_version) };
};
```

The guards above the snapshot — lock, permission, status, payment terms,
version — are unchanged and stay in their current order.

### 5.2 Deletion order — why exactly this

| # | Table | Must precede | Constraint |
|---|---|---|---|
| 1 | `purchase_approval_corrections` | `purchase_approvals` | `Restrict`, `schema.prisma:1047` |
| 2 | `purchase_approvals` | `purchase_orders` | `Restrict`, `:1025` — **new, the bug** |
| 3 | `purchase_order_changes` | `purchase_order_items` **and** `purchase_orders` | two `Restrict` FKs, `:1004` and `:1005` — **new** |
| 4 | `po_work_order_allocations` | `purchase_order_items` | `Restrict`, `:986` — existing |
| 5 | `purchase_order_items` | `purchase_orders` | `Restrict`, `:921` — existing |
| 6 | `purchase_orders` | — | `charges` and `payment_terms` follow via `Cascade` (`:947`, `:967`) |

**[Certain]** Step 3 must precede step 5 because
`purchase_order_changes.po_item_id → PurchaseOrderItem` is also `Restrict`.
Placing it after items produces a second, different P2003.

`purchase_receipts` / `purchase_receipt_items` are deliberately absent: a
receipt requires status `ORDERED` / `PARTIALLY_RECEIVED`
(`po/receipt/receipt.service.ts:299`), and the `status !== "DRAFT"` guard already closes
that path. Deleting them "just in case" would be error handling for an
impossible scenario.

### 5.3 Why the audit is written before the delete

§8.3 says "**Sebelum** delete, tulis immutable audit record" and that ordering
is load-bearing: if the `create` fails — an oversized JSON, a constraint — the
transaction rolls back and the draft survives intact. The reverse order would
lose a draft without a trace whenever the audit write failed.

### 5.4 `collectDeletedDraftSnapshot` — the invariant

A private helper in `po.service.ts`: one `Promise.all` of six reads —

```text
po_header · items (+ allocations) · charges · payment_terms · changes · approvals (+ corrections)
```

**Invariant, pinned by test T4:** *every table whose rows are deleted or
cascaded by `deleteDraft` must have its own key in `snapshot`.* The six keys
map one-to-one onto the six rows of §5.2. A future child table that is deleted
but not snapshotted fails the test.

| Choice | Reason |
|---|---|
| `Decimal` → `string` | D10. |
| `Date` → ISO string | D10. |
| Raw rows, not DTOs | D11. |
| `rm_code_snapshot` / `rm_name_snapshot` / `rm_uom_snapshot` stored as-is | `schema.prisma:907-909` already snapshot the RM identity at order time, so the audit stays readable even if the raw material is later removed. |
| No size cap on the snapshot | Any cap would silently truncate an audit, which is worse than a large row. Recorded as R1, not closed. |

### 5.5 Shared schema — one new schema

```ts
// packages/shared/src/purchase/po/po.schema.ts
export const RequestPurchaseOrderDeleteSchema = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500).nullable().optional(),
}).strict();
export type RequestPurchaseOrderDeleteDTO = z.input<typeof RequestPurchaseOrderDeleteSchema>;
```

New schema rather than extending `RequestPurchaseOrderSchema` — see D8.
`.max(500)` matches the column; `.optional()` keeps today's FE request valid
(`use.po.ts:277`), so no frontend change is required.

---

## 6. Design — Controller and route

### 6.1 Controller

`deleteDraftHandler` (`po.controller.ts:68-75`) — one line changes:

```ts
const body = getValidated<RequestPurchaseOrderDeleteDTO>(c, "json");   // was { expected_version: number }
```

**[Certain]** The inline type at `:70` violates R005 once `reason` exists: it
would silently strip the field at the TypeScript level while the runtime passes
it through. `logActivity` at `:73` is unchanged — R002 was already satisfied,
and `logging_activity` is not a substitute for the audit record; the two serve
different purposes and coexist.

### 6.2 Route

`po.route.ts:120` — one schema swapped:

```ts
poRoute.delete("/:slug",
    requireAnyPerm(...deletePermissions),
    validate("param", slugSchema, 400),
    validate("json", RequestPurchaseOrderDeleteSchema, 400),   // was versionSchema
    deleteDraftHandler);
```

`versionSchema` (`:50`) stays and continues to serve submit (`:111`) and
approve (`:112`). Permissions are unchanged: `fragranceDelete` /
`importDelete` / `localDelete` (`:44`) at the route, plus per-category
narrowing in the service via `assertPurchaseOrderPermission`. No new
permission key.

### 6.3 HTTP status matrix

| Situation | Status | Changed? |
|---|---|---|
| Success | 200 | no |
| `reason` over 500 chars, or an unknown field | 400 | **new** (`.strict()`) |
| Not a DRAFT | 400 `ValidationError` | no |
| Stale version | 409 `STALE_PURCHASE_ORDER_VERSION` | no |
| No delete permission for the PO's category | 403 | no |
| Slug not found | 404 | no |
| **Draft that was submitted then corrected** | **200** | **yes — was 500 (P2003)** |

The last row is the fix.

### 6.4 Deliberately untouched

| File | Reason |
|---|---|
| All of `apps/web/**` | D5 + D6: backend-only, `reason` optional. `use.po.ts:277` stays valid unchanged. |
| `mapPurchaseOrderTimeline`, `mapPurchaseOrderDetail` | No new timeline type — the audit lives in its own table (D1). |
| `PurchaseOrderChangeType` enum | No `DRAFT_DELETED` value; direct consequence of D1. |
| `versionSchema`, submit/approve routes | Scope fence (D8). |
| Every FK `onDelete` | The fix is ordering, not schema (§4.2). |

No new module, so the module parity gate is unaffected and no `FE_ALLOWLIST`
entry is needed.

---

## 7. Testing

Backend TDD is mandatory (`docs/conventions/testing-policy.md`). There are no
frontend tests because no frontend file changes.

### 7.1 Written before the fix — must fail first

| # | Case | Why this one |
|---|---|---|
| **T1** | `create draft → submit → request-correction → delete` returns 200 | **The bug reproduction.** Today it raises P2003 → 500. It must be red before any code changes. |
| **T2** | After T1, that PO's `purchase_approvals`, `purchase_approval_corrections`, and `purchase_order_changes` rows are all gone | Proves the deletion is complete, not merely non-throwing. |
| **T3** | `create → submit → approve → request-correction` (two submissions, with correction rows) then delete | Exercises the full three-level chain; T1 only reaches two. |

### 7.2 Snapshot invariant

| # | Case |
|---|---|
| **T4** | `snapshot` has exactly six keys — `po`, `items`, `charges`, `payment_terms`, `changes`, `approvals` — compared against the same constant the implementation uses, so a future child table that is deleted but not snapshotted fails |
| **T5** | A draft with 2 items + allocations + 2 charges + 3 payment terms: every row appears in the snapshot with the same count it had before deletion |
| **T6** | `charges` and `payment_terms` are in the snapshot **even though** they are removed by `Cascade`, not by an explicit `deleteMany` — the easiest omission, because the code never names those tables in the delete block |
| **T7** | `snapshot.approvals[].corrections` is populated for a corrected draft — approval history moved rather than vanished (`Adjustment_Plan.md:211`) |
| **T8** | Decimals are stored as strings with full precision; the fixture uses a `unit_price` with two significant decimals and a large total, not round numbers |

### 7.3 Audit record

| # | Case |
|---|---|
| **T9** | Exactly one `purchase_order_deletion_audits` row per delete, with `purchase_order_id`, `po_slug`, `po_number`, `supplier_id`, `po_version`, `actor_id`, `actor_email` all correct; `po_version` is the version at deletion, not 1 |
| **T10** | `reason` is stored when sent and `null` when omitted — two tests, because that is the `reason?` contract of §8.3 |
| **T11** | The audit row survives after the PO is gone — proves no FK can remove it (D2). This is what makes "immutable" mean something. |
| **T12** | The audit is written before the delete: a rolled-back transaction (stale version) leaves **no** audit row **and** an intact draft |

### 7.4 Regression — unchanged behavior

| # | Case |
|---|---|
| **T13** | A never-submitted draft still deletes normally — the existing test (`po.service.test.ts:1726-1735`) stays green without modification |
| **T14** | Non-DRAFT → 400; stale version → 409 `STALE_PURCHASE_ORDER_VERSION`; missing slug → 404 (`:1741`); a draft with a `PAID` term is rejected by `assertDraftPaymentTermsMutable` |
| **T15** | No delete permission for the PO's category → 403, and `is_system: true` still succeeds. The 403 fixture uses `is_system: false`. |
| **T16** | Route: an unknown body field → 400 (the new `.strict()`); `reason` over 500 chars → 400; **`POST /:slug/submit` and `/approve` still accept their existing bodies** — the fence proving `versionSchema` is untouched |

### 7.5 File placement

| File | Contents |
|---|---|
| `apps/api/src/test/purchase/po/po.service.test.ts` | T1-T15 — `deleteDraft` is already tested here (`:179`, `:380`, `:1726`, `:1741`); a separate file would split the shared fixtures |
| `apps/api/src/test/purchase/po/po.routes.test.ts` | T16 |
| `apps/api/src/test/purchase/po/po.database.test.ts` | `cleanup()` (`:8-22`) **must** gain `purchaseOrderDeletionAudit.deleteMany` |

**[Certain]** The last row is not cosmetic. The audit table has no FK to
`purchase_orders`, so the relation-based cleanup pattern every purchase test
file uses (`{ po: { slug: { startsWith: PREFIX } } }`) **cannot reach it**.
Cleanup must filter on `po_slug: { startsWith: PREFIX }` directly. Any purchase
test file that deletes a draft needs the same treatment, or audit rows
accumulate across runs and make count-based assertions flaky.

### 7.6 Gates

- Full `bun test` green, in particular all of `apps/api/src/test/purchase/**`.
- The migration runs on a clean database **and** on one with existing data.
- No frontend change ⇒ module parity unaffected.

---

## 8. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| **R1** | **Snapshot has no size cap.** A 100-item PO with allocations and several submissions can produce tens of KB; the table grows with no retention policy. | Slow growth; one extreme row could slow a `create`. | Accepted deliberately (D4). Truncating would mean an audit that lies. Postgres stores large JSON out of line via TOAST, so other rows are unaffected. Retention is a separate decision once real data exists. **[Likely]** |
| **R2** | **No FK means no safety net.** Nothing prevents `purchase_order_id` from holding a wrong or non-existent UUID. | A mis-pointed audit would never surface as a database error. | Intentional — any FK makes the record impossible (D2). Pinned by T9 and T11. Consequence: `purchase_order_id` is not a join key, and `po_slug` / `po_number` are the intended lookup path. |
| **R3** | **The six-step deletion order is hand-coded** and only correct while those FKs stay `Restrict`. A future child table will reproduce the same P2003. | The same bug returns, with a 500 that is hard to trace. | Comments cite each constraint (`schema.prisma:1004/1005/1025/1047/986/921`). T4 catches a table that is deleted but not snapshotted; it does **not** catch a table that is never deleted — that only surfaces via T1/T3 if the path happens to be covered. A real weakness, recorded as-is. |
| **R4** | **`.strict()` on the DELETE body is a behavior change.** Requests that previously carried an unknown field now get 400. | A client outside this repo could break. | `use.po.ts:277` sends exactly `{ expected_version }`, so the FE is safe. T16 locks the new behavior in. **[Likely]** no other client exists. |
| **R5** | **`reason` will almost always be `null`**, since no UI populates it (D5, D6). | An effectively empty column until a FE sub-phase lands. | Accepted. The column exists now so no second migration is needed later. |
| **R6** | **The audit is not readable from the application** — write-only. | `Adjustment_Plan.md:636` ("deleted draft tetap auditable") is satisfied technically, not operationally. | A deliberate decision (D5). A read surface is named as a candidate sub-phase rather than quietly assumed done. |
| **R7** | **Test cleanup must go through `po_slug`,** not a relation. Any purchase test file that deletes a draft but forgets the audit table leaves rows behind. | Count-based assertions become flaky for non-obvious reasons. | §7.5 requires updating `cleanup()` in `po.database.test.ts`; the spec names the `po_slug: { startsWith: PREFIX }` pattern explicitly. |

---

## 9. Acceptance criteria

1. Deleting a draft that **was submitted and then corrected** returns 200, not 500 — the P2003 bug is gone, proven by a test that was red before the fix.
2. Every draft deletion writes exactly one `purchase_order_deletion_audits` row with `purchase_order_id`, `po_slug`, `po_number`, `supplier_id`, `po_version`, `actor_id`, and `actor_email` correctly populated.
3. `snapshot` contains all six keys — `po`, `items`, `charges`, `payment_terms`, `changes`, `approvals` — and every deleted or cascaded row is represented, including the `Cascade`-removed `charges` and `payment_terms`.
4. Approval history (`approvals` with nested `corrections`) is present in the snapshot, making its deletion legitimate under `Adjustment_Plan.md:211`.
5. Decimal values are stored as strings with full precision; dates as ISO strings.
6. The audit is written before deletion: a failed transaction leaves no audit row **and** does not delete the draft.
7. The audit row survives the PO's disappearance, and no foreign key can remove it.
8. `reason` is optional: stored when sent, `null` when not — today's FE request stays valid unchanged.
9. All existing delete behavior is unchanged: non-DRAFT 400, stale version 409, missing slug 404, `PAID` terms rejected, per-category RBAC still enforced.
10. **No file under `apps/web/**` changes**, and `versionSchema` plus the submit/approve routes are untouched.
11. **No FK `onDelete` is changed, no new permission key, no new enum value** — the migration is purely additive (one `CREATE TABLE` plus three indexes).
12. `bun test` is fully green, and purchase test `cleanup()` removes audit rows via `po_slug`.

Criteria 10 and 11 are scope fences: they are how we verify this sub-phase did
not quietly pull in frontend work or a risky schema change.

---

## 10. Backend SOP Compliance

| Rule (ID) | Applies? | How the design satisfies it |
|-----------|----------|-----------------------------|
| Schema in `@erp/shared` only — BE re-exports (R005 / CS1) | Yes | `RequestPurchaseOrderDeleteSchema` is defined in `packages/shared/src/purchase/po/po.schema.ts`; the API imports it. The controller's inline `{ expected_version: number }` type (`po.controller.ts:70`) is replaced by `RequestPurchaseOrderDeleteDTO` — this sub-phase removes an existing violation rather than adding one. |
| Schema 4-pair + Iron Law (R005) | Yes | Adds only the Request member for an existing endpoint. `ParamPurchaseOrderSchema` and `ResponsePurchaseOrderSchema` already exist; delete returns a plain `{ deleted_slug, matched_version }` as it does today. No derived `RequestCreate*` / `RequestUpdate*` export. |
| Mutation handler logActivity (R002) | Yes | `deleteDraftHandler` already calls `logActivity(c, "DELETE", …)` (`po.controller.ts:73`) and keeps it. The audit table is a domain record, not a replacement for the activity log; both are written. |
| ≥2 mutations → $transaction (R003) | Yes | The audit `create` plus six deletes all run inside the existing `prisma.$transaction` in `deleteDraft`, with the row lock from `lockPurchaseOrder` held for the whole span. Nothing is written outside it. |
| Single mutation try/catch (R007) | Yes | No new try/catch is added, and none is needed: the PO is locked, the version is checked, and the child rows are removed in FK-safe order (§5.2), so P2025 and P2003 are genuinely unreachable — which is exactly what this sub-phase fixes. T1/T3 prove it for the previously broken path. |
| ApiResponse not c.json (R004) | Yes | `sendSuccess(c, data, 200)` (`po.controller.ts:74`), unchanged. |
| Route default export (R006) | Yes | `po.route.ts` keeps its existing `export default poRoute`; no new route file. |
| DB-isolation — only service touches prisma (D1) | Yes | All Prisma calls, including `collectDeletedDraftSnapshot` and the audit `create`, live in `po.service.ts`. The controller only calls the service. |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | route → controller → service, unchanged. `collectDeletedDraftSnapshot` is a private helper in the same file, not a cross-module import. No new module and therefore no new cycle risk. |
| Index design (backend-database) | Yes | Three indexes on the new table, each tied to a stated access path: `purchase_order_id` (correlate a known id), `created_at` (chronological audit sweep), `supplier_id, created_at` (the realistic "supplier X, this month" question). No index is added speculatively, and no index changes on existing tables. |
| Raw SQL safety (backend-service §B) | N/A | This sub-phase adds no raw SQL. The snapshot reads use Prisma `findMany`; the existing `lockPurchaseOrder` raw query (`po.service.ts:485-499`) is unchanged and already parameterized. |
| HTTP status codes (backend-controller-routes) | Yes | Matrix in §6.3. The only new status is 400 from `.strict()`; the 500 on the corrected-draft path becomes 200, which is the fix. |
| Type safety — no any, Record<string, any>, bare Function (R001) | Yes | The snapshot builder has an explicit return type whose six keys are the invariant of §5.4; `Prisma.Decimal` values are converted via `.toFixed()` to strings rather than cast. The controller gains a real DTO in place of an inline structural type. |
| No z.coerce.* — strict contract + shared validated boundary helpers (R009/F007) | Yes | `RequestPurchaseOrderDeleteSchema` uses `z.number().int().positive()` and `z.string().trim().max(500)`. No coercion; the body is JSON, not URL params. |
| Testing — unit + integration (backend-testing) | Yes | §7 — T1-T3 reproduce the bug before the fix, T4-T8 pin the snapshot invariant, T9-T12 the audit record, T13-T16 guard against regressions. |
| Import pipeline (backend-import-pipeline) | N/A | No queue, worker, or bulk import. |
| Export CSV (backend-export-csv) | N/A | No export surface (§1.2). |

## 11. Frontend SOP Compliance

**Not applicable — no file under `apps/web/` is created or modified.**

This is stated explicitly rather than left as an empty table. The frontend SOP
(`docs/conventions/frontend-sop-design-rules.md`) governs design-time work under
`apps/web/`; this sub-phase is backend-only by decision D5/D6, and acceptance
criterion 10 enforces it. The existing delete call
(`apps/web/src/features/purchase/po/use.po.ts:277`) remains valid without change
because `reason` is optional. When a read surface or a reason input is designed,
that sub-phase will carry its own complete frontend SOP table.

---

## 12. Handoff

This design is complete and ready for `superpowers:writing-plans`. Each plan
task must cite its REQUIRED SKILL from the canonical layer maps:

| Layer | Skill |
|---|---|
| Prisma model + migration | `backend-database` |
| Shared request schema | `backend-schema-dto` |
| Service — snapshot, deletion order | `backend-service` (+ `backend-type-safety`) |
| Controller / route | `backend-controller-routes` (+ `rbac-permissions`) |
| Tests | `backend-testing` |
| Review gate | `backend-code-review` (+ `backend-security-review`) |

Global constraints to carry into the plan's **Global Constraints**: no change
under `apps/web/`; no FK `onDelete` change; no new permission key or enum value;
`versionSchema` and the submit/approve routes untouched; the bug-reproduction
tests (T1, T3) must be written and observed failing before the service is
changed; purchase test `cleanup()` must remove audit rows via `po_slug`.

### Ordering note

Sub-phase 2c and 2b touch disjoint files — 2b adds `purchase/discrepancy/**`
and does not modify `po.service.ts`, while 2c modifies only `po.service.ts`,
`po.controller.ts`, `po.route.ts`, `po.schema.ts`, and the Prisma schema. They
can be planned and executed independently. Sub-phase 2d still owns the
`PENDING_APPROVAL` payment-guard fix (R5 carried over from 2a) and the
cross-cutting stale-version/error normalization.
