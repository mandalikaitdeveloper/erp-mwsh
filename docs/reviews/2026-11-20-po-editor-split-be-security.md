# Backend security evidence — po-editor-split (T2)

Skill: backend-security-review
Scope: apps/api (T2, commit 1ff83ceaf)
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base d12bbc2e3df18189043d303e2bfe5b837cc81be0 --head HEAD` → `security-quality: PASS (28 changed files, 2 security scope(s))`, exit 0
Status: PASS

## Backend Security Review — unused code removal (#373)

Fast security check (flow §2.1) on commit 1ff83ceaf: 23 files in `apps/api/src`, 11 lines added, 81 removed. The change removes unused imports, locals, constants, and types. It renames three unused parameters with a `_` prefix. It makes one import type-only. It adds no route, query, permission key, or request field.

- Routes and authorization: no `requirePerm`, `validate`, or route registration line changes. Controller edits only rename the unused `c` of the two `templateHandler` functions to `_c`.
- Dead code check: the removed sanitizers (`sanitizeString`, `sanitizeNumber`, `normalizeGender`) are not read anywhere in their files (tsc TS6133). The FG and RM import schemas keep their sanitizers in `@erp/shared`. The removed `PAGE_SIZE` constants and `RM_EXPORT_MAX_ROWS` have no other user in `apps/` or `packages/`. `SUPPLIER_EXPORT_MAX_ROWS` stays exported because the supplier tests use it.
- Dropped guard check: the size cap of exports runs through `assertReportSize`; `approval.service.ts` still imports `findMasterRate` and no longer calls the three removed helpers; `actorEmail` in `clean` and `upsertTotalNeedHorizonRm` is unused because the controller writes the activity log. Signatures and callers stay the same.
- Raw SQL: `settings.service.ts` changes `deletes.map((entry) => year)` to `deletes.map(() => year)` inside the tagged template. The value list is the same.

### Coverage (owasp.md)
- A01 Access control / API1 / API5: n/a: no authorization code changes.
- A02, A03, A04, A06, A07, A08, A09, API2, API3, API4, API6 to API10: n/a: no config, dependency, crypto, token, response, or flow change.
- A05 Injection: not found: the only SQL edit keeps the tagged template and the same bound values.
- A10 Exceptional conditions: n/a: no error path changes.
- Idempotency, race conditions, N+1: n/a: no write or loop added.

### ✅ Checked, no issue
- Web `tsc` 0 errors; web gate exit 0; API gate exit 0; parity exit 0.
