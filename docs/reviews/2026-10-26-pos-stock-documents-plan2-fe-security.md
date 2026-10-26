# Frontend security evidence — POS stock documents, plan 2 (feature/pos-stock-documents-plan2)

Skill: frontend-security-review
Scope: apps/web/src/features/integration-client (`integration-client.service.ts`, `integration-client.queries.ts`, `use.integration-client.ts`, `integration-client-form.schema.ts`, `components/integration-client-form-dialog.tsx`, `components/stock-outlet-picker.tsx`, `components/integration-client-detail.tsx`), apps/web/src/app/(application)/integration-client (routes unchanged); diff `79e860fe..0dab18e4`, tasks T11–T13 of `docs/plans/2026-10-26-pos-stock-documents-plan2.md`.
Findings: none.
Remediation: not needed.
Re-review: on commit `0dab18e4`, `bun run check:security` → `security-quality: PASS (116 changed files, 2 security scope(s))`.
Status: PASS

## Frontend Security Review — outlet picker and outlet chips of an integration client

Entry points reviewed: 4.
- "Tambah Client" / "Ubah Client" dialog → `useFormIntegrationClient` (`create`, `update`) → `service.create` / `service.update` → POST `/api/app/integration-clients`, PUT `/:code`, `requirePerm(system.integrationManage)`. The dialog opens only from buttons inside `<Can perm={PERMISSIONS.system.integrationManage}>` (`components/index.tsx:30`, `integration-client-detail.tsx:44`).
- Outlet picker → `useIntegrationStockLocationOptions` → `service.stockLocationOptions` → GET `/api/app/integration-clients/stock-location-options`, `requirePerm(system.integrationManage)`. The picker renders only inside that dialog, so a read-only user never sends the request.
- Detail page "Outlet stok" → `useIntegrationClient` → `service.detail` → GET `/:code`, `requirePerm(system.integrationRead)`; route `beforeLoad` `requirePermission(..., integrationRead)` (`$code.tsx:9`).
- Client list (`index.tsx:9`): unchanged.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- Idempotency: n/a for a key. The shared request schema has no `idempotency_key`; the PUT carries the full desired set, so a double submit saves the same set twice and the second save changes nothing. The backend serializes parallel saves of one client.
- Race conditions: not found. The backend locks decide (client row, outlet rows); the browser holds no authority state. A 409 or 404 keeps the dialog open and shows the API message under the field.
- N+1: not found. One debounced request (300 ms) per search text while the picker is open; `skipToken` when closed. Exact call lists in `integration-client.service.test.ts` and `use.integration-client.test.tsx`.
- A01 Access control / API1 / API5 / API7: not found. Write controls sit inside `<Can>` with `PERMISSIONS.system.integrationManage`; routes keep `requirePermission`; the backend keys match (`integration-client.route.ts`). No outbound URL.
- A02 Misconfiguration / API8: not found. No `VITE_*` or config change.
- A03 Supply chain: n/a. No package change; the picker uses existing `Popover`, `Command`, `Badge`, and `useDebounce`.
- A04 Cryptography: n/a. No token or key handling changed.
- A05 Injection: not found. No `dangerouslySetInnerHTML`, no HTML builder, no `href` from data. Outlet codes, names, and API messages render as React text.
- A06 Insecure design / API6: not found. The picker shows a taken outlet disabled as UX only; the backend answers 409.
- A07 Authentication / API2: n/a. No session, refresh, or redirect change.
- A08 Data integrity: not found. The request body holds slugs and scopes only. The converter sends `[]` when the stock write scope is not ticked, the same rule the backend enforces (422).
- A09 Logging and alerting: not found. No `console.*` added.
- A10 Exceptional conditions: not found. 409 `STOCK_LOCATION_ALREADY_ASSIGNED` and 404 map to the field; 400/422 details map through `handleApiFormError`; anything else shows `formErrorMessage` (dialog UI test).
- API3 Object properties: not found. Types come from `@erp/shared` (`ResponseIntegrationClientDetailDTO`, `ResponseIntegrationStockLocationOptionDTO`); no local mirror.
- API4 Resource consumption: not found. `take` 20 per search; the detail renders at most 500 chips, bounded by the contract.
- API9 Inventory: n/a. No new route or screen.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: no new screen; 2 changed components keep the `<Can>` layer; the route guards and the sidebar entry are unchanged; keys from `PERMISSIONS`.
- Tokens: no Web Storage, no cookie access, no server-side store write; all calls through `apiFetch` in the service.
- Integrity: no owner, actor, or status in the body; no personal data in URLs (the search text is an outlet code or name).
- Rendering: no `dangerouslySetInnerHTML`; no print builder; no redirect from user input.
- Dependencies: none added; `bun audit` not needed.

## Addendum — PR #171 review fixes (2026-10-26)

The outlet picker, chips, form schema, and dialog reset use outlet codes (`stock_outlet_codes`, keys by `code`). They send no other field. The outlet edit dialog shows the new 409 `OUTLET_CODE_LOCKED_BY_INTEGRATION` through its existing `errorAtom` toast (`outlet-form-dialog.tsx:94-100`). No new route, storage, or rendering path. Findings: none.
