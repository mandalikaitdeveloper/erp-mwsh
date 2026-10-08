# Outlet Data View — Frontend Security Review

Scope: apps/web
Skills: frontend-security-review, frontend-type-safety, rbac-permissions
Status: PASS
Findings: No blocking frontend security finding in the read-only view scope.
Remediation: No security remediation required. Upload invalidation deliberately
marks view cache stale without refetching for upload-only users.
Re-review: Manual auth/cache/redirect/render/token audit and working-tree
high-confidence scan completed on 2026-10-08. Consumer changes await the fixed
user checkpoint before code-quality review/commit. PASS is security scope only.

## Authorization and account/cache boundary

- Both file routes beforeLoad require the matching shared read permission;
  DataView additionally uses Can. Sidebar leaves and parent union use registered
  read/upload keys. Upload action link separately gated by upload key.
- Matching backend routes each explicitly requirePerm; client controls are UX,
  not the security boundary. No non-system role is automatically granted access.
- Query key includes account ID, kind and validated query. Null/upload-only user
  uses skipToken, preventing even manual refetch. Hook tests prove account-cache
  separation and unauthorized fetch suppression.
- Upload success invalidates only matching kind; preview/error do not trigger
  view refresh. refetchType none prevents new unauthorized grid requests. Mount,
  focus and Refresh use the authorized view factory; no cross-account key reuse.

## Credential, redirect and rendering checks

- Transport is apiFetch with existing Bearer/refresh behavior; no ad-hoc auth,
  credential persistence or new VITE variable. DataTable persistState false;
  rows, revisions and tokens are not written to browser storage.
- Redirect and Link destinations are fixed local route allowlists. Filter values
  are shared-schema-validated URL search fields, never href/redirect destinations.
  Error reset selects one of two known local view routes.
- All master/code/name values render as React text/title props. No HTML injection,
  unsafe eval or dynamic markup. Wire payload parsed through canonical response
  schema; kind and full query echo verified before use.
- retry false protects auth/rate-limit failures from repeated query loops.
  401 refresh handling stays centralized; no 429 logout behavior introduced.
- No edit or write controls on the grid. Footer/blank/zero handling does not alter
  source quantities. Shared DataTable props default false for unchanged screens.

## Evidence and limits

Follow-up after approved quality fixes: outlet/date headers grouped with colSpan;
quantity formatter uses significant digits. Neither changes auth, transport,
cache scope, token handling or untrusted-text rendering. Working-tree security
scan/evidence checks remain clean; independent frontend re-review found no new
concrete regression. Browser remains skipped.

Web gate: 1059 logic tests and type/convention/architecture checks pass. Existing
UI full baseline had four obsolete sidebar label selectors; baseline reproduction
confirmed, selector-only correction retained horizon assertions, scoped 8 pass.
Other 123 UI files remained unchanged/passing. Both builds pass. Working-tree
security scan 0 findings. Browser explicitly skipped by user, so rendered behavior
and visual security boundaries were not browser-verified. Code-quality review and
remote CI remain separate from this security result.
