# Security review: be track of back-merge-s3-presign-long-filename

Date: 2026-12-17
Branch: chore/back-merge-s3-presign-long-filename
Diff: `git diff origin/staging...HEAD -- apps/api` (merge a36969406, port efad40117)
Position: BE
Checkpoint: T2 of docs/plans/2026-12-17-back-merge-s3-presign-long-filename.md

Scope: apps/api/src/lib/s3.ts (from #990), qc/attachment, purchase/po/term-document, inventory/fg/stock/reject, warehouse/stock/condition, warehouse/stock/disposal, warehouse/stock/outlet-return (download services)
Skill: backend-security-review
Findings: none. Severity count: High 0, Medium 0, Low 0.
Remediation: none needed
Re-review: `bun run check:security -- --base 85a78d43ec9ede19075fc3c694e3d76f57b03464 --head HEAD` printed `security-quality: PASS (27 changed files, 1 security scope(s))` on the final records (22 before the review records, L570, L571, and the CI test fix).
Status: PASS

## Scope of the walk

Routes reviewed: 0 added, 0 changed. The six download routes keep their `requirePerm`, `validate`, owner scope, and tests. Only the line that builds the Content-Disposition header changed in each service.

- Header injection (S26): `buildContentDisposition` encodes the file name per RFC 5987 (`encodeURIComponent` plus `' ( ) *`). Quotes, CR/LF, and `;` never reach the header raw. The three warehouse services pass the fixed value `inline`.
- Behavior change: the warehouse headers now also encode `' ( ) *`, which is stricter. The existing condition test (`Berkas Reject ü.pdf`) keeps its exact header.
- Trimming changes only the browser file name, never the stored `original_name` or the storage key. The loop is bounded by the 255-character name (S22).
- Error leakage (E04): a Bun signing error maps to `StorageError` `S3_PRESIGN_ERROR`; no credential, bucket, or key text reaches the client.
- No new route, permission, dependency, env variable, SQL, job, migration, or response field.

## Business rules and tests (checklist 0)

| Rule | Test |
|---|---|
| Condition download signs a long Mandarin name | `warehouse/stock/condition/attachment.download.test.ts` (real Bun presign) |
| Disposal download signs a long Mandarin name | `warehouse/stock/disposal/disposal.attachment.test.ts` (real Bun presign) |
| Outlet return download answers 200 for a long Mandarin name | `warehouse/stock/outlet-return/outlet-return.routes.test.ts` (route, real Bun presign) |
| #990 rules (limit, QC, term document, reject, error mapping) | `lib/s3.presign-limit.test.ts`, `lib/s3.test.ts`, QC and term-document service tests |

## Abuse-case walk

Download endpoints (GET, read only): tamper (header value comes from the stored name only: ok), repeat (no state: n/a), low-priv (unchanged `requirePerm`; the outlet return route test keeps its 403 case: ok), other scope (unchanged document lookup: ok), file name: encoded and trimmed (ok).

### Coverage (owasp.md)

- Idempotency: n/a, no write path changed.
- Race conditions: n/a, no state.
- N+1: none added.
- A01 / API1 / API5: no route or scope change. A02: no secret in the new error. A03: no dependency change. A04–A08: n/a or unchanged. A09: `S3_PRESIGN_ERROR` names the cause in logs. A10: the signing error no longer leaks as a credentials message. API2, API3, API6–API10: n/a. API4: header length bounded.
