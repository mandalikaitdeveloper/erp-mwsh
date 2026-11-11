# Frontend security evidence — FG Others toggle

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/fg
Findings: none
Remediation: not needed
Re-review: Checked the FG write gate, current-page selection, and existing mutation contract.
Check result: security-quality: PASS (9 changed files, 1 security scope(s))
Status: PASS

### Coverage (owasp.md)

- Idempotency: The existing mutation sets a boolean value for the supplied product slugs.
- Race conditions: The switch and mixed-value choices disable during the mutation and list fetch.
- N+1: The control derives state from the current page. It issues no extra read queries.
- A01 Access control / API1 / API5 / API7: The control uses the existing FG write permission.
- A02 Misconfiguration / API8: The change adds no runtime configuration.
- A03 Supply chain: The change adds no dependencies.
- A04 Cryptography: The change adds no token, cookie, or cryptographic handling.
- A05 Injection: The toolbar renders state labels and counts as React text.
- A06 Insecure design / API6: A mixed selection needs an explicit choice of the new value.
- A07 Authentication / API2: The existing session and permission hooks remain in use.
- A08 Data integrity: The action sends checked slugs from the active page and a boolean value.
- A09 Logging and alerting: The existing mutation reports success and failure.
- A10 Exceptional conditions: The control disables when the current page has no checked products.
- API3 Object properties: The mutation fields are unchanged.
- API4 Resource consumption: The change retains the page size and request limits.
- API9 Inventory: The change adds no endpoints.
- API10 Third-party APIs: The change adds no external requests.
