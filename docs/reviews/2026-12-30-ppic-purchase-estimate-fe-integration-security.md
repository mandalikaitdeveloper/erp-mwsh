# Frontend security review of the purchase estimate wiring (track fe-integration)

Scope: apps/web/src/app/(application)/forecast/purchase-estimate.tsx, apps/web/src/routeTree.gen.ts, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/test/forecast/recommendation/purchase-estimate/purchase-estimate-route.test.tsx, apps/web/src/test/layout/sidebar.permissions.test.ts
Skill: frontend-security-review
Findings: No open findings.
Remediation: None required.
Re-review: Reviewed commit ca0a1dd747 (T42) on top of the fe-estimate and fe-legacy diffs, head 58fae93279. Scan output (base abb5cda1d3e53802d231328f44b5be4cc158f19a): `security-quality: PASS (324 changed files, 2 security scope(s))`.
Status: PASS

## Entry points reviewed

1. Route `/forecast/purchase-estimate` → `PurchaseEstimatePage` → `usePurchaseEstimate` → `purchase-estimate.service.ts` → `GET /api/app/forecast/recommendation/unit/purchase-estimate`.
   Key: `forecast:rm:purchase-estimate:read`.
   The backend route (`recommendation.route.ts:56-62`) calls `requirePerm(PERMISSIONS.forecastRm.purchaseEstimateRead)` first. Then it calls `requireReleased` and `validate("query", ...)`.
   The key matches the route guard and the sidebar key. The "verify after merge" items of the fe-estimate record are now closed.
2. Sidebar item "Estimasi Pembelian" → `/forecast/purchase-estimate`.

## Checks

- FS01, three layers. The route has `beforeLoad` with `requirePermission(context.store, PERMISSIONS.forecastRm.purchaseEstimateRead)`.
  The sidebar entry has `perm: PERMISSIONS.forecastRm.purchaseEstimateRead`. Both keys come from `PERMISSIONS`; no raw string.
  The page has no write control, so it needs no `<Can>`.
  The read returns a price, so the key stays separate from `forecast:rm:read`.
  Tests: `purchase-estimate-route.test.tsx` (AC1 pass, AC2 redirect for `forecast:rm:read` only) and `sidebar.permissions.test.ts` (AC1 item order, AC2 hidden).
  The backend remains the authority.
- No new super-admin logic. The route and the sidebar use the shared guard and filter.
- FS04, redirects. The route has no `next` value, `window.location` call or user-built `navigate` target.
  `navigate({ search })` receives a value that `parsePurchaseEstimateSearch` produced. `validateSearch` falls back to defaults for a bad value.
- FS11, URL content. The search holds the unit kind, the unit key, the month and the year only. It holds no name, phone, email or address.
- FD05, loader. The loader calls `startQuery` and never waits. It shares the query key of the page hook, with no second request.
- Tokens and storage. The new files hold no `localStorage`, `sessionStorage`, `import.meta.env`, `console.*`, `dangerouslySetInnerHTML`, `eval` or own `fetch`.
  The route reads the store only inside `beforeLoad`, through `requirePermission`. It writes nothing to the server store.
- FS09 and FS10. The route sends no authority field. It has no mutation, so `idempotency_key` does not apply.
- `routeTree.gen.ts` is a generated file. The diff adds the one route entry and nothing else.
- Dependencies. The change adds no package. `check:audit` is not required.

## Coverage (owasp.md)

- Broken access control: three UI layers plus the backend `requirePerm`; the key is separate from the forecast read.
- Injection and XSS: no HTML rendering in the new files.
- Idempotency and race conditions: no mutation; no double-submit surface.
- HTTP N+1: one read per page and month; no call in a loop.
- Sensitive data: the URL holds filters only. Prices come from the server read and stay behind the key.

## Commands run

- `bun run --cwd apps/web test:logic`: 653 files, 8256 tests passed, 6 skipped, exit 0.
- `bun run --cwd apps/web test:ui`: 528 files, 7939 tests passed, exit 0.
- `bun run --cwd apps/web typecheck:heap`: no error, exit 0.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts`: no hit (2401 added lines), exit 0.
