# Security Review — Back-merge main #1087 and #1088 into staging (api and web)

Scope: apps/api/src/modules/application/qc/incoming/incoming.receive.service.ts, apps/web/src/features/qc/incoming/components/count-columns.tsx, apps/web/src/features/qc/incoming/components/count-lot-dialog.tsx, apps/web/src/features/qc/incoming/components/incoming-batch-part.tsx, apps/web/src/features/qc/incoming/components/incoming-decision-actions.tsx, apps/web/src/features/qc/incoming/components/incoming-decision-dialog.tsx, apps/web/src/features/qc/incoming/components/incoming-detail.tsx, apps/web/src/features/qc/incoming/components/incoming-final-dialog.tsx, apps/web/src/features/qc/incoming/components/lot-check-view.tsx, apps/web/src/features/qc/incoming/components/receive-documents.tsx, apps/web/src/features/qc/incoming/components/supplier-batch-alert.tsx, apps/web/src/features/qc/incoming/incoming-count-form.schema.ts, apps/web/src/features/qc/incoming/incoming-count-forms.ts, apps/web/src/features/qc/incoming/incoming-forms.ts
Skill: backend-security-review, frontend-security-review
Findings: none
Remediation: none needed
Re-review: bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD
Status: PASS

## Backend Security Review — receive service (apps/api)

The merge adds no route, no permission key, no migration, no `@erp/shared` field, and no queue. The only production change under `apps/api` is one rule in `receive`:
the active `DELIVERY_NOTE` file count is now checked with and without the mark "Tidak ada nomor SJ" (BR24, BR66).
- The check runs inside the existing transaction, after the Incoming lock. It is a `count` through Prisma with fixed values. No raw SQL, no interpolation (S10, D12).
- The change makes the rule stricter. It refuses a receive that main allowed. It opens no path to skip a document (integrity, API6).
- The refusal is the existing `QC_SJ_REQUIRED` 400 at `sj_files`, with a fixed message. No stack, no internal value leaves the API (S12).
- Route gates stay: `qc:incoming:receive`, the PO category check, `validate("json")`, and the body limit. Tests for 401, 403, and the main errors pass.

### Coverage (owasp.md)
- Idempotency: not found — the replay key and the stored result are untouched; the receive replay tests pass.
- Race conditions: not found — the Incoming lock still comes first; the number race tests of the marked receive pass.
- N+1: not found — one `count` per receive, not per row.
- A01 Access control / API1 / API5: not found — no guard changed.
- A03 Supply chain: n/a — no dependency change.
- A05 Injection: not found — no SQL or shell input added.
- API3 Object properties: not found — no request or response field added.
- API4 Resource consumption: not found — file limits are unchanged.
- Other lines: n/a — no config, auth flow, or third-party call changed.

## Frontend Security Review — QC incoming (apps/web)

Entry points reviewed: 5.
- `SupplierBatchAlert` → `IncomingDecisionDialogs` (`onEditBatch`) → `useIncomingBatchPart`: closes a dialog and opens "Ubah Terima Fisik". It sends no request itself.
- `CountLotDialog` and `count-columns.tsx` → `recordCounts` → `POST /api/app/qc/incoming/:slug/counts`: the form field is now "Isi Aktual per Box" (`content_qty`).
- `receive-documents.tsx` and `incoming-forms.ts` → `receive` → `POST /api/app/qc/incoming/:slug/receive`: the Surat Jalan file is required with the mark.
- `lot-check-view.tsx`: reads a stored count and shows the difference of the lot.
- `useBatchEditable`: UX gate only; the backend keeps `requirePerm` (F-rule: `<Can>` is UX).

No findings.
- Access control: no guard, route permission, or `<Can>` key changed. The alert button shows only when the user holds the receive keys (BR46), and the backend decides.
- Client trust: totals, differences, and the lot difference are shown from the server response or computed for display. The request carries the typed content per box, and the server recomputes every total (BR72).
- Idempotency: the key lifecycle of the count and receive dialogs is untouched. An uncertain save of another write keeps "Ubah Terima Fisik" closed (one unknown save at a time).
- XSS: no `dangerouslySetInnerHTML`, no HTML string, no URL built from user input. File names print as React text.
- Storage and tokens: none read or written. No `VITE_` variable added.
- Uploads: the file area keeps the same MIME, count, and size checks (`validateArrivalFile`).
- Errors: the server message maps to a field or a notice; no stack or raw payload shows.
- Dependencies: none added.
