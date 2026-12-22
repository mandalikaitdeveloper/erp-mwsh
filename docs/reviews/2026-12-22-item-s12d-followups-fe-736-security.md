# Frontend Security Review — Paged list take (plan b, tasks T10, T11, issue #736)

Scope: apps/web/src/features/outlet/view/view-state.ts, apps/web/src/features/outlet/view/components/index.tsx, apps/web/src/features/outlet/safety-stock/safety-stock-state.ts, apps/web/src/features/outlet/safety-stock/components/tables.tsx, apps/web/src/features/warehouse/stock/card/components/card-screen.tsx
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD
Status: PASS

## Frontend Security Review — Paged list take (Fast security check)

Entry points reviewed: 3
- Outlet view URL search (`normalizeViewSearch`) → `QueryOutletViewSchema` → `GET /outlet/view` (permission unchanged).
- Outlet safety stock URL search (`normalizeSafetyStockSearch`) → `QueryOutletSafetyStockSchema` → detail and summary endpoints (permission unchanged).
- Kartu Stok page-size select (`card-screen.tsx`) → `GET` Kartu Stok (take cap 100 unchanged; backend `requirePerm` unchanged).

No findings. The change drops an out-of-range URL `take` before the shared schema parse, so the schema default applies. It never widens a limit on the client: the API schemas (`zListTake`, 1–500) stay the authority and still answer 422 above 500. The page-size selects only offer values the API accepts.

### Coverage (owasp.md)
- Idempotency: n/a — no write path touched.
- Race conditions: n/a — no mutation or check-then-act added.
- N+1: not found — no query call added in a loop.
- A01 Access control / API1 / API5 / API7: not found — no route guard, `<Can>`, or sidebar perm changed (FS01).
- A02 Misconfiguration / API8: n/a — no config, header, CORS, or env change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: not found — no token, cookie, or Web Storage access added (FS02).
- A05 Injection: not found — `dropInvalidTake` only reads a number from the URL value and removes the key; no HTML sink, no `dangerouslySetInnerHTML`, no URL built from input (FS03).
- A06 Insecure design / API6: not found — the client check is UX only; the server still rejects `take` above 500 (AB1).
- A07 Authentication / API2: n/a — no auth flow touched.
- A08 Data integrity: not found — no payload shape changed (FS09).
- A09 Logging and alerting: not found — no `console.*` added (FS06).
- A10 Exceptional conditions: not found — an invalid `take` no longer throws in `validateSearch`; the screen loads with the default instead of the error screen.
- API3 Object properties: n/a — no DTO field changed.
- API4 Resource consumption: not found — the client cap equals the server cap `LIST_TAKE_MAX` (500), imported from `@erp/shared/lib/boundary`; Kartu Stok keeps 100.
- API9 Inventory: n/a — no endpoint added or removed.
- API10 Third-party APIs: n/a — none.

### ✅ Checked, no issue
- Authorization: unchanged (FS01).
- Tokens: zero Web Storage or cookie access (FS02).
- Rendering: zero `dangerouslySetInnerHTML`, no native control, no color class added (`verify-greps` 6a–6i: no hit).
