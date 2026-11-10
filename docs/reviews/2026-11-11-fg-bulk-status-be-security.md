# Bulk FG status backend security review

Scope: apps/api (Inventory FG) and the shared FG contract
Skill: backend-security-review
Findings: None in the bulk status change.
Remediation: None needed.
Re-review: Reviewed the committed route, service, shared schemas, and targeted tests at b5c84670. The shared row lock at 53c00445 passed 114 affected tests and independent re-review.
Status: PASS

## Authorization and request bounds

Reviewed 38 FG route registrations in the root, builder, import, stock, stock import, reject, and sheet routers.
The bulk PATCH requires `inventory:fg:write` before body validation. Tests exercise 401 and a non-system FG reader's 403.
A strict request accepts at most 500 bounded slugs and one canonical target status. The route caps the body at 512 KiB.
The controller derives the actor from the authenticated request. Success returns only the changed count.

## Coverage

- Idempotency: replay with the same target makes zero writes. The operation assigns master data status.
- Race conditions: FG locks follow ID order before the membership check. Overlap and adoption race tests pass.
- N+1: one lock query, up to one batched membership query, and one bulk write.
- A01 Access control / API1 / API5 / API7: explicit write permission on the route. FG master data uses the existing global FG scope.
- A02 Misconfiguration / API8: bounded request, existing auth and CORS stack, explicit transaction time limit.
- A03 Supply chain: n/a. The change adds no dependency.
- A04 Cryptography: n/a. The change uses the existing authentication stack.
- A05 Injection: slugs are bound through `Prisma.join` and `Prisma.sql`. A strict schema rejects invalid slugs and extra properties.
- A06 Insecure design / API6: the service locks the live selection before validation. The transaction rejects every write when a selected row is blocked.
- A07 Authentication / API2: the application router authenticates and requires an active account before authorization.
- A08 Data integrity: the server checks current status, deletion, and membership under the locks. Prisma maintains the update timestamp.
- A09 Logging and alerting: the activity entry contains the validated target, changed count, and first changed stored slug.
- A10 Exceptional conditions: application errors return the standard envelope. A rejected transaction rolls back the batch.
- API3 Object properties: the success DTO exposes a count. Conflict details contain only requested slugs, available product codes, and reason values.
- API4 Resource consumption: the body, row count, query count, and transaction time are bounded.
- API9 Inventory: the endpoint lives under the authenticated FG route. The plan assigns the Postman entry to the docs task.
- API10 Third-party APIs: n/a. The transaction makes no outbound call.

## Abuse-case walk

| Input or scenario | Result | Evidence |
|---|---|---|
| Forged actor or invalid status | 422 and unchanged FG | FG route tests |
| Duplicate input and replay | One write per changed row. Replay returns zero. | FG service tests |
| Token missing or read-only | 401 or 403 | FG route tests |
| Missing, trashed, or protected selection | 409 with bounded blocker details. The entire batch rolls back. | FG service, route, and Prodev guard tests |
| Oversized body | 413 before schema validation | FG route tests |
| Posted records, amounts, files | n/a. The endpoint sets FG master data status. | Bulk request schema |
