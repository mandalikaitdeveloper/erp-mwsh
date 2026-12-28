# Frontend security review — RM finalization and column motion

Scope: apps/web/src/features/forecast/rm, apps/web/src/components/ui/table, apps/web/src/test/forecast/rm, apps/web/src/test/components/table
Skill: frontend-security-review
Findings: None open.
Remediation: None needed.
Re-review: Checked grants, confirmation, request scope, the local drag preview and pin readiness through 715aa9100d. security-quality: PASS (54 changed files, 1 security scope(s))
Status: PASS

Kujangga, FE. The [plan](../plans/2026-12-28-rm-period-actions.md) changes controls on existing lists.

## Coverage

- **Access control (A01, API1, API5, API7).** The route and sidebar still require RM read access.
  The menu requires both grants. Individual actions use `Can`. Tests exercise both, either and neither.
  The PATCH handlers in `rm-forecast.route.ts` enforce `forecast:rm:finalize` and `forecast:rm:unfinalize` independently.
- **Configuration, dependencies and cryptography (A02–A04, API8).** The change adds no environment variable, package, secret or cryptographic operation.
- **Injection and logging (A05, A09).** Labels are static. The drag uses an internal column ID and numeric rectangles.
  No external drop payload becomes content. No new HTML, redirect or logging path exists.
- **Design and integrity (A06, A08, API6).** Opening the menu or dialog sends no mutation. The existing dialogs take a month and year.
  They cannot derive a monthly lock from visible rows or the approval stage. Selection never changes the period payload.
- **Authentication and errors (A07, A10, API2).** The hooks keep the existing service, `apiFetch`, error handling and query invalidation.
  The preview writes no credentials or application data. Only a successful drop changes the saved preferences.
- **Idempotency and races.** Existing dialogs disable submission while pending. These contracts have no idempotency key.
  Server transactions lock eligible rows and update by status. The controls add no automatic retry after a lost response.
- **HTTP N+1.** Neither the trigger nor the animation adds a request per row. No new status query runs.

## Evidence

The RM suite passed 380 tests. The table suite passed 72 tests. Browser checks used a separate local seed and blocked business writes.
Both dialogs opened and returned keyboard focus. Drag cancellation, pinning, reset and reduced motion passed in Chrome.

### T2 correction at 715aa9100d

Rechecked the shared pin hook and its tests. The readiness check uses the table key and default column IDs in memory.
The browser still stores only column preferences under the same keys. No new request, credential, logging, rendering or permission path exists.
The correction has no open security findings.
