# Frontend security evidence — stock module refactor, track fe (T32)

Skill: frontend-security-review (Standard gate, track `fe`, branch `bugfix/sop-gate-gaps-fe`)
Scope: apps/web (diff `8592d633d..HEAD`, T25–T31, plus T10 `170c7cab6`): `src/app/(application)` route files, `src/features`, `src/components/layout`, `src/lib`, query-key constants, the `@/` import sweep, and the frontend gate baselines.
Findings: 1 (SEC-FE-1, low): no test failed when a split route lost its `beforeLoad` (AB10, AC38 covered two routes only). Fixed in commit `938d94473`.
Remediation: SEC-FE-1 fixed: test `src/test/rbac/warehouse-stock-route-guard.test.ts` (`AB10: every warehouse stock route calls requirePermission in beforeLoad`, and the allowlist check).
Re-review: after the CODE review r1 fixes (HEAD `7bd0851eb`): the route guard test now reads the `beforeLoad` value with the AST (SEC-FE-1 stays fixed, `938d94473`, hardened in `9af9d3e43`); the route guard tests for issuance, unit, and outlet call `beforeLoad` with and without the key; the lenient search helper never throws for a URL value; no change to token, redirect, or request code. `test:logic` 612 files 6297 tests, `test:ui` 440 files 4991 tests, `check:conventions` 0 errors, apps/web typecheck 0 errors, `verify-greps --include-ui` no hit. The orchestrator runs `bun run check:security` in O7.
Status: PASS

## Frontend security review

Entry points reviewed: the warehouse item-stock routes (`warehouse/stock/fg`, `warehouse/stock/rm`, import, disposal, condition), the Warehouse object page with its tab, the transfer detail route, the app shell route, and the auth query-key edits.
No new service, endpoint, request body, or permission key was added in the range. The services only moved or changed path.

## Findings

### SEC-FE-1 (low): the route guard test covered two routes only (AB10, AC38)

AB10 wants a frontend test that fails when `beforeLoad` is missing on a protected route. Today only `unit-conversion-route.test.ts` and `issuance-routes.test.tsx` assert `beforeLoad` (`toBeTypeOf("function")`). The T27 route splits (warehouse transfer detail, warehouse detail, app shell, item-stock routes) have no such assertion.
Risk: a later split drops a guard. The page then shows to users without the key until the API answers 403. No data leak: the backend `requirePerm` stays the authority.
Proposed fix (done): add one logic test that imports each protected route under `src/app/(application)/warehouse/**` and asserts `Route.options.beforeLoad` is a function, or an arch test that reads the route files. Keep the public and S01-exception routes in an allowlist (`(application)/index.tsx`, `me/**`, `master/exchange-rate`, `purchase/tracking`).
Disposition: accepted and fixed in `938d94473`. The test reads every route file under `warehouse/stock/**` and fails when `beforeLoad` has no `requirePermission(`. The allowlist holds three redirect-only routes (`fg/reject/index.tsx`, `fg/reject/$slug.tsx`, `fg/outlet-return/new.tsx`) with a reason each; a missing file or a file that gained a guard fails as stale.

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Pass | Every route file under `warehouse/` has `beforeLoad`. The item-stock routes use `PERMISSIONS.warehouse.itemStockFg*` and `itemStockRm*`. The sidebar entries use `itemStockFgRead` and `itemStockRmRead`. `warehouse.stockRead` stays only in the Warehouse tab (`use.tab.ts`, `detail.tsx`), so the tab key does not open the item-stock screens (AB1, UI side). No `beforeLoad` line was removed without a re-add in the range. `master/exchange-rate`, `purchase/tracking`, `me/**`, and `(application)/index.tsx` have no guard; this is unchanged from `8592d633d` (global lookup read and self-service exceptions). Backend keys: verify after the `be` merge (AB1, AB2, AB5, AB7 are API-side). |
| 2 Tokens and session (FS02, FA07) | Pass | No added `localStorage`, `sessionStorage`, or `document.cookie` line in the range. The existing users are UI state only (`route.tsx` sidebar flag, view modes, column pinning). The auth edits only replace the literal keys `"me"`, `"me.address"`, `"auth.me"` with constants of the same values; the logout cache clear is unchanged. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | `apiFetch(Blob)` calls exist only in `*.service.ts` and `lib/api.ts` (FA02 baseline is empty and the check is green). The only other `fetch(` calls are `lib/api.ts` and `integration-docs.samples.ts` (a string sample, not a call). No change to `api.ts`, `query.ts`, or the refresh flow. |
| 4 Env and bundle (FS05) | Pass | No added `import.meta.env` line. The existing `VITE_*` values are public by design. The `?raw` import of `docs/integration/openapi.v1.json` is bundled text, not an env value. |
| 5 Rendering untrusted content (FS03) | Pass | No `dangerouslySetInnerHTML`, `eval`, or `new Function` in `src` (non-test). No added `target="_blank"`. |
| 6 Redirects (FS04) | Pass | No added `window.location`. New `navigate(...)` calls use typed routes with server slugs as params (`/warehouse/stock/fg/disposal/$slug`, `.../condition/$slug`), never a free user string. |
| 7 Errors (FS06) | Pass | No added `console.*` or `error.stack` line. |
| 8 Client trust and integrity (FF05, FS09–FS12) | Pass | No mutation or request body changed in the range. Item-stock write calls keep `throwOnUnknownOutcome: true` (service tests assert exact calls). Slugs and ids go through `encodeURIComponent` in the stock service paths. No personal data in URLs. |
| 9 Uploads and downloads | Pass | The condition attachment upload uses `formData` through the service; no browser file name is used as a path. |
| 10 Dependencies | Not affected | No `package.json` or lock change. |

## Abuse cases

| AB | FE result |
|---|---|
| AB1 | UI side Pass. API side: verify after the `be` merge (403 for `warehouse:stock:read` on `GET /warehouse/stock/fg`). |
| AB2, AB3, AB4, AB5, AB6, AB7, AB8, AB9, AB11 | API or worker side. No frontend code path in the range opens them. Verify in the `be` track and QA. |
| AB10 | Pass. Guards are intact and `warehouse-stock-route-guard.test.ts` fails when one is dropped (SEC-FE-1 fixed). |

## Open items for the orchestrator

1. Browser check on the track's own ports is not run in this launch. QA T37 runs the live check: open `/warehouse/stock/fg` as a user with `warehouse:stock:read` only and expect the guard redirect or the forbidden page, and open the Warehouse tab Stok.
2. The scan `bun run check:security` was not run here (O7).

## Checks run

- `bun run --cwd apps/web test:ui` — 439 files, 4979 tests passed (HEAD `66e4ea6b8`).
- `bun run --cwd apps/web test:logic` — 611 files, 6289 tests passed (run at T31).
- `bun run --cwd apps/web typecheck` — 0 errors in `apps/web`; the `../api` errors come from the `be` track.
