# CODE review r1 slice B — auth-credential-hardening (be track)

- Reviewer: Codex CLI 0.172.0, `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Reviewed commit: 591e4e4aa (diff 5b3c2fa54..591e4e4aa, slice B)
- Verdict: APPROVED

## Reviewer reply

```text
Verdict: APPROVED  
Summary: [Certain] No high or medium findings remain in slice B. The exchange rechecks app access under the account lock and shared `RBAC_GRANT` lock; the covered tests exercise refusal, system access, both lock orders, and role revocation stamping.

Findings:
- None.

Coverage:
- Files checked: `apps/api/src/lib/rbac/locks.ts`, `apps/api/src/lib/sso-access.ts`, `apps/api/src/modules/application/me/sso/sso.service.ts`, `apps/api/src/modules/application/rbac/role/role.service.ts`, `apps/api/src/modules/oidc/token/token.service.ts`, `apps/api/src/modules/oidc/token/token.controller.ts`, `apps/api/src/test/oidc/token.test.ts`, `apps/api/src/test/oidc/role-edit-exchange.race.test.ts`, and `apps/api/src/test/rbac/role.service.test.ts`.
- Requirements checked: BR6a, BR7, BR8; AC14–AC16; plan Tasks T10–T11 and Notes N2; SSO access and revocation sections; ADR 0010 decision 4; backend rules and auth/security review checklists.
- Idempotency: not found — code consumption remains atomic and one-time; role edits with no changed SSO key do not stamp or enqueue.
- Race conditions: not found — exchange locks account then shared `RBAC_GRANT`; role save takes exclusive `RBAC_GRANT`; tests cover both lock orders.
- N+1: not found — role access keys are read once; role accounts are read once and enqueued in bounded chunks.
- A01 Access control / API1 / API5 / API7: not found — exchange uses authenticated client data and current database role access; no route authorization or user-supplied URL changed. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found — no route, body limit, CORS, or security header changes.
- A03 Supply chain: not found — no dependency changes.
- A04 Cryptography: not found — no credential storage or token format changes.
- A05 Injection: not found — added SQL uses tagged templates; audit text uses client code and connection IP.
- A06 Insecure design / API6: not found — exchange refusal returns `invalid_grant` and logs `no_access`; token endpoint rate limiting remains in place.
- A07 Authentication / API2: not found — client authentication remains required before code consumption.
- A08 Data integrity: not found — role timestamp and permission update share a transaction; the timestamp uses Postgres time and remains monotonic.
- A09 Logging and alerting: not found — refusal activity logging contains no code or secret; alerting is outside this slice.
- A10 Exceptional conditions: not found — access refusal has a typed OAuth error path; other inactive-session refusals remain silent as specified.
- API3 Object properties: not found — no response schema or DTO changes.
- API4 Resource consumption: not found — no new request query, body, or unbounded per-row query.
- API9 Inventory: not found — no routes added.
- API10 Third-party APIs: n/a — no third-party response handling changed.

Limitations: I did not run tests or gates, as requested. I did not run Git commands; review used the supplied diff and worktree files. Author-side verification evidence reports 1,069 affected-suite passes, typecheck success, conventions success, and security scan PASS.```
