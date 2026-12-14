# Frontend security review: PO Tracking production batches

Scope: apps/web/src/features/purchase/tracking (tracking.service, use.tracking, tracking-form.schema, tracking-change, components: tracking-batch-dialog, tracking-batch-row, tracking-batch-status-button, tracking-status-notice, tracking-item-card, tracking-item-list, tracking-detail, tracking-production-list)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: all checklist items below checked on the committed diff. Scan: `bun run check:security -- --base 0f476e92f --head HEAD` (result in the ledger of the plan)
Status: PASS

## Entry points reviewed: 4

1. Batch row `Tandai Selesai` and `Batalkan Selesai` → `TrackingBatchStatusButton` → `useFormTrackingBatchUpdate` → `trackingService.setBatch` → `PUT /api/app/purchase/tracking/:poSlug/items/:poItemSlug/batches/:batchSlug` (route permission: tracking read and write, category scope; unchanged by this review, see the backend evidence).
2. `Tambah Batch`, `Atur Produksi`, and `Ubah Progres` → `TrackingBatchDialog` → `POST` or `PUT` of the same paths.
3. `Hapus Batch` → `ConfirmDialog` → `useActionTrackingBatchDelete` → `DELETE` of the batch path.
4. Production list tab `Produksi`, row `Ubah Progres` → `TrackingBatchDialog` for an item with at most one batch.

## Checked, no issue

- **Authorization (FS01).** Batch buttons render inside `<Can perm={TRACKING_WRITE}>`. The status button and `Tambah Batch` need `writable` and mode `EDIT`; `Ubah Progres` needs `writable` and mode `EDIT` or `CORRECTION`; a read-only PO and a reader show no button. The server is the authority (403 for a missing key).
- **Tokens and session (FS02).** No storage, no token in a URL or a query key.
- **Transport (FS07, FS08, FD03).** All calls go through `apiFetch` in `tracking.service.ts`. No new `fetch`.
- **Rendering (FS03).** No `dangerouslySetInnerHTML`. Notes and names render as React text. Server messages show as text.
- **Errors (FS06).** A refusal shows the server message; a lost answer, a 5xx, or a 4xx without a body shows a fixed message and the retry waits for `Muat ulang`. No stack or object dump.
- **Client trust and integrity (FS09 to FS12).** The body holds the quantity, days, note, the revision, `finished`, and the reason. It has no stage, no date, no owner, and no total as an authority; the server derives the stage and the dates. One idempotency key per payload in `useCommandKey`, kept after an error and ended on success, one hook instance per row and per dialog. One request at a time (a ref guard and a disabled button). A stale revision (409) locks the form until `Muat ulang` succeeds. The removal of a batch sends its own key.
- **Destructive actions (FF08).** `Batalkan Selesai` and `Hapus Batch` go through `ConfirmDialog`.
- **URLs (FS11).** No name, phone, email, or address in a URL or search param.
- **Uploads, env, dependencies.** None added.
- **HTTP N+1 (FD06).** One request per click. The detail read already carries the batches.
