# Frontend security evidence — DRP FG grouping, ERP integration client caller fixes

Skill: frontend-security-review
Scope: apps/web/src/features/integration-client (integration-client.labels.ts, integration-docs.content.ts), apps/web/src/test/integration-client (integration-client-form-dialog.test.tsx, integration-docs.panel.test.tsx, integration-docs.test.ts), apps/web/src/test/rbac/permission-scopes.test.ts
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base 56efb12d4 --head HEAD` (repo root, after the evidence commit): exit 0, `security-quality: PASS (33 changed files, 2 security scope(s))`. No code changed after the review, so nothing else needed a re-check.
Status: PASS

Diff reviewed: `56efb12d4..HEAD`, `apps/web` only, 6 files, 13 insertions and 8 deletions. Commits: `25a97cc85` (T4 caller fixes) and `eec7a353f` (integration docs caller fix).

## Frontend Security Review — new integration scope caller fixes

Entry points reviewed: 0 new screens, routes, forms, hooks, or services.

The change adds data and test lines only:

- `integration-client.labels.ts`: one static label for the scope `integration:forecast-group:read`. The existing integration client form renders it as a check box.
- `integration-docs.content.ts`: one static Indonesian text for `listForecastGroups`. The docs panel shows it next to the endpoint generated from `docs/integration/openapi.v1.json`.
- Four test files: expected lists and counts changed (6 scope check boxes, 7 DRP keys, one more endpoint).

No mutation, request body, or API call changed. The form already sent the chosen scopes; the backend validates them against the shared scope registry.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- Idempotency: n/a. No mutation or form submit changed, so no `idempotency_key` and no double-submit path is touched. The integration client form is unchanged apart from one more label.
- Race conditions: n/a. No server-state write or optimistic update changed.
- N+1: n/a. No `apiFetch` call, hook, or loop was added or changed (FD06, FQ07).
- A01 Access control / API1 / API5 / API7: not found. No route, guard, `<Can>`, or sidebar entry changed. The scope label does not grant anything: the backend scope registry and `requireScope` decide access. The new permission key `drp:fg-grouping:read` is only classified into the DRP scope group in a test; the backend `requirePerm` stays the boundary. No URL fetch.
- A02 Misconfiguration / API8: n/a. No env var, header, or config changed. No `VITE_*` value added.
- A03 Supply chain: n/a. No dependency changed, so `bun audit` was not needed.
- A04 Cryptography: n/a. No token, cookie, or secret code touched.
- A05 Injection: not found. The added strings are static literals rendered by React as text. No `dangerouslySetInnerHTML`, no print builder, no `href`, no `eval`.
- A06 Insecure design / API6: n/a. No new flow.
- A07 Authentication / API2: n/a. No session, refresh, or login code touched.
- A08 Data integrity: n/a. No write path.
- A09 Logging and alerting: n/a. No `console.*` added.
- A10 Exceptional conditions: n/a. No error handling changed.
- API3 Object properties: not found. No request body or response mapping changed. The docs panel lists field names and types from the generated OpenAPI file, which holds no issuance, percentage, or version field for the new endpoint (checked by the API `openapi.test.ts`).
- API4 Resource consumption: n/a. No query, page size, or polling changed.
- API9 Inventory: not found. The new endpoint now appears in the docs panel and the OpenAPI file, so the documented inventory matches the routes.
- API10 Third-party APIs: n/a. No third-party call.

### ✅ Checked, no issue
- Authorization: no screen changed; no raw permission string added in feature code (the key appears only in an expected list of a test).
- Tokens: no Web Storage, no server-side store write, no token in a URL.
- Integrity: no authority field in any request; no personal data in a URL.
- Rendering: no `dangerouslySetInnerHTML`; static text only.
- Env: no `VITE_*` change.
- Tests: the changed assertions match real behavior (they were green on the commits: `test:logic` 16 pass on `integration-docs.test.ts`, `test:ui` 6 pass on `integration-docs.panel.test.tsx`).
