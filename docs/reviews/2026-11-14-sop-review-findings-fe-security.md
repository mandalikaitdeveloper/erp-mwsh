# Frontend security evidence — sop-review-findings

Branch: `bugfix/sop-review-findings` · Plan: `docs/plans/2026-11-14-sop-review-findings.md` · Tasks: T7, T8
Reviewed commit: `31daeb411` · Reviewer: Claude Code (`claude-opus-5-5`), building session

Skill: frontend-security-review
Scope: apps/web/src/features/master/exchange-rate, apps/web/src/app/(application)/master/exchange-rate, apps/web/src/features/user, apps/web/src/features/rbac/rbac-keys.ts, apps/web/src/features/inventory/rm (two deleted files)

## Entry points reviewed: 3

1. `/master/exchange-rate` route loader → `exchangeRateQueries.rates()` → `exchangeRateService.getRates` → `GET /api/app/master/exchange-rates` (S01 global lookup read, no key; owner decision 2026-11-14). The loader no longer calls `POST /refresh`; a 503 resolves to `null` and any other error reaches the error component.
2. `ExchangeRateUnavailable` → `useActionRefreshExchangeRates` → `exchangeRateService.refreshRates` → `POST /api/app/master/exchange-rates/refresh` (`requirePerm("master:exchange_rate:refresh")`, 5 per 60 s per account). The button sits inside `<Can perm={PERMISSIONS.master.exchangeRateRefresh}>`; the key matches the backend route.
3. User screens (`components/index.tsx`, `dialogs/create.tsx`, `dialogs/change-role.tsx`) → `useRoleOptions` (`use.user.ts`) → `roleOptionQueries.options()` (`user.queries.ts`) → `userService.listRoleOptions` → `GET /api/app/users/role-options`. Behavior unchanged; only the files moved by layer.

## 🔴 Must fix

None.

## 🟡 Should fix

None.

## Coverage (owasp.md)

- Idempotency: n/a — no stock, money, or document mutation changed. The refresh POST has no body and no `idempotency_key` in its shared schema; the backend rate limit and the disabled button while pending bound repeats.
- Race conditions: not found — refresh writes the response into the rates query with `setQueryData`; no client-side check-then-act.
- N+1: not found — one query per screen; no API call per row or in a loop (FD06). Hook test asserts one refresh call per click.
- A01 Access control / API1 / API5 / API7: not found — the only write control is gated by `<Can>` with the backend key; the read is the planned S01 exception; no URL from user data.
- A02 Misconfiguration / API8: n/a — no env, proxy, or header change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no token or credential handling changed.
- A05 Injection: not found — no `dangerouslySetInnerHTML`, no HTML builder, no `eval`.
- A06 Insecure design / API6: not found — navigation and hover preload no longer trigger a write (finding 1 of the repo review).
- A07 Authentication / API2: not found — token storage and the refresh flow are untouched.
- A08 Data integrity: not found — no authority field is sent; the refresh response is the saved value.
- A09 Logging and alerting: n/a — no client logging added.
- A10 Exceptional conditions: not found — 503 shows the empty state; other errors keep the route error component; the rates query keeps the app's no-retry statuses (401, 403, 429) and adds 503.
- API3 Object properties: n/a — no contract change.
- API4 Resource consumption: not found — the 503 is no longer retried twice; no refetch loop.
- API9 Inventory: n/a — no new endpoint use.
- API10 Third-party APIs: n/a — the browser does not call Bank Indonesia.

## ✅ Checked, no issue

- Authorization: the refresh control is inside `<Can>` with `PERMISSIONS.master.exchangeRateRefresh` (no raw string). The exchange rate screen has no route guard or sidebar `perm:`: the backend list has no permission key (S01 global lookup read), so a guard would have no key to check. User screens keep their existing guards.
- Tokens: no Web Storage, URL, or log use; no server-side store write.
- Transport: `apiFetch` is imported only by `*.service.ts` files in `apps/web/src/features` (import grep); `user.role.ts`, which called it outside a service, is deleted.
- Integrity: no owner, status, or total in a request; no personal data in URLs or query keys.
- Rendering: no `dangerouslySetInnerHTML`; UI text is static Indonesian.

Findings: none (CODE review fe r1 F1 — a failed refresh showed no message — is an error-handling gap, not a security finding; fixed)
Remediation: not needed for security; the refresh hook now shows the backend error through `errorAtom`
Re-review: `bun run check:security -- --base 7e7720745 --head HEAD` → `security-quality: PASS (57 changed files, 2 security scope(s))` (after the CODE review fe r1 fix)
Status: PASS
