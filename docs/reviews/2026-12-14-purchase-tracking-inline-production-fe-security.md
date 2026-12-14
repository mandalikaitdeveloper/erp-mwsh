# Frontend security review: PO Tracking inline production status

Scope: apps/web/src/features/purchase/tracking (tracking-status-button, tracking-item-card, tracking-item-list, tracking-production-dialog, tracking-form.schema, tracking-detail), apps/web/src/components/layout/sidebar.config.ts
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: all checklist items below checked on the committed diff. Scan: `bun run check:security -- --base 0f476e92f --head HEAD` → `security-quality: PASS (19 changed files, 1 security scope(s))`.
Status: PASS

## Entry points reviewed: 3

1. PO Tracking item row `Tandai Selesai` / `Batalkan Selesai` → `TrackingStatusButton` → `useFormTrackingProduction` → `trackingService.setProduction` → `PUT /api/app/purchase/tracking/:poSlug/items/:poItemSlug/production` (`requirePerm` of tracking write and the PO category; the route, schema, and service are unchanged).
2. PO Tracking `Atur Produksi` and `Ubah Progres` in the card footer → `TrackingProductionDialog` (stage field removed) → the same `PUT`.
3. Sidebar entries `PO Tracking` and `PO Delivery` (icons only; `perm` and `allOf` unchanged).

## Checked, no issue

- **Authorization (FS01).** The footer buttons render inside `<Can perm={TRACKING_WRITE}>`. The status button needs `writable` and mode `EDIT`. `Ubah Progres` needs `writable` and mode `EDIT` (started) or `CORRECTION` (a record exists). A completed PO shows no status button, and a read-only PO or a reader shows no button, only the `PO Delivery` link. The server still checks the write key, the PO state, and the reason for a completed PO. The sidebar `perm` and `allOf` keys did not change.
- **Tokens and session (FS02).** No storage, no token in a URL or a query key.
- **Transport (FS07, FS08, FD03).** The save goes through `apiFetch` in the service. No new `fetch`.
- **Rendering (FS03).** No `dangerouslySetInnerHTML`. The notices are fixed Indonesian text, or the text of an `ApiClientError` for a 4xx answer (server text, rendered as React text).
- **Redirects (FS04).** None added.
- **Errors (FS06).** A refusal shows the server message. A lost answer or a 5xx shows a fixed message. No stack or object dump.
- **Client trust and integrity (FS09, FS10, FS11, FS12).** The body holds `expected_revision`, `stage`, `production_days`, `blocker_note`, and `finished`. No owner, status of the PO, or total. The server owns the dates and the final stage. The idempotency key lives per payload in `useCommandKey`, one hook instance per row; a retry after an error sends the same key, a success ends it. One request at a time per card (a ref guard and a disabled button). A stale revision (409 `STALE_VERSION`) reads the detail again and asks the user to check the row. A lost answer, a 5xx, or a 4xx without a body is shown as uncertain, never as a failure, and the status buttons stay disabled until `Muat ulang` succeeds (DS-M07). The production service does not use `throwOnUnknownOutcome` (unchanged); the row treats every non-API error as uncertain.
- **Destructive action (FF08).** `Batalkan Selesai` goes through `ConfirmDialog`.
- **URLs (FS11).** No name, phone, email, or address in a URL or search param.
- **Uploads and downloads.** None.
- **Env and dependencies.** No `VITE_*` value, no new package.
- **HTTP N+1 (FD06).** One `PUT` per click. The stale path adds one detail read.
