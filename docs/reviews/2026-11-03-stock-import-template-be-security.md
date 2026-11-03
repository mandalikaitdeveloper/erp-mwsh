# Security evidence — stock-import-template (backend)

Skill: backend-security-review
Scope: apps/api/src/modules/application/inventory/rm/stock/import, apps/api/src/modules/application/inventory/fg/stock/import
Tier: Standard (track be, tasks T1 and T2), diff `95f2a1ae..HEAD`.

Entry points reviewed: 2
- `GET /api/app/inventory/rm/stock/import/template` → `rm/stock/import/import.controller.ts` `templateHandler` → `import.service.ts` `template`.
- `GET /api/app/inventory/fg/stock/import/template` → `fg/stock/import/import.controller.ts` `templateHandler` → `import.service.ts` `template`.

Findings:
- F1 (low, integrity): the formula escape prefixes `'` to a cell that starts with `=`, `+`, `-`, `@`, tab, or CR.
  The import does not strip that `'`. An item code such as `=X1` downloads as `'=X1` and re-imports as "not found".
  The `'` prefix does not round-trip (`export-csv/references/backend.md`). Real barcodes and FG codes seldom start with these characters.
  Impact: a failed preview row, no data change.
- F2 (low, resource limits, S15): the template routes have no `rateLimiter`. Each call runs two reads and renders every active item.
  The caller holds the stock write permission. No other export route has a limiter today (S15 gap, recorded in `export-csv`).
- F3 (info, resource limits): the template has no row cap. Rows equal the active items (dev: 75 RM, 43 FG).
  A catalog above 5,000 items gives a file whose fully filled form fails the import `MAX_ROWS` (413). The two reads stay bounded by the catalog size.

Checked, no issue:
- Authorization (S01): both routes use `requirePerm` with the upload key (`inventory:rm-stock:write`, `inventory:fg-stock:write`). 401 and 403 route tests pass.
- Input: the routes read no body, query, or param. There is no `validate` and nothing to inject.
- Formula injection (S18): every cell, header and item code, goes through `csvCell` (formula prefix, RFC 4180 quoting). Tests cover `=`.
- Data exposure: the file holds item codes and active warehouse slugs. The caller can already read both. `QC_INCOMING` warehouses and soft-deleted rows are excluded.
- Integrity: the endpoint is read only. No write, no queue, no cache entry. Activity log is not needed (S02 asks it for mutations).
- Raw SQL, N+1: Prisma `findMany` only, two reads in `Promise.all`, no loop query.
- Error leakage: no new error path. Failures use the global `errorHandler`.
- Response (H05): `csvResponse` sets `text/csv; charset=utf-8` and a fixed attachment filename. No user input reaches a header.

Coverage (owasp.md):
- Broken access control: no issue. Injection: none. Security misconfiguration: none.
- Sensitive data: none. Idempotency and race: not applicable (read only). Vulnerable components: no dependency change.

Dispositions (orchestrator):
- F1 (low): ACCEPTED. Fixed.
- F2 (low): REJECTED. The global per-account `rateLimiter` in `apps/api/src/app.ts:78-89` covers every `/api` route.
  The template is two indexed reads behind a write permission. S15 targets login, refresh, and integration.
- F3 (info): DEFERRED as a recorded risk. The catalog is far below the 5,000-row import cap (dev: 75 RM, 43 FG).

Remediation:
- F1: fixed in d19aba04. `preview()` of both import services strips one leading `'` from the BARCODE / CODE cell
  when the next character is `=`, `+`, `-`, or `@`. An id such as `'X` stays as is. Tests added in both `service.test.ts` files.
- F2: no change (rejected).
- F3: no change (deferred). Record the 5,000 item limit in the module docs (docs track).

Re-review:
- `bun run --cwd apps/api test src/test/inventory/rm/stock/import src/test/inventory/fg/stock/import`: 113 pass, 0 fail.
  RED before the fix: 2 fail (the new round-trip tests). GREEN after the fix.
- `bun run --cwd apps/api check:conventions`: 0 error, 0 warn.
- `bun run --cwd apps/api check:arch`: 23 pass, 0 fail.
- `bun run --cwd apps/api typecheck:heap`: no output, clean.

Status: PASS
