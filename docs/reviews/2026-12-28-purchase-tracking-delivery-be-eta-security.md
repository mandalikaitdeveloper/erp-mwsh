# Security review: be-eta track of purchase tracking delivery (T13 of PU4)

Date: 2026-12-28
Branch: feature/purchase-tracking-delivery-be-eta
Diff: T13 of docs/plans/2026-12-28-purchase-tracking-delivery.md (`tracking.service.ts` PO ETA region, `tracking-eta-history.shared.ts`, `tracking.controller.ts`, `tracking.route.ts`, their tests)
Position: BE
Checkpoint: T13

Scope: apps/api (purchase tracking: PUT /:poSlug/eta, GET /:poSlug/eta-history)
Skill: backend-security-review
Findings: 0 found. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed.
Re-review: `bun run check:security -- --base 6649d73614 --head HEAD` (result in the plan ledger).
Status: PASS

## Scope of the walk

Routes added: two. Both sit in `tracking.route.ts` with `requirePerm(...)` before the handler.

- `GET /:poSlug/eta-history`: `requirePerm(trackingRead)`, then `validate("param")` and `validate("query")` with the list window (`take` max 500, window max 10,000 rows). The service reads the PO through `findScopedPo`, so the category scope applies and a PO outside the scope gives 404 (IDOR). The history is one SQL statement with tagged-template parameters; no string interpolation and no `$queryRawUnsafe`.
- `PUT /:poSlug/eta`: `requirePerm(trackingRead)`, then `requirePerm(trackingWrite)`, then `limitBody()` (256 KiB), then `validate("param")` and `validate("json")` with a strict schema (unknown keys give 400).

Write path: the handler runs through `executeCommand`. The write-access assertion, the category scope, and the PO row lock come first. The idempotency replay lookup comes before the state checks. A replay returns the stored answer and writes no journal row and no activity log. The same key with a different body gives 409 `IDEMPOTENCY_CONFLICT`. Two parallel submits with one key give one write (covered by a test).

Integrity (D14, S11): the revision uses `version` as an optimistic guard. `updateMany where {po_id, version}` with a count check gives 409 `STALE_VERSION` when another writer won. The first set creates the row; a unique primary key on `po_id` stops a double create. A revision needs a reason (BR8), refuses the same date, refuses a date before the PO date, and refuses a PO that is cancelled or fully shipped (AC27). The first ETA is frozen by the database trigger. The revision never writes `expected_delivery_date` (BR20). The actor comes from the token, never from the body. The response `eta` block is derived from server data.

Sensitive data: the history returns the actor email of the revision author, the same field the existing `/changes` journal returns under the same read key. No other personal data. Error messages carry no internals.

Resource limits: the history is paged and bounded; each page runs one query plus one count query, with no query in a loop (N+1 none).

### Coverage (owasp.md)

- A01 / API1 / API5: scope check on both routes; write needs the write key; tested 401, 403, 404 out of scope.
- A03 / API8: parameterized SQL only; strict JSON schema; query window bounded.
- A04 / API6: idempotency, optimistic version, row lock; races covered by tests.
- A09: the controller writes one activity log row per real write, none per replay.
- A02, A05 to A08, A10, API2, API3, API4, API7, API9, API10: n/a (no token, config, upload, outbound call, or new data class).
