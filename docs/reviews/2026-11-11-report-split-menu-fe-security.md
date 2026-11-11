# Frontend security evidence — Report split menu

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/rm, apps/web/src/features/inventory/fg, apps/web/src/components/ui
Findings: none
Remediation: not needed
Re-review: Checked that the report action and column menu have separate controls and retain the existing callbacks.
Status: PASS

### Coverage (owasp.md)

- Idempotency, race conditions, and N+1: Opening the menu sends no request. The report action uses its existing pending state.
- A01 / A07 / API1 / API2 / API5 / API7: The existing permission checks still gate the reports.
- A02 / A03 / A04 / API8: Configuration, dependencies, tokens, and cookies are unchanged.
- A05 / A06 / A08 / API3 / API6: React renders menu labels. Column keys and report query parameters are unchanged.
- A09 / A10: The existing report callbacks handle errors and blocked print windows.
- API4 / API9 / API10: Requests, routes, limits, and integrations are unchanged.
