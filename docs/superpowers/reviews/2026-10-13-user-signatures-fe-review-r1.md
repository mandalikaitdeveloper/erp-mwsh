# User Signatures — FE Review, Round 1 (Codex cross-review)

- Reviewed commit: `cfd4b90f` (FE track `3b0703f7`..`06f85a6f`)
- Reviewer: Codex CLI, read-only (pasted reply). Builder: OpenCode (FE implementation); fixes: Claude Code (cc/claude-opus-5-5)
- Skills applied by reviewer: frontend-code-review, frontend-security-review, frontend-type-safety

## Verdict

REVISE. The shared contract, transport, and card fetch isolation follow the spec. Two findings are medium and one is low.

## Findings

### FE1 — medium
- Path: `apps/web/src/features/me/signature/components/signature-card.tsx:120`
- Evidence: `onConfirm` returns `deleteSignature.mutateAsync()`. When DELETE fails, that promise rejects even though the mutation's `onError` already shows the message. `ConfirmDialog.handleConfirm` has only `try/finally`, so the rejection escapes the async click handler unhandled.
- Fix proposed: handle the rejection in the confirm flow, keep the dialog open on failure, and avoid a duplicate notification. Add a regression test for failed DELETE covering: the message shows, pending ends, the dialog stays open, and no unhandled rejection occurs.
- Disposition: **FIXED** in `c605a652`.
  - Root cause is in `apps/web/src/components/ui/dialog/dialog.confirm.tsx`. Its `onConfirm` contract accepts a Promise but never handles rejection.
  - A local fix in the card cannot work. The dialog's `open` state is internal and closes on resolve, so the card can only keep it open by rejecting.
  - `handleConfirm` now has a `catch` that leaves the dialog open. The caller's mutation `onError` remains the only notifier, so no duplicate is shown.
  - The rbac division and position `mutateAsync` confirms benefit the same way.
  - TDD: `src/test/me/signature/signature-card.test.tsx` covers a failed DELETE: `errorAtom` shows the message, the dialog stays open, the confirm button is re-enabled, and the `unhandledRejection` spy is not called.
    - RED: `unhandled` called once with `ApiClientError`.
    - GREEN: 1 pass.

### FE2 — medium
- Path: `docs/superpowers/plans/2026-10-13-user-signatures.md` (Evidence Log, Tasks 6–9)
- Evidence: the Evidence Log records only Tasks 0–5. Missing:
  - FE test and gate results on the implementation commit
  - browser evidence, or a recorded decision to skip it
  - `frontend-security-evidence.md`
  - tests for failed mutations and for image recovery after a failed refetch
- Fix proposed: record those results, add the failure-path tests, record browser evidence or a skip decision, and add the FE security evidence after the review closes.
- Disposition: **PARTIALLY FIXED**.
  - **Fixed in `c605a652`.** New tests in `use.signature.test.tsx`:
    - upload failure and delete failure: `errorAtom` is set, no notification is shown, no invalidation happens, and pending ends.
    - image recovery: image error, then the refetch fails, so the query is in the error state; a manual reset plus refetch recovers.
    - These are characterization tests and passed on first correct run. My first draft failed only on wrong assumptions in the test itself (default `notificationAtom` value, reading `result.current` before re-render).
  - **Recorded.** Fresh gates on `c605a652` are in the plan's Evidence Log.
  - **Open.**
    - Browser evidence for `/me` was not performed: this session has no browser tool, and the flow needs API, test DB, and S3 running.
    - `…-fe-security-evidence.md` is deferred until Codex round 2 closes this review, so `Status: PASS` is not written ahead of the re-review.

### FE3 — low
- Path: `apps/web/src/features/me/signature/use.signature.ts:53`
- Evidence: the `refetch` callback is typed `() => unknown` although its result is deliberately ignored (frontend-type-safety F006).
- Disposition: **FIXED** in `c605a652`: the callback is now `() => void`, and the web typecheck exits 0.

## Coverage (reviewer)

- All signature service, query, hook, and card files
- `MeProfilePage` integration and both FE test files
- the `/me` loader, the global query retry, login/logout cache cleanup, and `ConfirmDialog`
- No token persistence, unvalidated redirect, HTML injection, or new secret found. The missing RBAC follows D2.

## Limitations (reviewer)

- Read-only: the reviewer did not run tests or gates and did not open a browser.
- Not verified: responsive layout, keyboard/focus, and the upload → replace → delete flow.
- The BE scope and the PO changes were not re-reviewed.
