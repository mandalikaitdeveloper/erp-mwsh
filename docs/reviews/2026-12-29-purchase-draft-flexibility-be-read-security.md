# Backend security review: purchase draft flexibility, track be-read (T37)

Plan: `docs/plans/2026-12-29-purchase-draft-flexibility.md`, task T37 (self-review BE). Branch `feature/purchase-draft-flexibility-be-read`.
Scan range: `d98af10130..HEAD` (T36 and the T37 fix).
The reviewer is the builder (self-review, BE holder). A self-review never closes the CODE gate.

Scope: apps/api/src/modules/application/purchase/po/po.service.ts, apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts, apps/api/src/modules/application/purchase/internal/purchase-order-history.shared.ts
Skill: backend-security-review

## Routes reviewed: 3 (all existing, none added)

| Route | Gate | Change in this track |
| --- | --- | --- |
| `GET /api/app/purchase/po/:slug` | `requireAnyPerm(...readPermissions)`, `validate("param")` | detail gains `supplier_changes[]` |
| `GET /api/app/purchase/po/approvals` | `requireAnyPerm(...approvePermissions)`, `validate("query")` | rows gain `supplier_changed` |
| `GET /api/app/purchase/po/:slug/history` | `requireAnyPerm(...readPermissions)`, `validate("param")`, `validate("query")` | `parseHistoryChanges` maps the three PU2 types |

The track adds no route, no permission key, no write path, and no migration. Every change is a read.

## Findings

One finding, low. It has a test first and is fixed.

1. **F-1 (low, S22, D10, L203): the approvals flag read had no hard bound.** `listApprovals` read the `SUPPLIER_CHANGED` rows with
   `findMany({ distinct: ["po_id"] })`. The SQL (captured from `Client.prototype.query`) was
   `SELECT id, po_id FROM purchase_order_changes WHERE po_id IN (...) AND type = ... OFFSET $3`: Prisma fetched one row per change
   and removed the duplicates in memory. A PO with many supplier changes would grow the read without a cap.
   Fix: `groupBy({ by: ["po_id"] })`. The database returns one row per PO, so the read is bounded by the page size (max `take`).
   Test first: `po.supplier-changes-read.test.ts` → "S22: the flag read is bounded by the page". It failed on the `findMany` SQL (no `GROUP BY`)
   and passes after the fix. The D09 query-count test (25 rows = 1 row) stays green.

Notes weighed and closed:

- **N-1 (no change):** `po.changes` in `resolveDetail` is loaded without `take`. This is existing behavior (the include was there before T36)
  and `readSupplierChanges` reuses the loaded rows: it adds no read of `purchase_order_changes`. The one new read is `account.findMany` by the
  distinct actor emails of those rows. It runs once per detail (D09), and only when a `SUPPLIER_CHANGED` row exists.
- **N-2 (no change):** `unit_price_before` and `unit_price_after` come from the stored change rows. The detail already returns the line prices to
  the same permission (`readPermissions`), and the category scope check of `resolveDetail` runs before the rows are read. No new data class is exposed.
  `note` is the stored `reason` (max 500, control characters stripped at write by `po-action.schema.ts`); the client shows it as text.
- **N-3 (no change):** a broken `SUPPLIER_CHANGED` row (invalid JSON shape, `reason` null) is skipped by `safeParse`. The read never answers 500 on old data.
  `parseHistoryChanges` returns `[]` for a side that is not an object. Slugs are read with `Object.hasOwn` (no prototype key reaches the result).
  The top-level keys come from a closed constant list.

## Checklist

1. Authorization (S01, S05): the three routes keep their gates. `listApprovals` scopes by `purchaseOrderCategoriesForAction(actor, "approve")` and
   excludes the viewer's own PO (SoD, BR11). The new flag is read only for the PO ids of that scoped page, so it reveals nothing outside the scope.
2. SQL (D04, D05, D09): no raw SQL in the diff. No `await` in a loop over rows: the flag is one `groupBy` per page, the actor names are one `findMany`.
3. Input (H02, H03): no new request field. The routes keep `validate`.
4. Data exposure (H04, E04): the response keys are explicit (`supplier_changes`, `supplier_changed`); no stored JSON passes through unmapped
   (`SupplierChangeSideSchema` picks slug, name, unit price, moved lines). Actor is an email already shown in the history read.
5. Fraud and integrity (S10–S19): the track writes nothing. Server-computed values only. S11, S13, S14, S17: n/a (no write).
6. Resource use (S22): F-1 closed. The history read keeps its `take` maximum (100, tested). Arrays of the new rows are bounded by the writers (`LINES_MAX`).
7. Organization scope (S09): no tenant boundary is added.

## Abuse-case walk (README AB7 read)

| Case | Result |
| --- | --- |
| AB7 approver sees the supplier change | ok: `supplier_changed` true only with a `SUPPLIER_CHANGED` row; the detail lists both suppliers and the prices (tests in `po.supplier-changes-read.test.ts`) |
| Low-privilege read (403) | ok: the existing 401 and 403 route tests of the history and approvals routes stay green |
| Other scope (404, S05) | ok: the category check of `resolveDetail` runs first; the history read keeps its 403 for an unreadable category |
| Broken or forged stored row | ok: skipped (detail) or `changes: []` (history) |
| Mutating endpoints in scope | none: the abuse-case questions 1, 2, 5, 6, 7 are n/a for a read-only track |

### Coverage (owasp.md)
- Idempotency: n/a: the track adds no write.
- Race conditions: n/a: reads only; a concurrent write shows in the next read.
- N+1: found (low) and fixed: F-1 (unbounded flag read); checked every `await` in the diff (no loop).
- A01 Access control / API1 / API5: not found: checked the three route gates and the category scope of the approvals page.
- A02 Misconfiguration / API8: n/a: no config change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found: no raw SQL; Prisma only.
- A06 Insecure design / API6: n/a: no business flow change.
- A07 Authentication / API2: n/a: no token or login change.
- A08 Data integrity: n/a: no write.
- A09 Logging and alerting: n/a: reads write no activity log.
- A10 Exceptional conditions: not found: a broken row never fails the read (tested).
- API3 Object properties: not found: the mapper picks explicit fields.
- API4 Resource consumption: found (low) and fixed: F-1; the history `take` max stays.
- API9 Inventory: n/a: no new route.
- API10 Third-party APIs: n/a.

## Checks run before this record

- `bun run --cwd apps/api test ./src/test/purchase/po/po.supplier-changes-read.test.ts ./src/test/purchase/po/history ./src/test/purchase/po/po.history-snapshot.test.ts`: 49 pass, 0 fail.
- `bun run --cwd apps/api test` on `po.approval`, `po.detail-extras`, `po.detail-recommendation`, `po.routes`, `po.service`, and `po.draft-history` (all `./src/test/purchase/po/…test.ts`): 268 pass, 0 fail, 6 files.
- `bun run --cwd apps/api check:arch`: 131 pass, 0 fail.
- `bun run --cwd apps/api typecheck:heap`: exit 0.

Findings: F-1 (low) fixed.
Remediation: F-1 test first (RED on the `findMany` SQL, then GREEN with `groupBy`).
Re-review: `bun run check:security -- --base a26f39deb5 --head HEAD` on commit `4950e4f920`: `security-quality: PASS (122 changed files, 2 security scope(s))`.
Status: PASS
