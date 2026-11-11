# Frontend security evidence — FG row actions

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg, apps/web/src/components/ui/dialog
Findings: none
Remediation: not needed
Re-review: Checked the existing action permissions, row slug, and confirmation behavior.
Status: PASS

### Coverage (owasp.md)

- Idempotency and race conditions: The confirmation disables submission while the request is pending. The existing delete service handles the request.
- N+1: The row controls add no read queries.
- A01 Access control / API1 / API5 / API7: Each action uses the existing permission-gated callback. The API retains its permission checks.
- A02 Misconfiguration / API8: Runtime configuration is unchanged.
- A03 Supply chain: Dependency manifests and the lockfile are unchanged.
- A04 Cryptography: Token and cookie handling are unchanged.
- A05 Injection: React renders the product code and name as text.
- A06 Insecure design / API6: The menu opens a confirmation dialog. Only confirmation calls the delete callback.
- A07 Authentication / API2: The actions use the existing session.
- A08 Data integrity: Confirmation submits the slug of the product shown in the dialog.
- A09 Logging and alerting: The existing delete mutation handles notifications and errors.
- A10 Exceptional conditions: A failed request leaves the confirmation dialog open.
- API3 Object properties: The request shape is unchanged.
- API4 Resource consumption: The confirmation calls the existing endpoint once per submission.
- API9 Inventory: Routes and endpoints are unchanged.
- API10 Third-party APIs: The sheet action uses the existing sync callback.
