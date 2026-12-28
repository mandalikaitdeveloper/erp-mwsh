# Frontend security review — RM column reset

Scope: apps/web/src/features/forecast/rm, apps/web/src/components/ui/table, apps/web/src/test/forecast/rm
Skill: frontend-security-review
Findings: None.
Remediation: None needed.
Re-review: Checked the column preferences, report projection and reset callback at fdcbcdb586. security-quality: PASS (49 changed files, 1 security scope(s))
Status: PASS

Kujangga, FE. The [plan](../plans/2026-12-28-rm-column-reset.md) covers layout preferences on existing RM recommendation lists.

## Coverage

- **Access control (A01, API1, API5, API7).** The route guard and sidebar use `forecastRm.read`. The list and report routes require `forecast:rm:read`.
  Existing controls keep their permission checks. Moving a column cannot grant a WO action.
- **Configuration, dependencies and cryptography (A02–A04, API8).** The change adds no package, environment variable, public service or cryptographic operation.
- **Injection and integrity (A05, A08).** React renders the labels. The grid projects saved IDs onto actual columns.
  `visibleRmPlanningColumns` deduplicates IDs and checks each against `RmPlanningColumnSchema`. CSV and print still use the existing report builders.
- **Design and authentication (A06, A07, API2, API6).** The browser stores column IDs, order, visibility and pin preferences.
  The reset callback has no access to credentials, period actions, selection updates or business mutations.
- **Logging and exceptions (A09, A10).** The change adds no logging, redirects or untrusted HTML. The width warning contains static text.
- **Idempotency, race conditions and HTTP N+1.** The controls issue no requests. They create no submission, retry or lost-answer path.
  Viewport fitting projects the saved layout without writing the temporary result to storage.

## Checks

The 445 targeted tests passed. Chrome used an isolated local seed with business writes blocked.
The browser restored preferences after reload. A keyboard reset restored the default pins, visibility and horizontal position.
