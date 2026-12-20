# Security review: QC prints in the layout of the QC paper forms (Fast security check)

Date: 2026-12-19
Branch: feature/qc-receiving-final-decision-rh
Plan: docs/plans/2026-12-19-qc-print-form-templates.md (T1, T2)
Position: FE (self-review; Fast tier, flow §2.1)
Diff reviewed: a105583ec..ae5c1e508 (T1 bc5465e6c, T2 e4483a665, FD05 fix ae5c1e508)

Scope: apps/web/src/lib/utils/print-report.ts, apps/web/src/features/qc/incoming, apps/web/src/features/qc/penyerahan, apps/web/src/features/qc/qc-format.ts
Skill: frontend-security-review
Findings:
1. apps/web/src/features/qc/incoming/use.ba-hold-print.ts:17 — one API call per photo of the BA (FD06, HTTP N+1). Medium. A BA has at most
   `QC_DECISION_MAX_PHOTOS` (30) photos. The global rate limit in production is 100 requests per 15 s per identity, with a 300 s block
   (`apps/api/src/app.ts:97-108`). Several BAs with many photos printed in a row can block the user from the whole ERP for 5 minutes.
Remediation:
1. Rejected for this Fast change with evidence: the calls are bounded (30 per BA), parallel, and start only on a user click. The user
   accepted the risk on 2026-12-19 (answer "Terima dulu" at the security stop). The fix is a batch endpoint for the photo links of one
   decision. It goes into the next Standard change of the BA (number format and required photo), which changes the backend anyway.
Re-review: `bun run check:security -- --base 3a20e5205 --head HEAD` → `security-quality: PASS (599 changed files, 2 security scope(s))`.
Status: PASS

## Entry points reviewed

Entry points reviewed: 4

| Screen | Component → hook → service | Backend route | Keys |
|---|---|---|---|
| Incoming detail, "Cetak Penerimaan Barang" (new) | `ArrivalPrintButton` → `useActionLotPrint` → none (the detail that the page already holds) | none new | `qc:incoming:read` + PO category `read` (`useCanPrintLot`) |
| "Unduh BA" (lot menu, Hold step, Cek Kualitas dialog) | `LotDocumentsMenu`, `HoldBaButton`, `IncomingDecisionDialog` → `useBaHoldRender` → `defectPhotoLink` | `GET /qc/incoming/:slug/defect-photos/:photoSlug` | route `requirePerm(qc:incoming:read)`; the service checks the PO category `read` key and the photo owner (S05, AB12) |
| Penyerahan, "Unduh BA" | `useActionBaPrint` → `useBaHoldRender` → same | same | same |
| Penyerahan print | `penyerahan-actions.tsx` → `renderPenyerahanPrint` | none new | unchanged |

## Checklist

### 1. Authorization (FS01)

- The new button shows only with `PERMISSIONS.qc.incomingRead` and the PO category `read` key, the keys of every lot document.
  UI test `incoming-detail.test.tsx` → "has no print without read key 0/1".
- The photo links come from the existing route with `requirePerm` (`incoming.decision.route.ts:27-32`). No new route, sidebar entry,
  or super-admin bypass.

### 2. Tokens and session (FS02, FA07)

- No token handling changed. The photo link query is scoped by `useAuthScope` and has `gcTime: 0`, so no link is kept
  (`use.ba-hold-print.test.tsx` → "keeps none").

### 3. Transport and auth errors (FS07, FS08, FD03)

- The photo link goes through `incomingDecisionService.defectPhotoLink` → `apiFetch` (FA02). A failed link throws; `useActionLotPrint`
  shows the backend message or a generic Indonesian one. No print without its photos.

### 4. Env and bundle (FS05)

- No `VITE_*` value added.

### 5. Rendering untrusted content (FS03)

- Every new value in `renderDocumentPrintHtml` passes `escapeHtml`: `intro`, `statement`, block titles and lines, photo captions,
  `alt`, and `src`. Tests: `print-report.test.ts` → "intro, blocks, photos, and statement print … escaped", `arrival-print.test.ts` → FS03.
- A photo `src` prints only when it starts with `http:` or `https:` (`isPrintableImage`); otherwise an empty paste box prints
  (`print-report.test.ts` → "an unsafe photo address prints none"). The service already refuses an unsafe link (`isSafeFileUrl`).
- The signed photo address is in the print HTML only. It ends after a few minutes and goes only to the noopener print host (L057).

### 6. Redirects (FS04)

- No redirect added.

### 7. Errors (FS06)

- No `console.*` and no stack in the UI.

### 8. Client trust and integrity (FF05, FS09–FS12)

- No mutation added; the prints only read. No personal data in a URL or a query key (the key holds the Incoming and photo slugs).

### 9. Uploads and downloads

- No upload changed.

### 10. Dependencies

- No package changed; `check:audit` is not required.

## Coverage (owasp.md)

- Access control: existing route keys; button gate tested.
- Injection / XSS: every print value escaped; image `src` scheme checked.
- Idempotency: n/a (no write).
- Race conditions: n/a (no write).
- N+1: HTTP N+1 of the photo links, finding 1 (bounded at 30, accepted by the user, batch endpoint planned).
- Sensitive data: short-lived signed photo links only in the print tab.
