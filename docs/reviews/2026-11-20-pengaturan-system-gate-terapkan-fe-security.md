# Frontend security evidence — pengaturan-system-gate-terapkan

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po/settings
Findings: none
Remediation: not needed
Re-review: `bun run check:security -- --base e5ddfc277575fc78c5fe4ef2c95523ae7006fd65 --head HEAD` → `security-quality: PASS (4 changed files, 1 security scope(s))`; final (branch-finish, head ee79b6e8a): `security-quality: PASS (5 changed files, 1 security scope(s))`
Status: PASS

## Frontend Security Review — Pengaturan System `<Can>` gate (S06-F1, issue #362)

Entry points reviewed: 1

- `/system-settings` route → `requirePermission(... PERMISSIONS.system.settingsManage)` (`app/(application)/system-settings.tsx:7`, unchanged) → `ApprovalPolicyPage` → `<Can perm={PERMISSIONS.system.settingsManage}>` around `ApprovalPolicyForm` → `useFormPurchaseApprovalPolicy` → `PUT /purchase/po/settings/approval-policy` with `requirePerm(PERMISSIONS.system.settingsManage)` (`settings.route.ts:19`). The keys match.
- The read-only fallback shows the saved mode and one line of text. It sends no request.

### Coverage (owasp.md)
- Idempotency: n/a: this endpoint takes no `idempotency_key`, and the change adds no mutation; the form code is unchanged.
- Race conditions: not found: the change does not touch the mutation; the server revision check and its 409 answer stay in force.
- N+1: not found: no new API call.
- A01 Access control / API1 / API5 / API7: not found: this change adds the missing `<Can>` layer. The backend `requirePerm` stays the boundary.
- A02 Misconfiguration / API8: n/a: no config, env, or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no token or crypto code touched.
- A05 Injection: not found: no `dangerouslySetInnerHTML`; the fallback renders React text.
- A06 Insecure design / API6: n/a: no business rule change.
- A07 Authentication / API2: n/a: no session or token code touched.
- A08 Data integrity: not found: the client sends nothing new.
- A09 Logging and alerting: n/a: no logging added.
- A10 Exceptional conditions: not found: loading and error states are unchanged.
- API3 Object properties: n/a: no DTO change.
- API4 Resource consumption: n/a: no new request.
- API9 Inventory: n/a: no new endpoint.
- API10 Third-party APIs: n/a.

### ✅ Checked, no issue
- Authorization: route guard, `<Can>`, and backend `requirePerm` use the same key. The sidebar entry is unchanged.
- Tokens: no Web Storage, no server-side store writes.
- Integrity: no authority fields in requests; no personal data in URLs.
- Rendering: no `dangerouslySetInnerHTML`.
