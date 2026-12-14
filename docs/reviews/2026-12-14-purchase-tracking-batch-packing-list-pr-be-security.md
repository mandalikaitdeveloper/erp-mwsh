# Security review: be track of the batch in delivery rule (T3 of PR #927)

Date: 2026-12-14
Branch: feature/purchase-tracking-batch-packing-list
Diff: T3 of docs/plans/2026-12-14-purchase-tracking-batch-packing-list-pr.md (`tracking.service.ts`, `tracking.shared.ts`, `internal/production-batch.shared.ts`, `incoming.service.ts` list search, `tracking.schema.ts` field `in_delivery`, their tests)
Position: BE
Checkpoint: T3

Scope: apps/api (purchase tracking batch write guard; QC incoming list search)
Skill: backend-security-review
Findings: 0 found. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: `bun run check:security -- --base 03c60a3676faa8799d611f39cd35359709df7051 --head HEAD` (result in the plan ledger).
Status: PASS

## Scope of the walk

Routes: none added or widened. The batch PUT keeps `validate(...)` and `requirePerm(...)`. The new guard runs inside the PO lock transaction of `executeCommand`, after the idempotency and revision checks, so two writers cannot race a batch against a shipment (D14): a shipment that commits first makes the batch read only; a batch write that commits first lowers the finished quantity before the shipment checks its room. The refusal is the existing code 422 `QUANTITY_ALREADY_SHIPPED` and writes nothing. A save that changes nothing returns the stored batch and writes no journal row (S11 unchanged). The response field `in_delivery` is a derived boolean of data the caller can already read (shipped quantity and batch quantities); it carries no new data.

QC incoming list search: the PO number is added to the prefix search. The list keeps its category scope filter (`assertPurchaseCategory` / the category read keys), so a caller cannot find an incoming of a category they cannot read; the search term goes through Prisma parameters (no raw SQL).

### Coverage (owasp.md)

- Idempotency: unchanged key and hash; replay returns the first answer. Race conditions: covered above, under the PO row lock. N+1: the guard reads the shipped quantity once per write (one coverage query), not per batch.
- A01 / API1 / API5: no scope change; the search stays inside the category filter. A02 to A10, API2, API4, API6 to API10: n/a. API3: one derived boolean added to the response.
