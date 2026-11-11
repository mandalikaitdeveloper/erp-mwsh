# Bulk FG status frontend security review

Skill: frontend-security-review
Scope: apps/web (Daftar Produk, FG mutation, and table selection hook)
Findings: None in the bulk status change.
Remediation: None needed.
Re-review: Checked the full component, mutation, service, route, and automated tests. security-quality: PASS (37 changed files, 2 security scope(s)).
Status: PASS

## Entry point

Daftar Produk route and sidebar use FG read permission. The selection bar requires FG write permission for the bulk action.
The dialog calls the FG mutation hook. The service sends one PATCH through apiFetch. The API enforces the same FG write permission.

## Coverage

- Idempotency: a submission guard prevents duplicate clicks. Repeating the target at the API produces zero writes.
- Race conditions: the dialog checks its active snapshot before submitting. Late success cannot clear a different selection or context.
- N+1: the service sends one request for the checked slugs. The transport test asserts the exact call.
- A01 Access control / API1 / API5 / API7: route guard, sidebar permission, Can, and API permission were checked.
- A02 Misconfiguration / API8: the change uses the existing auth transport and frontend runtime configuration.
- A03 Supply chain: n/a. The change adds no dependency.
- A04 Cryptography: n/a. Existing token handling remains in the auth layer.
- A05 Injection: blocker details are parsed with the shared schema. React renders labels, codes, slugs, and field messages as text.
- A06 Insecure design / API6: the form sends the checked slug snapshot and one status. The server validates permissions and status eligibility.
- A07 Authentication / API2: the action uses apiFetch and its existing refresh and error behavior.
- A08 Data integrity: the backend transaction owns the write and its changed count. The UI reports the server result.
- A09 Logging and alerting: the UI logs no tokens, identifiers, or request bodies. The existing error atom displays a generic fallback.
- A10 Exceptional conditions: structured blockers and validation details reach the form. The selection survives failure.
- API3 Object properties: the request contains only slugs and status. Blocker values use the shared DTO.
- API4 Resource consumption: the selection cap matches the server limit. Blocker list size is bounded by the same limit.
- API9 Inventory: method, path, schema, and permission match the implemented API route.
- API10 Third-party APIs: n/a. The mutation calls the ERP API.
