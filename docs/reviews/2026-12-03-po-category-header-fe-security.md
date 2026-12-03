# Frontend security evidence — Purchase order list layout

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po/components and the purchase order list page tests
Findings: none
Remediation: not needed
Re-review: Checked category grants, URL patches, list queries, draft capabilities, and column settings.
Status: PASS

## Coverage

- Access control (A01, API1, API5, API7). The route resolves a readable category. Only readable categories appear in the header.
- The document and line feeds use the existing category-scoped queries. Both API routes enforce purchase read grants.
- Creation still uses the selected category and the existing draft capability checks.
- Integrity and concurrency (A06, A08, API6). Category selection changes only a URL filter. It performs no write or retryable mutation.
- Injection (A05). React renders labels as text. The column menu renders into the local filter row.
- Authentication and cryptography (A04, A07, API2). The UI uses the existing session and permission hooks.
- Configuration, dependencies, and integrations (A02, A03, API8, API9, API10). The patch changes only UI composition and tests.
- Resource consumption (API4). The table owns its column settings. Rendering the menu adds no query or per-row request.
- Properties and failures (API3, A09, A10). The response contract, logs, loading states, and error handling keep their existing behavior.
