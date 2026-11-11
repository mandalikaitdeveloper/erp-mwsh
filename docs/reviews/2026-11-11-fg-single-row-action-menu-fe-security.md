# Frontend security evidence — FG row action menu

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg
Findings: none
Remediation: not needed
Re-review: Checked action permissions, the selected product slug, dialog focus, and delete confirmation.
Status: PASS

### Coverage (owasp.md)

- Idempotency, race conditions, and N+1: The menu adds no requests. Confirmation uses the existing delete mutation.
- A01 / A07 / API1 / API2 / API5 / API7: Each menu item uses its existing permission-gated callback. The API retains its permission checks.
- A02 / A03 / A04 / API8: Configuration, dependencies, tokens, and cookies are unchanged.
- A05 / A06 / A08 / API3 / API6: React renders menu text and trigger IDs. Edit and delete use the selected row slug.
- A09 / A10: The existing mutation handlers report errors. Cancellation restores focus to the row trigger.
- API4 / API9 / API10: Requests, routes, and integrations are unchanged.
