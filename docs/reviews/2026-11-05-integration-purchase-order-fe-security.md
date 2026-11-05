# Frontend security evidence — integration purchase order

Skill: frontend-security-review
Scope: apps/web/src/features/integration-client (`integration-client.labels.ts`, `integration-client-form.schema.ts`, `components/integration-client-form-dialog.tsx`, `integration-docs.openapi.ts`, `integration-docs.content.ts`, `components/integration-docs.tsx`)
Reviewed: branch `feature/integration-purchase-order`, head `e9b86bf2` (T1 labels, T6, T7, T9); reviewer: Claude Code `claude-opus-5-5` (the builder; the CODE review by `codex:gpt-6.1-sol` follows)
Findings: none
Remediation: not needed
Re-review: `bun run check:security` on the committed branch with this file (result in the ledger row `security`)
Status: PASS

## Frontend Security Review — integration purchase order

Entry points reviewed: 2, both existing; no new route, service, hook, or API call:

| Entry | Hook → service | Backend route + key |
|---|---|---|
| Client dialog "Tambah Client" / "Ubah Client" (`integration-client-form-dialog.tsx`) | `useFormIntegrationClient` → `create` / `update` (unchanged) | POST / PUT `/api/app/integration-clients` → `requirePerm(system:integration:manage)` (unchanged) |
| Docs panel on `/integration-client/$code` (`integration-docs.tsx`) | none; static OpenAPI file imported at build | page guarded by `system:integration:read` (unchanged) |

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Coverage (owasp.md)

- Idempotency: n/a: the client create and update schemas have no `idempotency_key`; the change adds no mutation. Double submit: the existing pending state; the backend validates every save.
- Race conditions: n/a: no new write path.
- N+1: not found: no new API call; the panel parses one static document; no call per row (FD06).
- A01 Access control / API1 / API5 / API7: not found: the dialog and panel keep their existing guards and `<Can>`; the backend `requirePerm` and the shared scope schema stay the authority; the group rule is UX only (FF05, BR12).
- A02 Misconfiguration / API8: n/a: no env, `VITE_*`, or config change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token handling changed.
- A05 Injection: not found: no `dangerouslySetInnerHTML`; labels and OpenAPI text render as React text; no `href` from data.
- A06 Insecure design / API6: not found: the form-only `purchase_order_enabled` never reaches the request body (the converter returns only DTO fields; form logic test).
- A07 Authentication / API2: n/a: session and refresh code unchanged.
- A08 Data integrity: not found: no authority field sent; scopes come from fixed registry values.
- A09 Logging and alerting: n/a: no `console.*` added.
- A10 Exceptional conditions: not found: an empty PO group shows a field message; a parser error for an unknown 200 shape names the operation (logic test).
- API3 Object properties: n/a: the frontend sends the existing client request DTO only.
- API4 Resource consumption: n/a: no new request.
- API9 Inventory: n/a: no new route.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue

- Authorization: no new screen; existing guards unchanged.
- Tokens: no Web Storage, no server-side store writes, no token in URLs or query keys.
- Integrity: no authority fields in requests; no `idempotency_key` in this contract; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`; no print builder touched.
