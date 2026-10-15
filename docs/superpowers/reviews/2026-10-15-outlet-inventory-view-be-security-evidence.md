# Outlet inventory view — backend security evidence

Scope: apps/api — `src/modules/application/outlet/stock/**` (`stock.schema.ts`, `stock.utils.ts`, `stock.service.ts`, `stock.controller.ts`, `stock.route.ts`), the `/stock` mount in `src/modules/application/outlet/outlet.route.ts`, and `src/test/outlet/stock/**`.

Skill: backend-security-review (checklist §1–§6) with rbac-permissions (Checklist B and C). Branch `feature/outlet-inventory-view`. Diff: `git diff 978c6b38..HEAD -- apps/api` at HEAD `2a4e636b`. Contract commit `978c6b38d351405511269491997be5ac132f5972`.

Reviewer: BE executor (claude-opus-5-5), task `task_3a8ac8223c65`. This is a self-review by the implementer. The cross-agent code review is a separate stage.

## Review

| Area | Check | Evidence | Result |
|---|---|---|---|
| §1 Authorization | Each route has an inline `requirePerm` | `stock.route.ts:11` and `stock.route.ts:16`: `requirePerm("outlet:stock:read")` on `GET /` and `GET /:slug`. No route inherits the key from a parent router. | Pass |
| §1 Authentication | The mount is under `authenticate` and `requireActive` | `app.routes.ts:17` applies both to `/api/app/*`. `outlet.route.ts:35` mounts `/stock` inside `outletRoute`. | Pass |
| §1 Mount order | `/stock` comes before `/:slug` | `outlet.route.ts:35` is before the `/:slug` routes. Test `GET /outlet/:slug still resolves after the /stock mount` passes. | Pass |
| §1 Tests (Checklist C) | 401 without token; 403 with `is_system: false` | `stock.routes.test.ts`: both endpoints return 401 anonymous and 403 for a staff token with `outlet:read` only (`is_system: false`). | Pass |
| §2 Raw SQL | Tagged templates only; no `$queryRawUnsafe` | `stock.service.ts:55`, `:81`, `:132`, `:139`, `:153` use `prisma.$queryRaw` tagged templates. All values go in as `${}` parameters or as composed `Prisma.sql` fragments. `grep queryRawUnsafe` returns nothing. | Pass |
| §2 Dynamic ORDER BY | Identifiers from constants only | `SUMMARY_SORT` and `DETAIL_SORT` map the `z.enum` `sortBy` value to constant `Prisma.sql` fragments (`stock.service.ts:78`, `:150`). `direction()` returns constant `ASC`/`DESC`. | Pass |
| §2 Enum cast | `type` filter | `stock.service.ts:42`: `${query.type}::"OutletType"` is a bound parameter. `z.enum(OUTLET_TYPE)` validates it first. | Pass |
| §2 LIKE | Wildcards are literal | `likePattern` (`stock.utils.ts:16`) escapes `\`, `%`, `_`. PostgreSQL uses `\` as the default LIKE escape. Unit test and the service test `literal wildcard search` (`OSTK%` → 0 rows) pass. | Pass |
| §3 Input validation | `validate()` on every route; no raw `c.req` reads | `stock.route.ts:12`, `:17`, `:18`. The controller reads only `getValidated`. Invalid `period_month`, `take=101`, and `include_zero=yes` return 422 (route test). | Pass |
| §3 Bounds | `take` ≤ 100, `search` ≤ 100 characters | Shared schema (`978c6b38`). | Pass |
| §4 Exposure | No internal IDs or audit fields | Responses contain slug, code, name, type, counts, and FG display fields only. `Outlet.id` is selected (`stock.service.ts:109`) for the SQL filter, but it is not returned. No `deleted_at`, `updated_by`, or `location_id`. | Pass |
| §4 Trash | 404 does not leak trashed outlet data | `findFirst({ where: { slug, deleted_at: null } })`. A trashed or unknown slug returns the same `NotFoundError("Outlet tidak ditemukan")` (`stock.service.ts:111`). The summary filters `o.deleted_at IS NULL`. | Pass |
| §4 Errors | No stack or DB message to the client | The overflow guard (`stock.service.ts:21`) throws a plain `Error`. `error.handler.ts` returns the generic 500 body. The stack goes to the server log only outside production. | Pass |
| §4 PII | No personal data | The routes read stock and master data only. There are no user, phone, or address fields. | Pass |
| §4 Data scope | All-outlet visibility | A user with `outlet:stock:read` sees every outlet. This is the approved user decision (spec §1, §8). | Pass (accepted by design) |
| §5 File upload | — | No upload or import. | N/A |
| §6 Queue / worker | — | No queue, no worker, no Redis key. | N/A |
| Automated scan | `bun run check:security -- --base 978c6b38 --head HEAD` before this file | 0 code findings. The only error was the missing evidence file. | Pass |

Findings:

1. **Low — no route rate limit on a heavy aggregate read.** `stock.route.ts:10-21`. The summary CTE reads every `fg_stocks` row with `period_month <= P` for all outlets. A user with the key can send many requests; only the global limiter (100 requests per 15 s per account in production, or per IP without a valid token, `app.ts:80`) applies. The neighbor heavy reads `view.route.ts:13` and `safety-stock.route.ts:12` add a 30/minute limiter.
   Proposed fix: add `rateLimiter({ namespace: "outlet-stock", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false })` after `requirePerm` on both routes. Add a route test for 429 that follows `safety-stock.routes.test.ts`.
2. **Low — no `Cache-Control: no-store` on business data.** `stock.controller.ts:7-16`. The neighbors `view.controller.ts:11` and `safety-stock.controller.ts:10` set it. A shared proxy or the browser can keep stock data after a permission change.
   Proposed fix: call `c.header("Cache-Control", "no-store")` in both handlers. Assert the header in `stock.routes.test.ts`.
3. **Low (correctness, not exploitable) — years 0000–0099 map to 1900–1999.** `stock.utils.ts:5`. The shared regex accepts `\d{4}`, and `Date.UTC` treats years 0–99 as 1900–1999. Example: `period_month=0050-03` reads P = 1950-03 and returns `period_month: "1950-03"`. Probe output: `0050-03 → 1950-03-01T00:00:00.000Z`.
   Proposed fix: in `resolvePeriodMonth`, build the date with `const d = new Date(0); d.setUTCFullYear(year, month - 1, 1);`. Add a `stock.utils.test.ts` case for `"0050-03"`. `@erp/shared` is locked, so do not change the regex in this track.
4. **Informational — slug param has no maximum length.** `ParamOutletStockSchema` (shared, `978c6b38`) has `min(1)` only. A 5000-character slug passes and goes to `findFirst` as a bound parameter, then returns 404. There is no injection and no data exposure. `Outlet.slug` is `VarChar(255)`.
   Proposed fix: none in this track (shared contract is locked). If the contract opens again, add `.max(255)`.

## Disposition

The coordinator decided each finding with receiving-code-review and verified it against the code (Task 8 dispatch `task_ded5cd495888`).

| Finding | Decision | Fix |
|---|---|---|
| 1 Low — no route rate limit | Accepted | `stock.route.ts`: one `rateLimiter({ namespace: "outlet-stock", maxRequests: 30, interval: 60, temporaryBlockDuration: 0, enableBlocking: false })` after `requirePerm` on both routes. Summary and detail share the budget per account (`account:<token sub>`, `rate.limit.ts:63-69`). The limiter falls back to the connection IP only without a valid token; on these routes `authenticate` returns 401 first. |
| 2 Low — no `Cache-Control` | Accepted | `stock.controller.ts`: `c.header("Cache-Control", "no-store")` in `listHandler` and `detailHandler`. |
| 3 Low — years 0000–0099 | Accepted, with an extension | `stock.utils.ts`: `resolvePeriodMonth` uses `setUTCFullYear(year, month - 1, 1)` on a `Date(0)` base. `formatPeriodMonth` pads the year to 4 digits, so `0050-03` does not format as `50-03`. |
| 4 Info — slug has no maximum length | Accepted risk, no code change | The slug is a bound parameter and gives 404 only, with no data exposure. `@erp/shared` is locked after the contract commit. |

Fix commit: `72507578` (`fix(api): rate limit outlet stock reads, no-store, literal low years`). The docs `apps/api/docs/application/outlet/stock/{README.md,frontend-integration.md}` record the 429 and `no-store` behavior.

Tests (RED before each fix, then GREEN):

- `stock.utils.test.ts`: `resolvePeriodMonth("0050-03")` is `0050-03-01T00:00:00.000Z`, and `formatPeriodMonth` of that date is `"0050-03"`. RED received `1950-03-01T00:00:00.000Z`.
- `stock.routes.test.ts`: summary and detail send `Cache-Control: no-store`. RED received `null`.
- `stock.routes.test.ts`: with `env.NODE_ENV = "production"`, 30 permitted requests across summary and detail return 200, 30 requests with `outlet:read` only return 403 and do not use the budget, then both routes return 429 `RATE_LIMIT_EXCEEDED`. The test deletes `rateLimitRequestKey("outlet-stock", `account:${TEST_STAFF_ID}`)` before and after, and asserts that this account key exists after the 429. RED received 200. Correction after cross-agent review round 1: the first version deleted the `127.0.0.1` key, which the limiter does not use for a valid Bearer token; the key-exists assertion failed with that key (received 0) and passes with the account key.
- `stock.routes.test.ts` (added after the fix as an end-to-end check): `GET /stock/ostkr-a?period_month=0050-03` returns 200 with `period_month: "0050-03"` and passes `ResponseOutletStockDetailSchema`.

Remediation: findings 1–3 fixed in `72507578`. Finding 4 accepted as risk.

Re-review: backend-security-review §1–§4 repeated on `git diff 978c6b38..HEAD -- apps/api` at `72507578`. The limiter runs after `requirePerm` and before `validate`, so a request without the key cannot use the budget of a permitted user. The limiter key is `ratelimit:req:outlet-stock:account:<token sub>` for a valid Bearer token and `ratelimit:req:outlet-stock:<connection IP>` without one. The `sub` comes from a decrypted PASETO token, so the caller cannot choose another account's key. `Cache-Control: no-store` is on both 200 responses. No new raw SQL, no new response field. `NODE_ENV=test bun test --serial src/test/outlet`: 138 pass, 0 fail. `bun run gate`: exit 0. `bun run check:security -- --base 978c6b38 --head HEAD`: see the result below.

Resolution: CLOSED — findings 1–3 fixed in 72507578, finding 4 accepted risk (bound parameter, 404 only; @erp/shared locked).

Status: PASS
