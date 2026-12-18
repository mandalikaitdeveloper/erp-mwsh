# Ticketing sign-in branding

Scope: apps/web/src/features/auth/components/login-page.tsx, apps/web/src/types/env.d.ts, apps/web/.env.example
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: All 13 login component tests passed. `security-quality: PASS (6 changed files, 1 security scope(s))`
Status: PASS

The public login route passes the original destination to LoginForm. The display choice grants no access.
The login form still calls useFormAuth, the auth service, and POST /api/auth/login.

### Coverage (owasp.md)

- Idempotency: The change adds no submit action or retry.
- Race conditions: Rendering reads the current search parameters without changing session state.
- N+1: Rendering adds no requests.
- A01 Access control / API1 / API5 / API7: ERP still validates the client, callback, session, and permissions.
- A02 Misconfiguration / API8: A missing or mismatched public callback preserves the deployment branding.
- A03 Supply chain: Dependencies remain unchanged.
- A04 Cryptography: No key material enters the frontend.
- A05 Injection: React renders fixed copy. The page never displays the supplied client ID or callback.
- A06 Insecure design / API6: The label identifies the requested application. It cannot establish trust in the request.
- A07 Authentication / API2: The login form retains its existing destination checks and token handling.
- A08 Data integrity: The component forwards the unmodified destination. It changes no request payload.
- A09 Logging and alerting: The change logs no SSO parameters or credentials.
- A10 Exceptional conditions: The shared parser rejects malformed or repeated parameters.
- API3 Object properties: No new fields cross the API boundary.
- API4 Resource consumption: One local parse for the internal authorization path. No additional network calls.
- API9 Inventory: No new routes or services.
- API10 Third-party APIs: No new integration.
