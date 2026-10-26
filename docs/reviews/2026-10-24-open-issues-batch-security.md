# Security evidence — open issues batch (bugfix/open-issues-batch)

Skill: backend-security-review
Scope: apps/api (user service Role re-check; raw SQL timestamps in 18 files under src/lib and src/modules/application; convention rule R010), packages/shared (purchase, approval, and forecast decimal rules; FG adjust qty cap); diff dd016caa..HEAD, tasks T1–T7 of `docs/plans/2026-10-24-open-issues-batch.md`.
Findings: none. No high, medium, or low finding.
Remediation: not needed.
Re-review: on commit 123772c1 (later commits change docs and skill text only), run from the repo root.
- `bun run test` in `apps/api` → 3990 pass, 0 fail (run alone, no other runner on the test slot)
- `bun run --cwd packages/shared gate` → 909 pass
- `NODE_OPTIONS=--max-old-space-size=8192 bunx tsc --noEmit` in `apps/api` → exit 0
- `bun run check:conventions` in `apps/api` → 0 error (R010 included)
- `src/test/user` + `src/test/rbac` → 152 pass; the #133 race tests fail with the lock removed
- CODE review r1 (slice A REVISE, F1 rejected with evidence; slice B APPROVED) and r2 APPROVED: `docs/reviews/2026-10-24-open-issues-batch-code-branch-r{1-A,1-B,2}.md`
Status: PASS

## Security Review — open issues batch

Routes reviewed: 9 in `apps/api/src/modules/application/user/user.route.ts` (GET `/`, GET `/role-options`, GET `/:id`, POST `/`, PATCH `/:id/profile`, PATCH `/:id/role`, PATCH `/:id/status`, POST `/:id/reset-password`, DELETE `/:id/hard`). No route, permission key, or handler changed. The other 17 changed production files change only the SQL text of existing writes.

### 🔴 Must fix
None.

### 🟡 Should fix
None.

### Coverage (owasp.md)
- Idempotency: not found. No new stock, money, or document POST. The FG adjust schema keeps `idempotency_key`; only a `qty` maximum is added.
- Race conditions: not found. #133 closed: `changeStatus`, `resetPassword`, `hardDelete` take `RBAC_GRANT` (the lock of `changeRole` and `assignRole`) and re-read the Role in the transaction. Three held-lock race tests in `src/test/user/user.service.test.ts`; removing the lock makes all three fail (checked 2026-10-24).
- N+1: not found. The re-check adds one query per request, not per row. The SQL edits change only the timestamp expression.
- A01 Access control / API1 / API5 / API7: not found. Routes keep `requirePerm`; the fix closes a protected-account bypass (S14). No outbound URL.
- A02 Misconfiguration / API8: n/a. No config, CORS, header, or route-surface change.
- A03 Supply chain: n/a. No dependency change.
- A04 Cryptography: not found. `resetPassword` keeps argon2id hashing and token revocation (S25).
- A05 Injection: not found. The 73 edits replace `NOW()` with the constant text `NOW() AT TIME ZONE 'UTC'` inside existing tagged templates (D04); no interpolation added.
- A06 Insecure design / API6: not found. The Role check now holds under the RBAC lock order (D14).
- A07 Authentication / API2: n/a. No token or session code changed.
- A08 Data integrity: not found. Raw SQL timestamps are now UTC on any session zone (#147); R010 keeps them so. Decimal rules accept every valid value up to the cap and still reject an extra decimal (#144); the FG adjust `qty` gets the 1,000,000,000 cap of the other FG stock commands (S12).
- A09 Logging and alerting: n/a. No log or activity-log change.
- A10 Exceptional conditions: not found. New errors are `NotFoundError` and `ForbiddenError` (`AppError`); no Prisma text leaks.
- API3 Object properties: n/a. No response field change.
- API4 Resource consumption: not found. `RBAC_GRANT` is a global lock: user status, password, and delete calls now serialize with Role changes. They are rare admin actions, so the cost is accepted.
- API9 Inventory: n/a. No route added or removed.
- API10 Third-party APIs: n/a. No outbound call.

### ✅ Checked, no issue
- Authorization: 9 user routes unchanged, each with `requirePerm`; existing 401 and 403 route tests in `src/test/user/user.route.test.ts`.
- SQL: every edited statement stays a tagged template; no `$queryRawUnsafe`; the target columns are all `timestamp without time zone` (no `timestamptz` column in the application schema, checked on `flamboyan_test`).
- Fraud and integrity: no client-supplied price, status, or timestamp added (S10). The decimal change widens acceptance only for values that are valid by the column scale.

### Abuse-case walk
| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| PATCH `/user/:id/status` | ok, actor from token (S10) | ok, idempotent status write | ok, `requirePerm`; protected target 403 under lock (S14) | n/a, no owner scope | n/a | n/a | n/a |
| POST `/user/:id/reset-password` | ok | ok, same hash effect | ok, protected target 403 under lock (S14) | n/a | n/a | n/a | n/a |
| DELETE `/user/:id/hard` | ok | ok, second call 404 | ok, protected target 403 under lock (S14) | n/a | n/a | n/a | n/a |
| POST `/inventory/fg/stock/adjust` | ok, unchanged | ok, `idempotency_key` unchanged (S11) | ok, unchanged | n/a | ok, `qty` > 1,000,000,000 → 400 (S12) | n/a | n/a |
