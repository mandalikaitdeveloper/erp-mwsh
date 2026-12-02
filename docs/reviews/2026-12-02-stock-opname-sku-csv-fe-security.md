# Frontend security evidence — Stock Opname SKU CSV

Skill: frontend-security-review
Scope: apps/web/src/features/warehouse/stock-opname
Findings: none
Remediation: not needed
Re-review: Upload-dialog UI tests passed (5 tests) and API+web typecheck passed. `bun run check:security -- --base "$(git merge-base origin/main HEAD)" --head HEAD` passed at `d4e0c057c`: `security-quality: PASS (13 changed files, 2 security scope(s))`; rerun after this evidence update.
Status: PASS

## Frontend Security Review — Stock Opname SKU CSV

Entry points reviewed: `StockOpnameUploadDialog` → `useActionStockOpname` → existing preview/save services → `/counts/preview` and `/counts` routes with `warehouse:opname:write`.

### Coverage (owasp.md)
- Idempotency: n/a; the changed UI is help text only and adds no mutation.
- Race conditions: not found; no request ordering or state change was added.
- N+1: not found; no API call or data loop was added.
- A01 Access control / API1 / API5 / API7: not found; existing route, guard, and service scope remain unchanged; no outbound URL.
- A02 Misconfiguration / API8: not found; no config, headers, or route changed.
- A03 Supply chain: n/a; no dependency changed.
- A04 Cryptography: n/a; no credential or cryptographic behavior changed.
- A05 Injection: not found; help text renders as React text; no HTML injection or formula output was added.
- A06 Insecure design / API6: not found; guidance tells users to import SKU as text and explains the ambiguity limit.
- A07 Authentication / API2: not found; auth/session behavior is untouched.
- A08 Data integrity: not found; backend lookup and preview behavior are unchanged by this UI-only guidance.
- A09 Logging and alerting: not found; no logs or event behavior added.
- A10 Exceptional conditions: not found; no error handling changed.
- API3 Object properties: n/a; no request or response properties changed.
- API4 Resource consumption: not found; existing upload limits and rate controls remain.
- API9 Inventory: n/a; no route added.
- API10 Third-party APIs: n/a; no third-party call.

### Checked, no issue
- Authorization: existing route remains guarded by `warehouse:opname:write`; no gating code changed.
- Tokens: no token, persistence, URL, or auth code changed.
- Integrity: no client value or upload payload changed.
- Rendering: React renders the Indonesian instructions as text, without `dangerouslySetInnerHTML`.
- Upload: existing shadcn Button triggers the file input; file name remains display-only; server limits remain active.
