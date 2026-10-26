# Frontend security evidence — POS stock documents, plan 1

Skill: frontend-security-review
Scope: apps/web/src/features/integration-client (`integration-docs.openapi.ts`, `components/integration-docs.tsx`, `integration-docs.content.ts`, `integration-client.labels.ts`); diff `297ba6b6..8e056108`, tasks T2 (label) and T8.
Findings: none.
Remediation: not needed.
Re-review: on commit 8e056108, run from the repo root on 2026-10-26.
- `bun run --cwd apps/web gate` → 0 error, 1 warn (F003 on `anchor-group-form-dialog.tsx`, not this branch), 1778 logic tests pass
- `bun run --cwd apps/web test:ui src/test/integration-client` → 4 pass
- `bun run --cwd apps/web test:logic src/test/integration-client/integration-docs.test.ts` on the regenerated OpenAPI file → 12 pass
Status: PASS

## Frontend Security Review — integration docs panel and scope label

Entry points reviewed: 2
- `/integration-client/$code` → `IntegrationClientDetail` → `IntegrationDocs` (static docs from the bundled `docs/integration/openapi.v1.json`; no API call added) → read guard `system:integration:read` unchanged.
- "Tambah Client" / "Ubah Client" dialog → existing `useForm*` hook → `integration-client.service.ts` → `POST /api/app/integration-clients`, `PUT /api/app/integration-clients/:code` with `requirePerm(system:integration:manage)`. Only the scope list grew by one label; the dialog code is unchanged.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- Idempotency: n/a. No new mutation; the client save keeps its existing flow. The new endpoint is called by a client backend, not by the web app.
- Race conditions: n/a. No new request from the browser.
- N+1: not found. The docs panel makes no API call; HTTP N+1 impossible.
- A01 Access control / API1 / API5 / API7: not found. Routes, guards, `<Can>`, and sidebar entries unchanged; the backend grants the scope only with `system:integration:manage`.
- A02 Misconfiguration / API8: not found. No new `VITE_*` value.
- A03 Supply chain: not found. No new package.
- A04 Cryptography: n/a. No token or secret handling changed.
- A05 Injection: not found. No `dangerouslySetInnerHTML`; the panel renders strings from the bundled OpenAPI file as React text.
- A06 Insecure design / API6: not found. The note sends readers to the README and the OpenAPI download; no write action in the browser.
- A07 Authentication / API2: not found. No change to `accessTokenAtom`, refresh, or guards.
- A08 Data integrity: not found. The parser validates the OpenAPI file with Zod and rejects a path without `get` or `post` (test).
- A09 Logging and alerting: not found. No `console.*` added.
- A10 Exceptional conditions: not found. A malformed OpenAPI file throws at parse time and fails the logic test before release.
- API3 Object properties: n/a. No response field shown beyond the documented contract.
- API4 Resource consumption: n/a. Static content.
- API9 Inventory: not found. The panel lists every path of the generated file, POST included.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: no screen, guard, or permission key changed.
- Tokens: no Web Storage, no server-side store write.
- Integrity: no authority field sent; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`, no user-built `href`.
