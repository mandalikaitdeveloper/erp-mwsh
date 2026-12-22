# Security review: fe part of the back-merge of QC Incoming and the QC special test (T12)

Date: 2026-12-22
Branch: feature/qc-back-merge-incoming-special
Plan: docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md (task T12)
Position: FE (self-review; the builder reviews its own work, so the CODE review of another model family still runs)
Diff reviewed: `git diff 50e233fcc..HEAD -- apps/web/src` (62 production files, plus tests), and the uncommitted FA05 and F002 fixes of this task.

Scope: apps/web/src/features/qc/incoming, apps/web/src/features/qc/issue, apps/web/src/features/qc/penyerahan, apps/web/src/features/qc/sampling-standard, apps/web/src/features/me/notification, apps/web/src/lib/utils/print-report.ts, apps/web/scripts/conventions/f002-baseline.ts
Skill: frontend-security-review
Findings: none (security). Two gate findings (FA05 imports, a stale F002 baseline entry) are fixed in this task; see "Gate result".
Remediation: none needed for security. G1 and G2 fixed in the T12 commit.
Re-review: the T12 commit (FA05 imports and the F002 baseline only; the security conclusion does not change). `bun run check:security` runs at branch-finish on the merge base.
Status: PASS

## Gate result

Command: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/web gate`.

- G1 (medium, FA05): 3 errors "Import goes up two folders or more" in `receive-documents.tsx:12`, `receive-form.ts:13`, `special-test-card.tsx:12`.
  Fix: use the aliases `@/features/qc/qc-format` and `@/features/qc/qc-form`. No behavior change.
- G2 (low, F002 baseline): stale entry `src/features/qc/issue/use.issue.ts#useIssueReverse`. Main replaced the hook with `useIssueReverseCommand`.
  Fix: delete the entry; `f002.test.ts` now expects 26 entries and names 8 QC wrapper hooks.
- After the fixes: gate exit 0 (600 files, 6785 tests pass).

## Entry points reviewed

Entry points reviewed: 6

| Screen or action | Component → hook → service | Backend route | Key |
|---|---|---|---|
| Terima Fisik (receive with a quantity difference, internal batch) | `incoming-receive-dialog.tsx` → receive command hook → `incomingService.receive` | `POST /qc/incoming/:slug/receive` | `qc:incoming:receive` |
| Internal batch suggestion | receive form → `incomingQueries.internalBatchSuggestion` → `incomingService.internalBatchSuggestion` | `GET /qc/incoming/:slug/internal-batch-suggestion` (`incoming.route.ts:78`) | `qc:incoming:receive`, plus the PO category read key in the service |
| Supplier batch edit | supplier batch dialog → `SupplierBatchCommand` → `incomingService.updateSupplierBatches` | existing route | unchanged |
| Cek Kualitas with a special test | `special-test-card.tsx`, decision form → `useIncomingDecisionForm` → `incomingDecisionService.decide` | existing decision route | unchanged |
| Set the Default Uji Khusus | `sampling-standard-actions.tsx` (`<Can perm={publish}>`) → command hook → `service.setSpecialDefault` | `POST /qc/sampling-standards/:slug/set-special-default` (`sampling-standard.route.ts:119`) | `qc:sampling-standard:publish` |
| Issue reverse | issue detail → `useIssueReverseCommand` → `issueService.reverse` | existing reverse route | unchanged |
| Notification bell and list | `notification-bell.tsx:21` (`has(PERMISSIONS.purchase.trackingRead)`) → notification hooks | `me/notification` (S01 self-service, `notification.route.ts:11`) | none on the route; the service filters by `required_keys` |

## Checklist

### 1. Authorization (FS01)
- No new route file and no sidebar change in the diff. The existing screens keep their `beforeLoad` guards and sidebar `perm` values.
- The new write control "Default Uji Khusus" sits in `<Can perm={publish}>`. The backend route uses the same key, `samplingStandardPublish`.
- The bell is UX only. The API filters each notification by its `required_keys` (BR32).
- All keys come from `PERMISSIONS`. No raw key string. No inline super-admin logic.

### 2. Tokens and session (FS02, FA07)
- Added production lines hold no `sessionStorage`, `window.location`, or `import.meta.env` use.
- `localStorage` appears only in tests and in the existing list order key `qc-incoming-list-order` (UI state, no token).

### 3. Transport and auth errors (FS07, FS08, FD03)
- Every call stays in `*.service.ts` through `apiFetch`. No new `fetch` and no new `Authorization` header.

### 4. Env and bundle (FS05)
- No new `VITE_*` value.

### 5. Rendering untrusted content (FS03)
- No `dangerouslySetInnerHTML`, `eval`, or `new Function`.
- The print builders (`arrival-print.ts`, `ba-hold-print.ts`, `lot-document.ts`, `quality-report-print.ts`, `penyerahan-print.ts`) build plain strings.
  `renderDocumentPrintHtml` escapes every field, cell, title, caption, and photo `src` (`print-report.ts:378-440`).
- The new `keepSpaces` class names are fixed literals (`print-report.ts:416-419`), not user data.
- The notification list builds text only. It builds no `href` from notification data.

### 6. Redirects (FS04)
- No new `navigate(` or redirect from a search parameter.

### 7. Errors (FS06)
- No `console.*` in production lines. No `error.stack` render.

### 8. Client trust and integrity (FF05, FS09–FS12)
- Receive, supplier batch, decision, set special default, and issue reverse send the `idempotency_key` from the command layer.
  The tests prove a resend keeps the key and payload, and a changed payload gets a new key (`incoming-receive-dialog.test.tsx`, issue reverse tests).
- The receive body leaves out `notes` (main's contract). The client sends no status, total, or owner as an authority.
- URLs hold slugs and `received_on` only. No personal data in a URL.

### 9. Uploads and downloads
- The receive document upload keeps the existing service with `formData`. The backend limits size and type.

### 10. Dependencies
- No package change.

## Coverage (owasp.md)

- Broken access control: checked; UI gates match the backend keys; the bell is UX only.
- Injection and XSS: checked; print HTML escapes every value; no raw HTML render.
- Idempotency: checked; one key per dialog open, kept while the outcome is uncertain (FS10, FS12).
- Race conditions: backend owns them; the client sends `expected_version` on each write.
- N+1 (HTTP): no API call per row; the bell reads one list.
- Sensitive data exposure: no token or personal data in storage or URLs.
- Security misconfiguration: no env or header change.
