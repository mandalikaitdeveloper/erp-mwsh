# Frontend security evidence — Purchase Order Tracking

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/tracking, apps/web/src/app/(application)/purchase/tracking, apps/web/src/components/layout/sidebar.config.ts, apps/web/src/features/rbac/permission/permission-scopes.ts
Findings: R1 CODE review (reviewer: Codex, head 6c40d44ab) raised two high findings against the first version of this file: cache rows shared between effective accounts (FS01, AC7, AC20), and write controls without the `<Can>` layer, which left an open dialog able to save after the PO became read-only (FS01, AC8). Further findings: no explicit stale-save handling of a failed reload, a draft overwritten by background refetches, idempotency key release by an older command, an unvalidated quantity text (`0x10`, `1e3`, `1.000`), error indexes shown on the wrong row, native date controls, a test-only write helper and weak route-guard tests. All are fixed, none is open.
Remediation: scope every tracking query key by the effective identity (commit d921dfa24, hardened in 1f2ecaebd); fix draft, revision, reload and write-access behavior (e7dcbe149); carry the list search and test the real route tree (ed9ec3958); read-UI fidelity (ee35c400d); standard form controls (2a003f786); shared DataTable (381c063d8).
Re-review: Source commits through 381c063d8, plus one test typing fix that the gate found (`use.tracking.test.tsx`, committed with the first version of this update). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0: conventions 0 error (2 warnings in other modules), arch 4 files and 10 tests pass, `tsc --noEmit` clean, logic 374 files and 3050 tests pass. `bun run --cwd apps/web test:ui src/test/purchase/tracking/` exit 0, 4 files and 134 tests. `bun run check:parity` exit 0 with 2 expected warnings (no BE module before integration); `bun run check:parity -- --strict` exits 1 on the same two orphan entries and passes after the backend module is integrated. Greps for localStorage, sessionStorage, dangerouslySetInnerHTML, window.location, import.meta.env, eval, new Function, console, raw fetch, any, z.coerce, native select, button, input, date input and window.confirm over the tracking feature and routes find nothing; the only `fetch(` hits are `refetch(` calls. `bun run check:security` and the independent CODE review belong to the orchestrator after integration.
Status: PASS

## Entry points reviewed: 8

| Screen or action | Component → hook → service | Backend route and key (api.md) |
| --- | --- | --- |
| List report | `TrackingList` → `useTrackingList`, `useTrackingTableState` → `tracking.service.list` | `GET /purchase/tracking`, tracking read + category read |
| PO detail | `TrackingDetail` → `useTrackingDetail` → `detail` | `GET /:poSlug`, tracking read + category read |
| Shipments | `TrackingShipmentsSection` → `useTrackingShipments` → `shipments` | `GET /:poSlug/shipments`, same grants |
| Shipment page read | `TrackingShipmentForm` → `useTrackingShipment` → `shipment` | `GET /:poSlug/shipments/:shipmentSlug`, same grants |
| Change history | `TrackingChangesSection` → `useTrackingChanges` → `changes` | `GET /:poSlug/changes`, same grants |
| Production save | `TrackingProductionDialog` → `useFormTrackingProduction` → `setProduction` | `PUT /:poSlug/items/:poItemSlug/production`, tracking write + read + category read |
| Shipment create | `TrackingShipmentForm` → `useFormTrackingShipment.create` → `createShipment` | `POST /:poSlug/shipments`, tracking write + read + category read |
| Shipment update | `TrackingShipmentForm` → `useFormTrackingShipment.update` → `updateShipment` | `PATCH /:poSlug/shipments/:shipmentSlug`, tracking write + read + category read |

The backend router is not integrated in this worktree. The route-side items below are marked "verify after merge".

## Checked, no issue

- **Authorization (FS01).** The layout route `purchase/tracking/route.tsx` guards the list, detail and both shipment URLs with `requireTrackingAccess`: tracking read plus any PO category read, else a 403. It returns false without a user and passes a super admin or the system position. `tracking-routes.test.ts` loads all four URLs through the real route tree with a memory history and the real store: a staff member, a PO reader alone and a tracking reader alone are denied before any loader runs; a reader with tracking read and a category read and the system position open them; a visitor without a session goes to the login page first (shell authentication is separate from tracking authorization). The sidebar item uses the any-of `perm` plus `allOf` tracking read, tested for each category and the system position. Write controls pass three layers: the `<Can perm={trackingWrite}>` wrapper, the live API capability (`mode`, `can_write`), and `useTrackingWriteAccess` in every save handler. A dialog or form that is open when the PO becomes read-only turns into a text view and cannot save. These are UX layers. Verify after merge: each route calls `requirePerm` with the keys above and applies the category scope.
- **Cache isolation (FS01).** Every tracking query key carries a scope: account, act-as flag, authorization generation, role, system flag and the exact effective grants, as one JSON tuple (no digest, no token). Loaders and hooks derive the same scope; the layout removes rows of any other scope. A result that finishes after an account, act-as or grant change writes only under its own scope and is never shown to the new identity (`use.tracking.test.tsx`, `use.tracking-scope.test.tsx`). There is no placeholder data, so a tab, filter, page or PO change never shows the rows of the previous request. PO list and detail revalidate on every route entry, also inside the stale window.
- **Tokens and session (FS02).** The feature reads no token. No Web Storage, no `useLocalStorage`; the DataTable runs with persistence off.
- **Transport (FS07, FS08).** Every call goes through `tracking.service.ts` and `apiFetch`. A response that breaks the contract becomes a generic `ApiClientError` without validation details.
- **Env and bundle (FS05).** No `import.meta.env` use.
- **Rendering (FS03).** No `dangerouslySetInnerHTML`, no print builder, no export action. Change history values, notes and reasons render as React text. No `href` or `src` is built from user data.
- **Redirects (FS04).** No `next` parameter. Navigation targets are fixed routes with slug params and the validated list search; `tracking-search.ts` drops invalid URL values.
- **Errors (FS06).** No stack output, no `console` call. A server message shows through `ApiClientError.message`; an unmapped validation path shows as a form message instead of an invisible field error.
- **Client trust (FF05, FS09).** Requests carry user input and the expected revision only. No owner, role, status or total is sent as an authority. `capabilities`, `overdue_days`, `missing_eta` and every quantity come from the response and are display-only. Quantity text is accepted only as an explicit decimal with up to two digits; hex, exponent, signed, thousands and ambiguous notation is rejected. The over-shipment reason hint is a client estimate; the server stays the authority.
- **Idempotency (FS10).** Each write carries `idempotency_key`. It is created when the command is first sent, reused for a retry of the same payload (also after a failed save or failed reload with unchanged input), rotated when the payload or revision changes, and released only by the command that owns it, on success or `IDEMPOTENCY_CONFLICT`. An older command that finishes late cannot release a newer key. A disabled button is not the guard.
- **Stale handling.** A 409 `STALE_VERSION` keeps the draft and the submitted revision, blocks `Simpan`, and starts again from fresh data only when an explicit `Muat ulang` refetch succeeds; the refetched record is used directly. A failed reload keeps the draft and offers the action again. Background refetches never reset a draft. A failed background refetch does not replace an open form with an error screen.
- **URL content (FS11).** The URL holds the tab, category, status, PO-number search text and paging only. Paths hold slugs.
- **Uploads and downloads.** None.
- **Dependencies.** No package added. `bun audit` not needed.
- **HTTP N+1 (FD06).** No API call per row or in a loop. Each section loads one paged query.

## Notes for the integrated review

1. Change history shows `act_as_target_email` to readers. Confirm with the API contract that tracking readers may see it.
2. The journal reads `po_item_slug` and `shipment_slug` from snapshots when the backend adds them; older snapshots render as before.
3. Access finding 4 (reserve the shipment slug `new`) was rejected by the orchestrator: the API generates `trk-` plus a UUID, so a stored slug cannot collide with the static route.
