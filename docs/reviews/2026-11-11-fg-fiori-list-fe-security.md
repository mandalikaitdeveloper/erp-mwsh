# Frontend security evidence — FG list report

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg, apps/web/src/app/(application)/inventory/fg
Findings: none
Remediation: not needed
Re-review: Compared the list and row controls with the existing route guards and mutation services.
Check result: security-quality: PASS (10 changed files, 1 security scope(s))
Status: PASS

The list and report controls use `fgRead`. The create, edit, status, restore, and sheet controls use `fgWrite`.
The delete and purge controls use `fgDelete`. The route and sidebar keep the `fgRead` guard.
Forecast parameters use `fgForecastRead`. The table keeps this check for the four forecast columns.
Delete and purge use `ConfirmDialog`. They await the existing mutations and keep the dialog open on failure.

### Coverage (owasp.md)

- Idempotency: The refactor does not change request bodies or idempotency keys.
- Race conditions: Restore and row sheet sync disable repeat actions while pending. Delete and purge await completion.
- N+1: The filter pickers fetch two option lists per screen. The rows fetch no extra data.
- A01 Access control / API1 / API5 / API7: Checked list, report, write, and delete controls against existing route permissions.
- A02 Misconfiguration / API8: No environment or runtime configuration changes.
- A03 Supply chain: No package or lockfile changes.
- A04 Cryptography: No changes to tokens, cookies, or cryptographic code.
- A05 Injection: Product fields render as React text. Filter values use the existing typed URL and service.
- A06 Insecure design / API6: Existing services remain responsible for validating mutations.
- A07 Authentication / API2: No changes to the session bootstrap, refresh, or token storage.
- A08 Data integrity: Selection uses stable slugs. Existing services own the bulk operation and report scope.
- A09 Logging and alerting: No new logging. Load errors show generic retry text.
- A10 Exceptional conditions: Loading, empty results, and errors have distinct states.
- API3 Object properties: No changes to returned properties or payload fields.
- API4 Resource consumption: The list keeps pagination and the existing picker limits.
- API9 Inventory: No changes to routes or endpoints.
- API10 Third-party APIs: Sheet sync keeps the existing service and server permission.
