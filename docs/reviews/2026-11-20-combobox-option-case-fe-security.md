# Frontend security evidence — combobox-option-case

Skill: frontend-security-review
Scope: apps/web/src/components/ui/form (createable.combobox.tsx), apps/web/src/test/components/form
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base e5ddfc277 --head HEAD` → `security-quality: PASS (4 changed files, 1 security scope(s))`; final after the main merge (b6bec29ce, branch-finish): `security-quality: PASS (5 changed files, 1 security scope(s))`; final (r2 review and verify records): `security-quality: PASS (6 changed files, 1 security scope(s))`
Status: PASS

## Frontend Security Review — combobox option case (issue #363)

Entry points reviewed: 1

- `EnhancedCreatableCombobox` (`apps/web/src/components/ui/form/createable.combobox.tsx`). The
  change removes the `capitalize` class from the option `CommandItem` (commit a82708845). The
  component makes no API call; its callers pass `options` and handle search and submit.

The diff changes one CSS class and adds one UI test. It changes no request, permission, token,
storage, redirect, or rendering path. Option labels stay React text nodes.

### Coverage (owasp.md)
- Idempotency: n/a: no mutation added or changed; the component sends no request.
- Race conditions: n/a: no write.
- N+1: n/a: no HTTP call in the component (FD06).
- A01 Access control / API1 / API5 / API7: n/a: no route, guard, `<Can>`, or sidebar change.
- A02 Misconfiguration / API8: n/a: no config, env, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token or crypto code touched.
- A05 Injection: not found: no `dangerouslySetInnerHTML`, `href`, or `src`; labels render as React text.
- A06 Insecure design / API6: n/a: no business flow change.
- A07 Authentication / API2: n/a: no session or token code touched.
- A08 Data integrity: not found: the selected `value` sent to the form is unchanged; only display case changes.
- A09 Logging and alerting: n/a: no logging added.
- A10 Exceptional conditions: n/a: loading, error, and empty states unchanged.
- API3 Object properties: n/a: no DTO change.
- API4 Resource consumption: n/a: no request added.
- API9 Inventory: n/a: no new endpoint.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: no screen, guard, `<Can>`, or permission key changed.
- Tokens: no Web Storage use, no server-side store writes (grep on the changed file: no match).
- Integrity: no authority fields in requests; no idempotency_key in scope; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`; no print builder touched.
