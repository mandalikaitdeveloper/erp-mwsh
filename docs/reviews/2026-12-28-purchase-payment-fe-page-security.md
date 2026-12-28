# Frontend security review: Purchase Payment, fe-page track (T32)

Plan: `docs/plans/2026-12-28-purchase-payment.md`, task T32 (self-review FE). Branch
`feature/purchase-payment-fe-page`. Scan range: the fe-page commits `207bbd2262..HEAD` (T27 to T31).
The reviewer is the builder (self-review, FE holder). A self-review never closes the CODE gate:
T33 hands the track to the cross-family CODE review, run by the orchestrator.

Scope: apps/web/src/features/purchase/payment, apps/web/src/app/(application)/purchase/payment, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/me/notification/components/notification-bell.tsx, apps/web/src/features/me/notification/components/notification-list.tsx, and their tests (apps/web/src/test/purchase/payment, apps/web/src/test/me/notification, apps/web/src/test/layout, apps/web/src/test/rbac)
Skill: frontend-security-review

## Entry points reviewed: 17 production files

| Screen or action | Component → hook → service | Backend route and permission key (api.md) |
| --- | --- | --- |
| Route guard of `/purchase/payment` | `requirePaymentAccess` (`payment-access.ts`) → `canReadPayment` | none (UX layer); every read below is the boundary |
| Cards | `PaymentCards` → `usePaymentSummary` → `payment.service.summary` | `GET /purchase/payment/summary`, `purchase:payment:read` plus any category read (api.md:21). Route side: verify after merge |
| Tab Termin, Riwayat, Monitoring Invoice | `PaymentTermsTab`, `PaymentHistoryTab`, `PaymentInvoicesTab` → `usePaymentTermsFeed`, `usePaymentPaymentsFeed` → `terms`, `payments` | `GET /purchase/payment/terms`, `GET /purchase/payment/payments`, same keys. Route side: verify after merge |
| Tab Forecast | `PaymentForecastTab` → `usePaymentForecast` → `forecast` | `GET /purchase/payment/forecast` (api.md:24). Route side: verify after merge |
| Supplier filter | `PaymentFilters` → `usePaymentSuppliers` → `suppliers` | `GET /purchase/payment/suppliers` (api.md:25). Route side: verify after merge |
| Row action "Catat Pembayaran" | `PaymentTermsTab` → `usePurchaseOrderDetail` → existing `RecordPaymentDialog` | existing PO pay route, key `poPermission(category, "pay")`; the dialog owns the idempotency key and the outcome layer (FS10, FS12) |
| Row action "Unggah Invoice" | `PaymentInvoicesTab` (`onUploadInvoice` prop; the panel is not mounted until T43) | none yet; the button needs the `:document` key of the row category |
| Sidebar item "Purchase Payment" | `sidebar.config.ts` (`perm` and `allOf`) | none (UX layer) |
| Bell reminder row and click | `NotificationBell`, `NotificationList` → `navigate` | `GET /me/notifications` (self-service; the reminder row needs `purchase:payment:read`, api.md:34). Route side: verify after merge |

## Checklist

1. Authorization (FS01):
   - Three layers exist. Route `beforeLoad` is `requirePaymentAccess`: false without a loaded user,
     403 without `paymentRead` or without any category read. The sidebar item has `perm` and `allOf`
     (`PAYMENT_REQUIRED_ALL`). The write control "Catat Pembayaran" needs `poPermission(category, "pay")`
     and a remaining amount above 0. "Unggah Invoice" needs the `:document` key of the row category.
   - All keys come from `PERMISSIONS`; no raw string. No new super-admin logic: the check reads the
     existing `isSuperAdmin` value of the caller.
   - The guards are UX only. The backend `requirePerm` is the boundary. A 403 shows an Alert, no retry loop.
   - Route side: the key set of each read is in api.md:21-25. The BE track owns the routes. Verify after merge
     (the whole-branch CODE review).
2. Tokens and session (FS02, FA07): no added line in the range matches `localStorage`, `sessionStorage`,
   `console.`, `import.meta.env`, or `fetch(`. No token, user, or personal data goes to a URL, a log, or a query key.
3. Transport (FS07, FS08, FD03, FA02): every call is a plain `apiFetch` in `payment.service.ts`. No new `fetch`, no
   per-component refresh, no change to the 401, 403, or 429 handling. The shared query client keeps skipping retries
   for 401, 403, and 429.
4. Env and bundle (FS05): no new `VITE_*` value.
5. Rendering (FS03): no `dangerouslySetInnerHTML`, no print builder, no `href` or `src` built from user data, no
   `eval`. Supplier names, PO numbers, and invoice references render as React text nodes (escaped). The status pill
   classes come from a fixed map.
6. Redirects (FS04): the only `navigate` calls use the constant route `/purchase/payment` (bell click) or a
   same-route search update built by `parsePaymentSearch`. No `next` value and no `window.location`.
7. Errors (FS06): no `error.stack`. An unknown error shows a fixed Indonesian text. A detail-load error of
   "Catat Pembayaran" goes to `errorAtom` with the backend `ApiClientError.message`.
8. Client trust and integrity (FF05, FS09, FS10, FS11, FS12):
   - The page sends read requests only. The one write path reuses `RecordPaymentDialog`, which owns the
     `idempotency_key` lifecycle (one key per dialog open, kept while an outcome is uncertain). This track adds no
     mutation and no key. On save the page calls `invalidatePurchasePayment` only.
   - No owner, status, or total goes to the API as an authority. The cards, the forecast total, and the pills show
     values from the response.
   - Search params hold tab, set, status, category, currency, supplier slug, month, due range, and a search text.
     The search text can hold a PO number from the bell click. A PO number is a business identifier, not personal
     data (FS11). No name, phone, email, or address enters a URL by code of this track.
   - `parsePaymentSearch` drops invalid values and keeps a filter only on its own tab, so a forged URL cannot send a
     value the schema refuses. The forecast month never goes below the current Asia/Jakarta month.
   - HTTP N+1 (FD06): none. One request per tab; the "Catat Pembayaran" detail loads on click of one row only.
9. Uploads and downloads: none in this track (the Invoice upload panel is T43).
10. Dependencies: no `package.json` or `bun.lock` change in the range, so `check:audit` does not apply.

## Findings

Findings: one low, found by self-review and by all three CODE r1 slices. Fixed in commit `55bfb20b38`.

1. FIXED. `apps/web/src/features/purchase/payment/payment.queries.ts` (FS02, L186), low: the query keys of
   `purchase-payment` carry no identity scope. After an act-as switch, a cached list of the previous identity can show
   until the 30 s stale time ends or until the invalidation runs. The backend still scopes every answer per actor, so
   no new data leaks across the API; only the cached display can lag.
   Proposed fix: drop the `purchase-payment` root on login, logout, and the cross-tab signal, as PO Tracking does
   (`auth.cross-tab.ts`), or add the actor id to the key. The CODE review decides whether to do it in the fix round.

### Coverage (owasp.md)
- Idempotency: n/a for this track (reads only); the reused dialog owns the key (FS10, FS12).
- Race conditions: n/a in the browser; the server guards the payment write.
- N+1: not found; no API call per row or in a loop (FD06).
- A01 Access control / API1 / API5: the backend `requirePerm` is the boundary; the UI layers are UX only; route-side
  rows are "verify after merge".
- A02 Misconfiguration / API8: n/a; no config, env, or header change.
- A03 Supply chain: no dependency change.
- A04 Cryptography: n/a; no key and no secret.
- A05 Injection: not found; no HTML rendering, no `eval`, no URL built from user data.
- A06 Insecure design / API6: checked; every flag from the wire is a hint, the server refuses the same actions.
- A07 Authentication / API2: no change to tokens, refresh, or session.
- A08 Data integrity: checked; the search params are validated and no total is sent as an authority.
- A09 Logging and alerting: n/a for the web; no `console` call added.
- A10 Exceptional conditions: checked; every tab has loading, error with retry, and empty states.
- API3 Object properties: n/a; no request body is built by this track.
- API4 Resource consumption: checked; the lists page at 50 rows with a sentinel and a visible "Muat lagi" button.
- API9 Inventory: the client calls match api.md:21-25 and api.md:34.
- API10 Third-party APIs: n/a.

## Verification (at HEAD a28d609bc7)

- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`: exit 0 (634 test files, 7833 tests).
- `bun run --cwd apps/web test:ui src/test/purchase/payment`: 61 tests passed.
- `bun run --cwd apps/web test:ui src/test/me/notification src/test/layout/topbar.test.tsx`: 44 tests passed.
- `bun .agents/skills/frontend-verify/scripts/verify-greps.ts --include-ui`: no hit.
- `bun run check:parity` (without `--strict`): 0 error, 2 warn (expected orphans until the BE track merges).

Remediation: finding 1 fixed in `55bfb20b38`. `removePersonalCaches` (`auth.cross-tab.ts`) now removes `purchasePaymentKeys.all`, so login, logout, the cross-tab signal, and act-as start and end drop every cached payment row. The test `remove-personal-caches.test.ts` seeds the five payment keys; RED was 1 failed, GREEN 11 passed with `auth.cross-tab.test.ts`.
Re-review: CODE r1 low fix (commit 55bfb20b38, range `207bbd2262..55bfb20b38`): the only change is one `removeQueries` call on the payment root and its import. No new storage, redirect, `VITE_*` value, HTML rendering, or dependency. Typecheck exit 0; arch tests `layers` and `feature-folders` 5 passed. Scan, `bun run check:security -- --base 207bbd2262 --head HEAD` (exit 0): `security-quality: PASS (31 changed files, 1 security scope(s))`
Re-review: self-review of range `207bbd2262..HEAD`. Scan of the committed range, `bun run check:security -- --base 6649d73614 --head HEAD` (exit 0): `security-quality: PASS (72 changed files, 1 security scope(s))`
Status: PASS
