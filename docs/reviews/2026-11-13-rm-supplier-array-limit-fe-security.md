# Frontend security evidence — rm-supplier-array-limit

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/rm, apps/web/src/features/inventory/fg/builder (`git diff 4d2e6330..b7ed8d7b -- apps/web/src`)
Reviewer: claude:claude-fable-5-2 (the building session; the CODE review by another model family follows)
Findings: none
Remediation: not needed
Re-review: no fix. `bun run check:security` last line: `security-quality: PASS (34 changed files, 2 security scope(s))`
Status: PASS

## Frontend Security Review — RM supplier limit per request

Entry points reviewed: 2 (no new entry point; no route, hook, or service call added)

- RM form dialog (`rm-supplier-table.tsx`) → `useFormInventoryRM` → `rm.service.ts` `create` / `update` → `POST /api/app/inventory/rm`, `PUT /api/app/inventory/rm/:slug` (`inventory:rm:write`, `rm.route.ts`; both checked against the real routes of this branch).
- FG builder supplier section (`supplier-form-section.tsx`) → `useFormFGBuilder` → `builder.service.ts` → `POST /api/app/inventory/fg/builder` (`inventory:fg:write`, `fg/builder/builder.route.ts`).

Changed production lines: two helpers in `rm.schema.ts` (`supplierRowLimit`, `supplierLimitText`),
a `disabled` flag and one text line in each of the two components, and one comment in
`rm.service.ts`.

### 🔴 Must fix

None.

### 🟡 Should fix

None.

### Coverage (owasp.md)

- Idempotency: n/a: the three requests carry no `idempotency_key` in their shared schema (master data); no mutation hook changed. The disabled add-row button is UX only; the server limits are the guard (BR1–BR5).
- Race conditions: n/a in the browser: the row limit of the edit form comes from the links loaded at dialog open; a stale count gets 422 from the server (BR5), mapped to the `suppliers` field as other 422 details.
- N+1: not found: no API call added; no call per row.
- A01 Access control / API1 / API5 / API7: not found: no screen, route guard, `<Can>`, or sidebar entry changed; the `<Can>` wrappers of the two builder buttons stay; the backend keys are unchanged.
- A02 Misconfiguration / API8: n/a: no config or env change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a.
- A05 Injection: not found: the new text is a fixed string with a number, rendered as React text; no `dangerouslySetInnerHTML`, no `href` from user data.
- A06 Insecure design / API6: not found: the limit in the browser is not the authority; a client that bypasses the button gets 422 or 413 from the server (route tests AC1, AC2, AC4, AC5, AC10).
- A07 Authentication / API2: n/a: no token or session code changed.
- A08 Data integrity: not found: no request field added; the limit constant comes from `@erp/shared`, and no limit value is sent to the API.
- A09 Logging and alerting: n/a: no `console.*` added.
- A10 Exceptional conditions: not found: the existing `handleApiFormError` path shows the 422; a 413 goes to the existing error toast path.
- API3 Object properties: not found: no response field read or shown that was not shown before. The limit text of the edit form shows only the number of links the form loaded, which the actor already sees as rows.
- API4 Resource consumption: n/a in the browser.
- API9 Inventory: n/a: no route added.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue

- Authorization: no new screen; the two builder buttons keep `<Can anyOf={SUPPLIER_READ_KEYS}>` and `<Can perm={PERMISSIONS.supplier.create}>`.
- Tokens: no Web Storage, no store write.
- Transport: no new call; `rm.service.ts` changed one comment.
- Integrity: no authority field in a request; hidden or disabled controls are not relied on.
- Rendering: no HTML injection; no print builder changed.
- Redirects, env, uploads, dependencies: no change.
