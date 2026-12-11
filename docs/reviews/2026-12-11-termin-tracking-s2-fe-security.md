# Frontend Security Review — termin-tracking S2 (fe-s2 track)

Scope: apps/web/src/features/purchase/tracking (production dialog, item table, form schema, change labels), apps/web/src/features/purchase/po (list column, payment banner, record payment dialog), apps/web/src/test/purchase/tracking, apps/web/src/test/purchase/po (routes unchanged)
Skill: frontend-security-review
Findings: 1 found, 0 high, 0 medium, 1 low. F1 `FS10`/`FF05` stored planned finish of a legacy row can end before an edited start date; rejected for the frontend (backend nulls the finish, see disposition). 0 open.
Remediation: none applied in this launch (security fixes are out of scope of the launch). Proposed fix for F1 below.
Re-review: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate` exit 0 (conventions 0 error, arch pass, tsc, test:logic 492 files 4800 tests). `bun run --cwd apps/web test:ui src/test/purchase/tracking` exit 0 (12 files, 365 tests). `bun run --cwd apps/web test:ui src/test/purchase/po/components` exit 0 (48 files, 652 tests). `bun run --cwd apps/web typecheck` exit 0. `verify-greps.ts --include-ui` exit 0 (no hit, 473 added lines). `bun run check:parity` exit 0. `bun run check:security -- --base 550d67f0973940dac6ae5801e073bdc656d93494 --head HEAD` exit 0, prints `security-quality: PASS (58 changed files, 1 security scope(s))`.
Status: PASS
Date: 2026-12-12
Diff: `git diff a511567f5..HEAD -- apps/web/` (contract SHA a511567f5; T12 542dba378, T13 1fcd5fc26, T14 4f30dfa18)
Outcome: checkpoint

## Entry points reviewed: 4

1. Save production: `tracking-items-table.tsx` (`Ubah Progres`, inside `<Can perm={TRACKING_WRITE}>`) → `tracking-production-dialog.tsx` → `useFormTrackingProduction` → `PUT /api/app/purchase/tracking/:poSlug/items/:poItemSlug/production`, tracking write + tracking read + category read. Body: `expected_revision`, `stage`, `planned_start_date`, `production_days`, `actual_start_date`, `actual_finish_date`, `blocker_note`, `reason`, `idempotency_key`. Backend: verify after merge (route change is on the `be-s2` track).
2. Payment banner: `record-payment-dialog.tsx` (`onRecorded` after a confirmed save) → `po-detail.tsx` → `payment-saved-banner.tsx` → link `/purchase/tracking/$poSlug`. No new API call.
3. PO list column: `po-infinite-lists.tsx` → `po-list-table.tsx` → `GET /api/app/purchase/po?scope=open` (existing call, additive field `estimated_completion_date`), category read key.
4. Change history label: `tracking-change.ts` renders `AUTO_START` and `production_days` from `GET .../changes` (existing call).

## Findings

1. **apps/web/src/features/purchase/tracking/tracking-form.schema.ts:84 — no client check of the start date against a stored planned finish on a row without days (FS10, FF05)** · 🟡 low
   Evidence: BR17 removes the planned finish from the form, and `productionFormToRequest` never sends `planned_finish_date`. A row saved before the release without days (BR19) keeps its stored finish. The old form rule "finish not before start" no longer runs for planned dates. The table CHECK `purchase_tracking_productions_days_coherent` guards only rows with days.
   Risk: Purchasing moves the start date of such a row to a day after the stored finish and saves with empty days. The row then holds a finish before its start, and `days_left` and the ETA of PO Tracking read a wrong date. No data exposure and no privilege change.
   Disposition: rejected for the frontend (CODE review r1 of fe-s2). `flow.md` → "Slice S2 — Production save with days" makes the backend write `planned_finish_date` null when `production_days` is null and the request changes the dates, so no stored finish can end before an edited start. The server is the authority; the client check stays out.
   Proposed fix: (a) BE: on a save with `planned_start_date` and no `production_days`, refuse with 422 at `planned_start_date` when the stored `planned_finish_date` is before it (verify on `be-s2`); (b) FE, optional: show the stored finish as text when days are empty and block a later start with "Tanggal mulai tidak boleh setelah estimasi selesai."

## Checked, no issue

- Authorization (FS01): the routes are unchanged. `Ubah Progres` stays behind `<Can perm={TRACKING_WRITE}>` and the live `useTrackingWriteAccess` gate in the dialog. The banner needs `TRACKING_WRITE`, `TRACKING_READ` and `purchaseCapabilityPermissions(category, "read")`; keys come from `PERMISSIONS` through `tracking-access.ts` and `@erp/shared/rbac`, never a raw string. No new super-admin logic. The `Estimasi Selesai` column needs no extra key: the list route already needs the category read key. The `Cek Produksi` badge shows on the tracking detail, which needs tracking read and a category read key.
- Tokens and session (FS02, FA07): no Web Storage, token, user, or log write added.
- Transport (FS07, FS08, FD03, FA02): no new call. The save goes through the existing service and `apiFetch`.
- Env (FS05): no `VITE_*` added. Dependencies: no package change.
- Rendering (FS03): server text (`actual_start_date`, estimate, `LT belum diisi`, change lines) renders as React text. No `dangerouslySetInnerHTML`, print builder, or `href` from user data. The banner link uses fixed route params with the PO slug.
- Redirects (FS04): none added. The link `search` comes from `QueryPurchaseTrackingSchema.parse`, not from a user value.
- Errors (FS06): a 422 at `production_days` maps to the field through `productionFieldForApiPath`; other errors show `ApiClientError.message` or the form message. No stack, no `console.*`.
- Client trust and integrity (FF05, FS09, FS10, FS11, FS12, FD09): the production body holds user input only. `check_required`, `production_days` of the server, and the estimated finish are never sent as authority; the estimated finish is display text computed from the typed start and days (`productionEstimatedFinish`) and the server computes the stored finish (BR17). The wire schema is strict and `planned_finish_date` is not in the request. The existing key lifecycle of the dialog is unchanged (the production hook and the payment outcome layer). The new `onRecorded` callback runs after `result.sent`, once per confirmed save or confirmed resend, and does not touch the key. No personal data in any URL.
- Double submit: unchanged (`submitting` ref and the pending lock in the production dialog; the outcome layer in the payment dialog). The banner state is a boolean and replays are idempotent.
- Uploads and downloads: none added.

## Coverage (owasp.md)

- Idempotency: not found. The production save keeps one `idempotency_key` per mutate call as before; the payment dialog keeps one key per open (FS10, FS12). Neither flow changed.
- Race conditions: not found in the browser. A stale production save shows the existing 409 stale notice and the explicit reload. The auto-start race is a backend lock (plan N3).
- N+1 / HTTP N+1: none. The list column reads a field of the existing list row; no call per row.
- A01 Access control: UI layers present; the API is the authority (verify after merge). A02 Misconfiguration: no change. A03 Supply chain: no package change. A04 Crypto: n/a. A05 Injection: n/a (React text). A06 Insecure design: the server computes the finish, the estimate, and `check_required`; F1 notes one residual client gap. A07 Authentication: no change. A08 Integrity: no client authority fields. A09 Logging: n/a for the browser. A10 Exceptional conditions: no server internals shown.
- API1 Object level: the PO slug in the banner link comes from the loaded PO. API3 Property level: the request holds no owner, status, or computed value. API4 Consumption: days are capped 1 to 999 in the form and the contract.

## L230 table: ui.md S2 `Elements` rows and permission matrix lines

| ui.md row or line | Component (file:line) | Result |
|---|---|---|
| `Estimasi Selesai` list column, `dd/MM/yyyy`, "LT belum diisi" muted when null, tab `Terbuka` only | `po-list-table.tsx:20-25,86-90`, `po-infinite-lists.tsx` (`showEstimate={query.scope === "open"}`) | match. The item view and the mobile card list do not show the column (ui.md: document view of the tab) |
| Banner text, `Buka PO Tracking`, `Tutup`, three keys | `payment-saved-banner.tsx:21-39` | match |
| Banner rule: after a confirmed save, status `ORDERED` or `PARTIALLY_RECEIVED`, page state | `record-payment-dialog.tsx:96` (`onRecorded`), `po-detail.tsx:211,317`, `payment-saved-banner.tsx:17,26` | match |
| Banner slot beside the pending-approval `Alert` | `po-detail.tsx:211` (after the pending-approval Alert) | match |
| Item table `Produksi` cell: `Mulai <start> · <days> hari · ETA <finish>` and badge `Cek Produksi` | `tracking-items-table.tsx:26-36` | match (dates use the table's existing `dd MMM yyyy` format) |
| Auto-start note while `check_required` | `tracking-production-dialog.tsx:216-219` | match |
| `Tahap Produksi` | `tracking-production-dialog.tsx` (existing label "Tahap produksi supplier") | deviation: existing S1 label kept |
| `Mulai Produksi` | `tracking-production-dialog.tsx:242` | match |
| `Lama Produksi (hari)`, 1–999, empty allowed, errors | `tracking-production-dialog.tsx:243-251`, `tracking-form.schema.ts` (`PRODUCTION_DAYS_MESSAGE`, `PRODUCTION_DAYS_NEEDS_START_MESSAGE`) | match |
| `Estimasi Selesai` read-only text, "-" when empty | `tracking-production-dialog.tsx:253-256` | match, dash shown as "—" like the rest of the app |
| `Mulai Aktual`, `Selesai Aktual` | `tracking-production-dialog.tsx:257-258` | deviation: existing S1 labels "Mulai aktual (supplier)" and "Selesai aktual (supplier)" kept |
| `Catatan Kendala`, `Alasan Koreksi` | existing fields | deviation: existing S1 labels "Catatan kendala supplier" and "Catatan koreksi" kept |
| `Simpan` body | `productionFormToRequest` | match (no `planned_finish_date`) |
| Change history label `AUTO_START` "Produksi dimulai otomatis dari pembayaran" | `tracking-change.ts` | match |
| Permission matrix: banner, badge, save with days | `payment-saved-banner.tsx:25`, `tracking-items-table.tsx` (detail route needs tracking read), dialog `useTrackingWriteAccess` | match |
