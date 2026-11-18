# Frontend security evidence — Purchase Order Tracking

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/tracking, apps/web/src/app/(application)/purchase/tracking, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/rbac/permission/permission-scopes.ts
Findings: none
Remediation: not needed
Re-review: Source commits 1fa0314da, 530308721, 0964a8dfc and 0a3f7a33f. Greps for localStorage, sessionStorage, dangerouslySetInnerHTML, window.location, import.meta.env, eval, new Function, console, raw fetch, any, z.coerce and native controls over the tracking feature and routes found nothing; the only `fetch(` hits are `query.refetch()` calls. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions 0 error and 2 existing warnings in other modules, arch 10 pass, tsc clean, logic 371 files and 2966 tests pass). `bun run check:parity` exit 0 (0 error, 2 expected warnings: no BE module before integration). `bun run check:security` and the independent CODE review belong to the orchestrator after integration.
Status: PASS

## Entry points reviewed: 8

| Screen or action | Component → hook → service | Backend route and key (api.md) |
| --- | --- | --- |
| List report | `TrackingList` → `useTrackingList` → `tracking.service.list` | `GET /purchase/tracking`, tracking read + category read |
| PO detail | `TrackingDetail` → `useTrackingDetail` → `detail` | `GET /:poSlug`, tracking read + category read |
| Shipments | `TrackingShipmentsSection` → `useTrackingShipments` → `shipments` | `GET /:poSlug/shipments`, same grants |
| Shipment page read | `TrackingShipmentForm` → `useTrackingShipment` → `shipment` | `GET /:poSlug/shipments/:shipmentSlug`, same grants |
| Change history | `TrackingChangesSection` → `useTrackingChanges` → `changes` | `GET /:poSlug/changes`, same grants |
| Production save | `TrackingProductionDialog` → `useFormTrackingProduction` → `setProduction` | `PUT /:poSlug/items/:poItemSlug/production`, tracking write + read + category read |
| Shipment create | `TrackingShipmentForm` → `useFormTrackingShipment.create` → `createShipment` | `POST /:poSlug/shipments`, tracking write + read + category read |
| Shipment update | `TrackingShipmentForm` → `useFormTrackingShipment.update` → `updateShipment` | `PATCH /:poSlug/shipments/:shipmentSlug`, tracking write + read + category read |

The backend router is not integrated in this worktree. The route-side items below are marked "verify after merge".

## Checked, no issue

- **Authorization (FS01).** The layout route `purchase/tracking/route.tsx` guards the list, detail and both shipment URLs with `requireTrackingAccess`: tracking read plus any PO category read, else a 403. It fails closed without a user and passes a super admin from `isSuperAdminAtom`. The sidebar item uses the existing any-of `perm` with `allOf` tracking read. Keys come from `PERMISSIONS`. Write controls follow the server `capabilities` (`mode`, `can_write`) instead of a client permission test, so state-dependent availability (completed, cancelled, no write grant) comes from the API. This is a UX layer only. Verify after merge: each route calls `requirePerm` with the keys above and applies the category scope.
- **Tokens and session (FS02).** The feature reads no token. It uses no Web Storage and no `useLocalStorage`.
- **Transport (FS07, FS08).** Every call goes through `tracking.service.ts` and `apiFetch`. No new `fetch`, no new refresh or 401 handling.
- **Env and bundle (FS05).** No `import.meta.env` use.
- **Rendering (FS03).** No `dangerouslySetInnerHTML`, no print builder, no export action. Change history values, notes and reasons render as React text. No `href` or `src` is built from user data.
- **Redirects (FS04).** No `next` parameter. Navigation targets are fixed routes with slug params. `tracking-search.ts` drops invalid URL values instead of echoing them.
- **Errors (FS06).** No stack output, no `console` call. A server message shows through `ApiClientError.message` or a generic Indonesian text. A stale save shows a fixed message.
- **Client trust (FF05, FS09).** Requests carry user input and the expected revision only. No owner, role, status or total is sent as an authority. `capabilities`, `overdue_days`, `missing_eta` and every quantity come from the response and are display-only. The over-shipment reason hint is a client estimate; the server stays the authority and returns 422 for a missing reason.
- **Idempotency (FS10).** Each write carries `idempotency_key` from `useCommandKey`: one key per mounted dialog or page, reused for a retry of the same payload, renewed when the payload changes, after success and after `IDEMPOTENCY_CONFLICT`. Tested in `use.tracking.test.tsx`. A disabled button is not the guard.
- **Stale handling.** A 409 `STALE_VERSION` keeps the attempted input, blocks `Simpan`, and starts again from fresh data only after `Muat ulang`.
- **URL content (FS11).** The URL holds the tab, category, status, PO-number search text and paging only. Paths hold slugs.
- **Uploads and downloads.** None.
- **Dependencies.** No package added. `bun audit` not needed.
- **HTTP N+1 (FD06).** No API call per row or in a loop. Each section loads one paged query.

## Notes for the integrated review

1. Change history shows `act_as_target_email` to readers. Confirm with the API contract that tracking readers may see it.
2. The convention check expects `requirePermission` style guards on routes. `requireTrackingAccess` throws a 403 like the other PO guards and passes `check:conventions` with 0 errors.
3. The list uses the shared PO status and payment badges. No tracking-specific styling decisions need review.
