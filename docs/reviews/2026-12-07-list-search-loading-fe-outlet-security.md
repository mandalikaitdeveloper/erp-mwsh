# Frontend security evidence — list search loading, track fe-outlet

Skill: frontend-security-review (Standard tier gate, track `fe-outlet`, tasks T12 and T13)
Scope: apps/web/src/app/(application)/outlet/ (5 route files), apps/web/src/app/(application)/prodev/index.tsx, apps/web/src/features/outlet/components/index.tsx, apps/web/src/test/outlet/, apps/web/src/test/prodev/logic/ (diff `d48ffe3ba..HEAD`)
Findings: none. Two remarks for QA are listed under "Remarks"; neither is a defect of this diff.
Remediation: none needed.
Re-review: not needed; no finding.
Status: PASS

## Frontend security review

Entry points reviewed: 7 (no new route, service, hook, mutation, or API call).

| Route or component | Query factory (unchanged) | Service call (unchanged) | Backend permission key |
|---|---|---|---|
| `outlet/index.tsx` → `OutletList` | `outletQueries.list` | `outlet.service.list` | `outlet:read` |
| `outlet/stock/index.tsx` → `OutletStockSummary` | `outletStockQueries.list` | `stock.service.list` | `outlet:stock:read` |
| `outlet/bardat/index.tsx` → `OutletDataView` | `viewQueries.grid` (BARDAT) | `view.service.grid` | `outlet:bardat:read` |
| `outlet/sales/index.tsx` → `OutletDataView` | `viewQueries.grid` (SALES) | `view.service.grid` | `outlet:sales:read` |
| `outlet/$slug/index.tsx` → `OutletDetail` | `outletQueries.detail` (awaited), `outletStockQueries.detail` (started) | `outlet.service.detail`, `stock.service.detail` | `outlet:read`, `outlet:stock:read` |
| `prodev/index.tsx` → `ProdevProjectionScreen` | `projectionQueries.list` | `projection.service.list` | `prodev:read` |
| `OutletList` error branch | `useOutletQuery` (`isError`, `refetch`) | none | none (display only) |

The diff changes how six loaders start their list query: `startQuery` from `@/lib/loader-prefetch` instead of an
awaited `ensureQueryData`, `query`, or `prefetchQuery`. It removes the dead `pendingComponent` of the BARDAT, SALES,
and Prodev routes. It adds one `isError` branch to `OutletList`. The loaders still pass the same query factory
call, so no new request, no new endpoint, and no new parameter reach the API.

## Checklist

| Area | Result | Evidence |
|---|---|---|
| 1 Authorization (FS01) | Pass | Every `beforeLoad` guard stays as it is: `requirePermission` on all six routes, and the BARDAT and SALES month and year redirect. The loader runs only after `beforeLoad` passes. No `<Can>`, sidebar `perm:`, or permission key changes. The backend `requirePerm` stays the authority. |
| 2 Tokens and session (FS02, FA07) | Not affected | No token, cookie, Web Storage, or jotai store write. The loaders only read `currentUserAtom` for the user id of the query key, as before. |
| 3 Transport and auth errors (FS07, FS08, FD03) | Pass | `startQuery` swallows the rejection only after `queryClient.query` rejects, so `apiFetch` has already run its 401 refresh and `onAuthFail` handling inside the query function. The failed query stays in the cache and the table hook reads it. No new `fetch`. |
| 4 Env and bundle (FS05) | Not affected | No `VITE_*` or `import.meta.env` use. |
| 5 Rendering untrusted content (FS03) | Pass | `OutletList` renders `TableLoadError` with the fixed object name `outlet`. No `dangerouslySetInnerHTML`, `eval`, or `href` from user data. |
| 6 Redirects (FS04) | Not affected | The BARDAT and SALES redirect stays in `beforeLoad`, unchanged. It redirects to a fixed path with the validated search. |
| 7 Errors (FS06, DS-W03) | Pass | The in-table error shows "Gagal memuat data outlet. Silakan coba lagi." It never reads the caught error, so the server text, the status, and the stack do not show. The outlet detail keeps its own 404 and generic states. |
| 8 Client trust and integrity (FF05, FS09 to FS12) | Not affected | Read paths only. No request body, no `idempotency_key`, no total or owner sent as authority. Search params hold filters, sort, and paging only (FS11). |
| 9 Uploads and downloads | Not affected | None. |
| 10 Dependencies | Not affected | No package added. |

Abuse cases:

- A user without the read key is stopped by `beforeLoad` before any loader runs. The test file keeps the guards out of
  scope on purpose (BR4), and the diff does not touch them.
- A user who forges the URL search sends only the validated search to the same query factory as before. The schema
  validation in `validateSearch` is unchanged.
- The BARDAT and SALES loaders keep their `if (!user) return` gate. Without a user the key does not exist, so no
  request starts (test: "starts no query without a user").
- The outlet detail keeps the awaited info read. A missing outlet still rejects the loader with the 404 and shows
  the 404 page (AC5). The stock query starts only when `shouldFetchOutletStock` allows it, so a trashed outlet starts
  no stock request.

Test files stay under `src/test/` and are not part of the bundle.

## Track checks (run once, before this file)

| Command | Exit |
|---|---|
| `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` (481 files, 4502 tests) | 0 |
| `bun run --cwd apps/web test:ui src/test/outlet/components/outlet-list-load-error.test.tsx` (5 tests) | 0 |
| `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui` (no hit, 737 added lines) | 0 |

## Remarks (not findings)

1. Error view for 403 and 5xx. Before this plan a failed list loader of these routes reached the route
   `errorComponent` (or the default `RouteError`). It now shows in the table area. The outlet list uses the new
   `TableLoadError`. The BARDAT, SALES, outlet stock, and Prodev screens already had their own in-table error branch
   (`F/outlet/view/components/index.tsx:115`, `F/outlet/stock/components/summary-table.tsx:154`,
   `F/prodev/components/list/index.tsx:91`, D3). The text is generic and leaks nothing. QA can confirm this in the
   black-box run.
2. The `TableLoadError` stays on screen while "Coba Lagi" refetches, because the error branch comes before the
   loading branch (D3 rule 1) and TanStack Query keeps `isError` until the refetch ends. This is the Supplier
   precedent. It is a UX point, not a security point.

### Coverage (owasp.md)

- Idempotency: n/a — no write.
- Race conditions: n/a — no write. A repeated loader call for the same key shares one in-flight query in TanStack Query.
- N+1: n/a — one request per loader call; no loop (FD06).
- A01 Access control / API1 / API5 / API7: not found — no guard change; backend `requirePerm` unchanged; tenant isolation n/a (S09).
- A02 Misconfiguration / API8: n/a — no configuration change.
- A03 Supply chain: n/a — no dependency change.
- A04 Cryptography: n/a — no cryptographic change.
- A05 Injection: not found — React text only; no HTML injection, no print change.
- A06 Insecure design / API6: not found — no authority field sent; display and prefetch only.
- A07 Authentication / API2: n/a — session and authentication unchanged.
- A08 Data integrity: n/a — no data mutation.
- A09 Logging and alerting: n/a — no logging change; no `console.*` added.
- A10 Exceptional conditions: not found — a rejection is swallowed on purpose and stays in the query cache for the table (BR3); the helper test of fe-core proves that no unhandled rejection reaches the process.
