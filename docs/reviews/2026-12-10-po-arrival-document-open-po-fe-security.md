# Frontend Security Review — po-arrival-document-open-po (fe track)

Scope: apps/web (features/qc/incoming, features/qc/attachment, features/purchase/tracking, features/forecast/discontinue, components/ui/table, features/rbac)
Skill: frontend-security-review
Date: 2026-12-10
Diff: `git diff 5cd020597..HEAD -- apps/web` (commits f2f12323c, b959e8533, 7a447fd84, 17cc43ff3, c64244879, f40382ac9, e65d47046)

Entry points reviewed: 6
- Receive dialog: `incoming-detail.tsx` → `IncomingReceiveDialog` → `useIncomingReceive` → `incomingService.receive` → `POST /qc/incoming/:slug/receive` (`qc:incoming:receive`).
- Arrival sheet: `tracking-shipments-section.tsx` → `TrackingArrivalSheet` → `useFormTrackingArrival` → `trackingService.arrival` → `POST /purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` (`purchase:tracking:write`, `qc:incoming:create`).
- Attachment delete: `AttachmentList` → `AttachmentDeleteDialog` → `useAttachmentDelete` (`qc:incoming:create`).
- Attachment preview and download: `use.attachment.ts`, `attachment-preview-dialog.tsx`.
- Discontinue print, loss dialog, material columns: `discontinue-print.ts`, `loss-dialog.tsx`, `material-columns.tsx`.
- DataTable box: `components/ui/table/data.tsx` (class change only).

Findings:

1. **FS12-1 — Medium — `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:116-140`**
   Evidence: `submit` calls `receive.mutateAsync` at line 128. On a non-409 error (network loss, timeout, 5xx), `showReceiveError` runs at line 139 and the form stays editable. `isSubmitting` only disables the file area and the submit button (lines 186, 233). The user can change `notes` or a quantity. The new payload gets a new key from `createQCIdempotencyTracker` (`qc-mutation.ts`, `keyFor`). The first attempt may have committed. The receive guards are `status` and `expected_version`, so a second commit should fail with 409. This mitigation is [Kemungkinan Besar], not verified against the receive service.
   Proposed fix: after an uncertain outcome (no `ApiClientError`, or status 5xx), keep the form read-only. Keep the key and payload. Unlock only on success or on the post-replay codes. Show `MutationOutcomeNotice` (already used in `incoming-detail.tsx`). Add a UI test for the lost-answer path.
   Disposition: accepted and fixed in 8939decbb (outcome layer) and 699dd4a1f (DS-M07 text, Periksa Data). Tests named "FS12-1" and "FS12-1b" in `apps/web/src/test/qc/incoming/incoming-receive-outcome.test.tsx`. The close-and-discard path is the DS-M07 close ("Tutup tanpa memastikan status?"). The server guards (status, expected_version) refuse a second receive.

2. **FS12-2 — Medium — `apps/web/src/features/purchase/tracking/components/tracking-arrival-sheet.tsx:61` and `:75-98`**
   Evidence: `locked = arrive.isPending` (line 61) unlocks the form when the request fails with a non-release error. `useCommandKey.send` (`apps/web/src/hooks/use-command-key.ts`) keeps the key on any error except `IDEMPOTENCY_CONFLICT`. A changed form value then creates a new key for the same shipment. The arrival creates a QC incoming, so a second arrival may be sent after the first committed. The guard is `expected_revision` and "one arrival per shipment" [Kemungkinan Besar].
   Proposed fix: same as FS12-1. Keep the sheet locked after an uncertain outcome. Show the outcome notice. Resend only with the same key and payload.
   Disposition: accepted and fixed in 46c9b449f (Tandai Tiba outcome layer). Tests named "FS12-2" in `apps/web/src/test/purchase/tracking/tracking-arrival-sheet.test.tsx` and `use.tracking-arrival.test.tsx`.

## Verify after merge (not findings of this track)

- V1. `apps/api/src/modules/application/qc/incoming/incoming.route.ts:108-113`: the receive route still validates JSON (`validate("json", ReceiveIncomingSchema)`) in this checkout. The web now sends multipart (`payload` part and `sj_files` parts). The `be` track must accept multipart. Its body limit must allow the file sizes. Re-check after merge.
  Disposition: resolved on the be track (fa005c65b: the receive route is multipart).
- V2. `apps/api/src/modules/application/purchase/tracking/tracking.route.ts:108-115`: the arrival route in this checkout has `purchase:tracking:read` and `purchase:tracking:write` only. The web gate also needs `qc:incoming:create`. The plan requires that key on the backend. Confirm after merge that the route or the service checks it. Until then, the web gate is UX only.
  Disposition: not a finding. The arrival service checks `qc:incoming:create` with the PO category receive key (`apps/api/src/modules/application/purchase/tracking/tracking.service.ts:788`), as `docs/modules/qc/arrival-document/api.md` states.

## Checked, no issue

- Authorization, receive: `incoming-detail.tsx:71` requires `qc:incoming:receive` and the PO receive key. The route (`incoming.route.ts:108`) requires `qc:incoming:receive`. The dialog preview gets `canPreview={categoryRead}` (line 281).
- Authorization, arrival: `tracking-shipments-section.tsx:66` requires `canWrite` (`useTrackingWriteAccess`, which uses `purchase:tracking:write`) and `qcIncomingCreatePermissions(category)`. The route chain is in V2.
- Authorization, attachment delete: `incoming-detail.tsx:263` passes `canDelete` with `qc:incoming:create` and `deleteAllOf` with the same key. The backend `OWNER_KEYS.INCOMING.write` is `qc:incoming:create` (`attachment.route.ts:19`). The web and backend keys match.
- Idempotency, receive: `useIncomingMutationSession` gives a new UUID per dialog open (`use.incoming.ts:25-31`). The fingerprint includes the session (`use.incoming.ts:76`). A retry of the same payload reuses the key. Success settles the tracker. Only the receive has this session scope.
- Idempotency, arrival: `useFormTrackingArrival` calls `reset()` on open. `command.send` keeps the key per payload. `idempotency_key` goes in the payload part only.
- Client trust: the arrival and receive bodies hold user input and fixed values only. No status, owner, role, or total is sent as authority. The file `id` of a selection never goes on the wire (`tracking-arrival-form.schema.ts:152`).
- Uploads: type, size, count, and total are checked client side (`validateArrivalFile`, `incoming-forms.ts:62-76`). The server stays the authority. File names are rendered as React text, not as HTML, paths, or storage keys.
- Downloads and preview: `use.attachment.ts:51` allows only `https:`, or `http:` on an `http:` page. The new-tab preview (`attachment-preview-dialog.tsx:74-82`) uses the same mutation and so the same check.
- XSS and print: `discontinue-print.ts` passes the new "Di QC" column through `renderSignedTablePrintHtml`. That function escapes headers and cells (`print-signature.ts:188-190`). `in_qc` is a number. No `dangerouslySetInnerHTML`, `eval`, or `new Function` in the diff.
- Token storage: no `localStorage`, `sessionStorage`, or new token persistence in the diff.
- VITE_ env: no `import.meta.env` or `VITE_` value added in the diff.
- URLs: receive and arrival paths use slugs only. No name, phone, email, or address in a URL.
- Error leakage: errors show `ApiClientError.message` or fixed Indonesian text. No stack or object dump.
- Redirects: no new `navigate`, `window.location`, or `next` handling in the diff.
- Dependencies: no package change in the diff.

## Notes (not security findings)

- `attachment-list.tsx` (`refusesDelete`): for an incoming file that is not Surat Jalan or Packing List, the Hapus item is disabled when no arrival file remains. The server allows that delete. This is a UX mismatch only. Fix it in the BR5 UI pass.

## Coverage

- Authorization (FS01): 3 of 3 write paths checked. Keys match the backend routes or are listed under V2.
- Tokens and session (FS02): no change in the diff.
- Transport and auth errors (FS07, FS08): services use `apiFetch` with `formData`. No new auth header.
- Env and bundle (FS05): no change.
- Rendering (FS03): print escaping checked. No HTML rendering added.
- Redirects (FS04): no change.
- Errors (FS06): checked.
- Client trust and integrity (FF05, FS09, FS10, FS11, FS12): FS12-1 and FS12-2 open. FS10 and FS11 checked.
- Uploads: client checks present. Server authority in V1.
- Dependencies: no change.

Remediation:

- FS12-1: open. Proposed fix in Findings 1.
- FS12-2: open. Proposed fix in Findings 2.

Remediation:

- FS12-1: fixed in 8939decbb and 699dd4a1f. See Findings 1.
- FS12-2: fixed in 46c9b449f. See Findings 2.
- V1: resolved on the be track (fa005c65b).
- V2: not a finding. The service check is at `tracking.service.ts:788`.

Re-review: FE track re-check on 2026-12-10 after the fix commits.

- Ran `bun run --cwd apps/web test:ui src/test/qc`. It passed.
- Ran `bun run --cwd apps/web test:logic src/test/qc`. It passed.
- The FS12-1 tests cover the lost answer, the read-only form, the resend with the same key and files, the rejected resend, the identity change, and the refresh failure. The FS12-1b tests cover the DS-M07 text and "Periksa Data".
- The FS12-2 tests cover the Tandai Tiba outcome layer.
- Ran `verify-greps --include-ui` on the added lines. It reported no hit.
- Not run: `check:security` (the BE track and the gate CI run it). The evidence scan was not rerun in this session.

Open findings: 0 (Medium 0, Low 0).

Status: PASS

Branch scan (orchestrator O7 baseline, integrated branch at 1aa5cef5c): `security-quality: PASS (147 changed files, 2 security scope(s))`.

## Part B

Scope: apps/web, frontend-security-review. Diff: `git diff 0953ec24d..HEAD -- apps/web` (T36 f3d1c3663, T37 80c42cde2, T37b cc80eb6b2, T37c cfe2ab0a0, T38 9ca670c4f and 1cceff2d7, T39 3c130f26d and 5f4aa8949). 36 files changed. Review is static: the backend part B is not in this checkout, so route-side items are "verify after merge".

Entry points reviewed: 4
- Tandai Tiba sheet: `tracking-shipments-section.tsx` → `tracking-shipment-card.tsx` → `TrackingArrivalSheet` → `useFormTrackingArrival` → `trackingService.arrival`. Destination lookup: `useDestinationWarehouseOptions` → `trackingService.destinationWarehouses` → `GET /purchase/tracking/destination-warehouses`.
- Terima Fisik dialog: `incoming-detail.tsx` → `IncomingReceiveDialog` → `useIncomingReceive` → `incomingService.receive` → `POST /qc/incoming/:slug/receive` (`qc:incoming:receive`).
- PO Tracking history and items: `tracking-change-timeline.tsx`, `tracking-change-item.tsx`, `tracking-items-table.tsx`, `tracking-progress-bar.tsx`, `tracking-totals-tiles.tsx`.
- QC lots: `incoming-lots.tsx` (destination name and kind as text).

### Findings

1. **FS01-B1 — Low — `apps/web/src/features/qc/incoming/components/incoming-receive-dialog.tsx:148` and `:292`**
   Evidence: For a DIRECT incoming, the dialog opens the destination lookup (`useDestinationWarehouseOptions({ enabled: open && direct })`, `use.incoming.ts`). That lookup calls `GET /purchase/tracking/destination-warehouses` (`tracking.service.ts:105-106`). The planned route needs `purchase:tracking:write` and `qc:incoming:create` (`docs/modules/qc/arrival-document/ui.md:262`: the Warehouse column is deny). The dialog needs only `qc:incoming:receive`. A warehouse user therefore gets a 403 and the message "Pilihan gudang tujuan gagal dimuat." (line 292). The UI and the permission matrix disagree. No data is exposed. The route key is [Kemungkinan Besar] until the backend merges.
   Proposed fix: give the receive dialog a lookup that `qc:incoming:receive` allows, or hide the destination picker when the user lacks the lookup keys and keep the stored destinations. Add a UI test for the warehouse role. The backend `requirePerm` remains the authority.
   Disposition: accepted as a functional gap (BR14), fixed in 908a4d747. The receive dialog reads `GET /qc/incoming/destination-warehouses` through `useReceiveDestinationOptions` (`qc:incoming:receive` only). The tracking lookup is no longer called from the dialog. Tests named "FS01-B1" in `apps/web/src/test/qc/incoming/incoming.service.test.ts` and `incoming-receive-dialog.test.tsx`. The backend route is on the be track (V5).

### Verify after merge (not findings of this track)

- V3. Backend `tracking` arrival and the `qc` receive must check each item destination kind. The RM warehouse is the default for every item. An FG warehouse is allowed only for a paired Kertas Tester item (BR13). The web filters in `tracking-arrival-sheet.tsx` (`rowDestinationOptions`) and `incoming-receive-dialog.tsx` (line 292 options) are display only.
- V4. Backend receive must accept a destination only when it belongs to the item's allowed set (BR12, BR14). The client sends `destination_warehouse_slug` only for changed rows (`withChangedDestinations`, `incoming-receive-dialog.tsx:180`).
- V5. Backend destination lookup route and its keys (see FS01-B1). Resolved: the be track adds `GET /api/app/qc/incoming/destination-warehouses` with `qc:incoming:receive` (fix in 908a4d747 reads it). Confirm the route against this path after the be merge.

### Checked, no issue

- Idempotency: `use-command-key.ts:14` serializes the whole payload. A changed destination makes a new key (FS10). An uncertain attempt keeps its key and payload (FS12, unchanged from Part A: FS12-1 and FS12-2 fixes). The receive attempt restore reads the stored destination when the attempt omits one (`attemptValues`).
- Client trust: destinations, `items`, and the arrival fields are user input or server data. No status, owner, total, or kind is computed on the client as authority. Destinations are sent as slugs.
- XSS: no `dangerouslySetInnerHTML`, `eval`, or `new Function` in the diff. Warehouse names, QC codes, and change sentences (`describeTrackingChange`) render as React text (`tracking-change-item.tsx`, `incoming-lots.tsx`).
- Links: the QC link `/qc/incoming/$slug` uses the server slug (`tracking-shipment-card.tsx`). No slug or name from the user goes into a URL.
- Error leakage: new messages are fixed Indonesian text or `ApiClientError.message`. No stack or object dump.
- Item key path: `arrivalFieldForApiPath` maps `items.N.destination_warehouse_slug` to the PO item slug from the sent request, not from user text.
- Storage and env: grep for `localStorage`, `sessionStorage`, `window.location`, `import.meta.env` in changed non-test files returned no match.
- Redirects: no new `navigate` or `next` handling.
- Dependencies: no package change in the diff.

### Remediation

- FS01-B1: fixed in 908a4d747. See Findings 1.

### Re-review

- Static review of the diff at HEAD `5f4aa8949`. The FS01-B1 fix is 908a4d747.
- Ran `bun run --cwd apps/web test:logic src/test/qc/incoming` (exit 0, 123 passed) and `test:ui src/test/qc/incoming` (exit 0, 217 passed).
- Ran the web typecheck (8 GB heap): web clean; the 3 BE-owned errors in `apps/api/.../tracking.service.ts` remain (not in this scope).
- Ran `verify-greps --include-ui`: no hit.
- Not run in this review: `check:security` (the CI gate runs it) and `bun run check:audit` (no dependency change).

Open findings (part B): 0 (Low 0, Medium 0, High 0). Open findings (file total, including Part A): 0.
