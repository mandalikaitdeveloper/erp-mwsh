# Frontend security evidence — FG Trash toolbar

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg
Findings: none
Remediation: not needed
Re-review: Checked the delete permission, confirmation, and request scope for Trash cleanup.
Status: PASS

### Coverage (owasp.md)

- Idempotency, race conditions, and N+1: The change moves the existing control. Mutation and query handling are unchanged.
- A01 / A07 / API1 / API2 / API5 / API7: The same delete permission gates the action. The API retains its permission check.
- A02 / A03 / A04 / API8: Configuration, dependencies, tokens, and cookies are unchanged.
- A05 / A06 / A08 / API3 / API6: The dialog states that cleanup covers all Trash. Confirmation still triggers the existing request.
- A09 / A10: Logging and error handling are unchanged.
- API4 / API9 / API10: Requests, routes, and integrations are unchanged.
