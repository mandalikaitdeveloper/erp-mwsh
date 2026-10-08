# Inventory forecast parameter permissions — backend

Scope: apps/api
Skills: rbac-permissions, backend-controller-routes, backend-service, backend-import-pipeline, backend-type-safety, backend-testing, backend-security-review, requesting-code-review, verification-before-completion.
Status: PASS

Findings: Explicit FG planning fields and RM Z-value require their registered
Forecast write permission in addition to existing route-level Master write.
The conditional guard checks undefined rather than truthiness: zero/null
cannot bypass it. It runs before Master service calls and builder transactions.
NEW RM builder items have their own RM Forecast guard. System bypass remains
through hasPerm/requirePerm, not ad hoc role handling.

FG imports always write percentages; execute requires both write permissions.
RM import enqueue inspects valid, owner-scoped cached rows for explicit Z-value,
rejects before enqueue, and releases its lock through the existing catch path.
No worker, raw SQL, cache ownership, file parser or concurrency changes.
Internal service defaults preserve existing trusted callers; the HTTP caller
always supplies its token-derived authorization flag. Read masking remains
independent. Forecast-domain engines/configuration retain their own guards.

Remediation: Added conditional authorization and aligned tests that formerly
encoded Master-only parameter writes. Read-masking fixtures now remove only
read permission, preserving independent write permission for their assertions.

Re-review: Independent backend reviewer inspected the complete affected diff;
no findings remain. Existing schema validation, DTOs, activity logging,
transactions, escaped SQL, status envelopes and base route guards preserved.
No migrations, new models, secrets or new keys. API README/integration guides
document affected methods, fields, permissions, independent read scope and 403.

## Verification and test-slot ownership

Owner: root. PostgreSQL `flamboyan_test`, Redis DB 1, exclusive test sessions
23831 (RED), 36989 (new GREEN), 59089 (affected regressions). Each validates
effective test targets, backs up PostgreSQL/Redis, applies existing pending
test migrations within that backup, and restores both before slot release.
Development databases and real position permissions were not mutated.

- [x] RED: 2 pass / 6 fail reproduce missing conditional guards.
- [x] New real route tests: 10 pass / 0 fail, 41 assertions.
- [x] Affected FG/RM CRUD, builder, imports and RM import service:
  150 pass / 0 fail across 7 files, 325 assertions.
- [x] Verify unchanged values after rejection, ordinary Master updates,
  defaults, system bypass, both writes, write-only masking, zero/null,
  alternate builder/import paths, lock cleanup and authorized retry.
- [x] API conventions: zero errors/warnings; architecture: 21 checks passed.
- [x] Final API typecheck and production build exited 0 (Bun 1.3.14).
- [x] Postman validation, workflow/parity and security scan passed;
  security scan reported zero findings and zero evidence errors.

K6: skipped — not requested. Migration suite N/A: no migration changes.
