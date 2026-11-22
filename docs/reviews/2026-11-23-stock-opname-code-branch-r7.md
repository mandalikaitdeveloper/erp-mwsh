# Stock opname — CODE review whole branch r7

- Reviewed commit: `16a2fc2ef` (route error retry, QA finding Q8)
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`
- Scope: the fix delta after the loop closed at r6; RED evidence saved before the fix

## Reply

Verdict: REVISE
Summary: [Certain] `DefaultRouteError` correctly uses `router.invalidate()`, preserves 403 handling, and leaves the not-found path unchanged. One route-specific retry still passes only the boundary reset for 404 errors.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/warehouse/transfer/components/transfer-route-error.tsx:13
  evidence: The 404 branch passes `reset` directly to `RouteError`. Since 404 is not forbidden, `RouteError` shows “Coba Lagi,” but that action only resets the boundary. Transfer detail routes use this component with a loader, for example `apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx:11-13`. This leaves the failed loader in place, matching the L250 defect.
  fix: For the 404 branch, pass a reset callback that calls `router.invalidate()`. Keep the 403 branch without a retry button.

Coverage: `delta.diff:1-131`; `apps/web/src/components/route-error.tsx:1-63`; `apps/web/src/router.tsx:1-59`; `apps/web/src/test/components/route-error.test.tsx:1-36` (from diff); `apps/web/src/app/(application)/warehouse/transfer/$slug/index.tsx:1-23`; `apps/web/src/features/warehouse/transfer/components/transfer-route-error.tsx:1-30`; `apps/web/src/features/outlet/view/components/index.tsx:297-323`; `apps/web/src/features/outlet/safety-stock/components/pending.tsx:1-40`; `apps/web/src/app/(application)/outlet/sales/safety-stock.tsx:1-18`; route error-component references under `apps/web/src/app`; frontend rule catalog; design rules; lesson template; Router package version and type export.

Limitations: I did not run tests, typecheck, or gates, as requested. The supplied live check confirms the default retry sends a new request and renders the list.

## Disposition

- F1 (medium): accepted. The 404 branch of `TransferRouteError` now uses the shared retry (`resetQueries`, then `router.invalidate()`). Fixed in `222f9b9f9` with test `transfer-route-error.test.tsx`; RED before the fix.
