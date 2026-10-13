# User Signatures — frontend security evidence

Scope: apps/web/src/features/me/{components/index.tsx,signature/**}, apps/web/src/components/ui/dialog/dialog.confirm.tsx
Skills: frontend-security-review (security checklist), frontend-code-review and frontend-type-safety (code/testing review, reported separately below).
Spec: docs/superpowers/specs/2026-10-13-user-signatures-design.md (D2: self-service, no RBAC). Plan: docs/superpowers/plans/2026-10-13-user-signatures.md.
Review reports: 2026-10-13-user-signatures-fe-review-r1.md (Codex r1 of `cfd4b90f`, REVISE); Codex r2 of `0bad3327` (REVISE, documentation findings only — FE2, FE4).
Supersedes the earlier version of this file (`dd49e0b5`), which claimed a CLEAN/APPROVED review of `06f85a6f` and did not record FE1–FE3.

Findings:
- Security checklist (frontend-security-review, Codex r1 and r2): no security finding.
  - No token or presigned URL persisted to localStorage, sessionStorage or IndexedDB; the URL lives only in the React Query cache (`staleTime` 30 min, below the 60-min presign TTL).
  - `<img src={signature.url}>` renders only the string parsed by `ResponseSignatureSchema`; no `dangerouslySetInnerHTML`, no HTML injection.
  - No redirect or navigation from user input; no new `VITE_*` variable or secret.
  - No RBAC gate by design (D2); the API scopes every call to the logged-in account.
  - Client MIME (PNG/JPEG/WebP) and 2 MB checks are UX only; the API re-validates (magic bytes, size, `bodyLimit`).
- Code/testing review (not security findings):
  - FE1 (medium): a failed DELETE rejected out of `ConfirmDialog.handleConfirm` (try/finally only) as an unhandled rejection.
  - FE2 (medium): FE test/gate/browser evidence missing from the Evidence Log; failed-mutation and failed-refetch recovery untested.
  - FE3 (low): `useSignatureImageRetry` typed `refetch` as `() => unknown` (F006).
  - FE4 (medium, r2): this artifact misreported the review history.

Remediation:
- FE1: FIXED in `c605a652` — `ConfirmDialog.handleConfirm` catches the rejection and keeps the dialog open; the mutation `onError` stays the single notifier. Regression `src/test/me/signature/signature-card.test.tsx`: RED (`unhandledRejection` spy called once with `ApiClientError`) → GREEN.
- FE3: FIXED in `c605a652` — `refetch: () => void`.
- FE2 tests: FIXED in `c605a652` — failed upload/delete (error shown, no notification, no invalidation, pending ends) and image recovery after a failed refetch in `use.signature.test.tsx`.
- FE2 browser evidence: OPEN — see the plan's Evidence Log row "9 browser". Not part of the security checklist.
- FE4: FIXED by this rewrite.

Re-review:
- Codex r2 of `0bad3327`: FE1 and FE3 resolved, failure-path tests and gate results accepted, no new code bug. Remaining REVISE items are FE2 (browser evidence / acceptance mapping) and FE4 (this file).
- Fresh runs on the current FE code (no `apps/` or `packages/` change since `c605a652`): `bun run test:logic` (apps/web) exit 0, 171 files / 1197 pass; `bun run test:ui` exit 0, 137 files / 994 pass; `bun run gate` (apps/web) exit 0 on `c605a652`.
- Security checklist result is unaffected by FE1–FE4: none of them is a security defect.
Status: PASS
