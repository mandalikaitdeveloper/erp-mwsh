# Frontend security evidence — FG table toolbar

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg, apps/web/src/components/ui/table
Findings: none
Remediation: not needed
Re-review: Checked existing access gates, report scopes, and action callbacks in the new toolbar.
Check result: security-quality: PASS (15 changed files, 1 security scope(s))
Status: PASS

### Coverage (owasp.md)

- Idempotency: The toolbar keeps the existing mutation hooks and request schemas.
- Race conditions: The status dialog keeps its submission guard. Others and export actions disable while pending.
- N+1: The toolbar introduces no queries. It reuses the table's column settings.
- A01 Access control / API1 / API5 / API7: FG write, delete, and read controls still use their existing permissions.
- A02 Misconfiguration / API8: The change adds no configuration.
- A03 Supply chain: The dependency manifests and lockfile are unchanged.
- A04 Cryptography: The change adds no token, cookie, or cryptographic handling.
- A05 Injection: The toolbar renders counts as React text and reuses the existing Sheet link.
- A06 Insecure design / API6: The report and mutation services retain their request validation.
- A07 Authentication / API2: The toolbar uses the existing session and permission hooks.
- A08 Data integrity: Selected reports keep their selected slugs. Filtered reports keep the current filters.
- A09 Logging and alerting: The toolbar keeps the existing mutation feedback.
- A10 Exceptional conditions: Pending actions are disabled. Existing failures use the existing error feedback.
- API3 Object properties: The report and mutation fields are unchanged.
- API4 Resource consumption: Existing limits for list size, bulk status, and reports still apply.
- API9 Inventory: The change adds no endpoints.
- API10 Third-party APIs: The existing Sheet URL and sync service are reused.
