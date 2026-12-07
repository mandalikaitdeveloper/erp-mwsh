# Frontend security evidence — list search loading, staging-only item stock routes

Skill: frontend-security-review (Fast tier gate, track `fe`, PR #799 into `staging`)
Scope: apps/web/src/app/(application)/outlet/item-stock/ (2 route files), apps/web/src/app/(application)/warehouse/item-stock/fg/$itemId/kartu-stok.tsx, apps/web/src/app/(application)/warehouse/item-stock/rm/$itemId/kartu-stok.tsx, apps/web/src/test/warehouse/item-stock/ (diff `d5acc9e47..6c0ef61bb`)
Findings: none.
Remediation: none needed.
Re-review: not needed; no finding.
Status: PASS

## Frontend security review

Entry points reviewed: 4 (no new route, service, hook, mutation, or API call).

| Route | Query factory (unchanged) | Service call (unchanged) | Backend permission key |
|---|---|---|---|
| `outlet/item-stock/index.tsx` → `OutletStockScreen` | `outletItemStockQueries.list` | `outlet.service.list` | `outlet:item-stock:read` |
| `outlet/item-stock/$itemId.tsx` → `OutletCardScreen` | `outletItemStockQueries.card` | `outlet.service.card` | `outlet:item-stock:read` |
| `warehouse/item-stock/fg/$itemId/kartu-stok.tsx` → `KartuStokScreen` | `itemStockCardQueries.card` (fg) | `card.service.card` | `warehouse:item-stock:fg:read` |
| `warehouse/item-stock/rm/$itemId/kartu-stok.tsx` → `KartuStokScreen` | `itemStockCardQueries.card` (rm) | `card.service.card` | `warehouse:item-stock:rm:read` |

The diff changes how four loaders start their query: `startQuery` from `@/lib/loader-prefetch` instead of a returned
`query(...).catch(...)` promise. It removes the four `pendingComponent: TableSkeleton` lines that only covered the list
wait. Each loader passes the same factory call and input as before, so no new request, endpoint, or parameter reaches
the API. None of the four factories sets `staleTime`, so `revalidate` is not used.

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Pass | Every `beforeLoad` `requirePermission` guard stays as it is. The loader runs only after `beforeLoad` passes. No `<Can>`, sidebar `perm:`, or permission key change. The backend `requirePerm` stays the authority. |
| 2 Tokens and session (FS02, FA07) | Not affected | No token, cookie, Web Storage, or jotai store write. Loaders only read `currentUserAtom` for the user id of the query key, as before. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | `startQuery` swallows the rejection only after `queryClient.query` rejects, so `apiFetch` has already run its 401 refresh inside the query function. The failed query stays in the cache and the screen hook reads it. No new `fetch`. |
| 4 Env and bundle (FS05) | Not affected | No `VITE_*` or `import.meta.env` use. |
| 5 Rendering untrusted content (FS03) | Not affected | No component change. No `dangerouslySetInnerHTML`, `eval`, or `href` from user data. |
| 6 Redirects (FS04) | Not affected | No redirect or `navigate` change. |
| 7 Errors (FS06) | Pass | The screens keep their in-table error states with a retry (`outlet-daftar.tsx:95`, `card-screen.tsx:97`, `outlet-card-screen.tsx:134`). They do not render the caught error stack. |
| 8 Client trust and integrity (FF05, FS09 to FS12) | Not affected | Read paths only. No request body, no `idempotency_key`, no total or owner sent as authority. Search params hold filters, sort, and paging only (FS11). |
| 9 Uploads and downloads | Not affected | None. |
| 10 Dependencies | Not affected | No package added. |

Abuse cases:

- A user without the read key is stopped by `beforeLoad` before any loader runs. The diff does not touch the guards.
- A forged URL search reaches only the validated search and the same query factory as before. `validateSearch` is unchanged.
- Each loader keeps its early returns: no user, a bad item id (`isItemStockCardItemId`), and, for the outlet card, a URL
  without an outlet. The tests "starts no query ..." prove that no request starts in these cases (BR4).

## Track checks (run before this file)

| Command | Exit |
|---|---|
| `bun run --cwd apps/web test:logic src/test/warehouse/item-stock` RED before the route change (8 of 16 new tests failed: 4 loaders "blocked", 4 `pendingComponent` present) | 1 |
| `bun run --cwd apps/web test:logic src/test/warehouse/item-stock` GREEN (69 files, 809 tests) | 0 |
| `bun run --cwd apps/web test:ui src/test/warehouse/item-stock` (49 files, 530 tests) | 0 |
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` (618 files, 6150 tests) | 0 |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` (no hit, 2812 added lines) | 0 |

### Coverage (owasp.md)

- Idempotency: n/a — no write.
- Race conditions: n/a — no write. A repeated loader call for the same key shares one in-flight query in TanStack Query.
- N+1: n/a — one request per loader call; no loop (FD06).
- A01 Access control / API1 / API5 / API7: not found — no guard change; backend `requirePerm` unchanged; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: n/a — no rendering or print change.
- A06 Insecure design / API6: not found — no authority field sent; display and prefetch only.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation.
- A09 Logging and alerting: n/a — no logging change; no `console.*` added.
- A10 Exceptional conditions: not found — a rejection is swallowed on purpose and stays in the query cache for the screen (BR3).
