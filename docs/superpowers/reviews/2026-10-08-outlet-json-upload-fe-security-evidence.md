# Outlet JSON Upload — Frontend security review

Scope: apps/web
Skills: frontend-security-review, rbac-permissions, frontend-type-safety
Status: PASS
Findings: No blocking frontend security finding in the reviewed working-tree scope.
Remediation: No security remediation required. New routes enforce kind-specific
upload permission, write UI uses Can, and each sidebar entry uses the same key.
Re-review: Reviewed the final frontend source after generating both routes with
the existing TanStack Start footer retained. The kind-specific backend route
builder also explicitly declares requirePerm on POST preview, GET preview and
POST execute; backend security verification remains OpenCode's responsibility.

## Reviewed boundaries

- `apps/web/src/features/outlet/upload/`: functional apiFetch service, shared
  response parsing and expected kind/session checks, query factory, mutations,
  reducer/state, shared upload/preview/invalid/result UI.
- `apps/web/src/app/(application)/outlet/{sales,bardat}/upload.tsx`: beforeLoad.
- Sidebar changes: new upload links independently permission gated; existing
  master Outlet permission remains unchanged.
- Generated `routeTree.gen.ts`: two routes; Start SSR registration preserved.

No new auth/token persistence, local/session storage of payloads, user-controlled
redirect, HTML injection, public file URL or client environment secret. Filenames,
codes and invalid reasons use escaped React text. Invalid DataTable persistence is
disabled. Multipart goes through existing Bearer/refresh apiFetch without manually
setting content-type. UI size/extension checks do not replace backend validation.

Requests do not automatically retry errors or commits. Undefined session uses
skipToken. Save checks current expiry at action time, mutex-ref blocks simultaneous
clicks, session404/409 requires preview again, and successful execute removes only
its session preview query. Type/session responses from another upload are rejected.

## Evidence and limitations

- Shared contract commit `611724ab`; fresh 11 shared upload tests and shared check
  passed. Existing schema/migration diff empty; no raw-data model is required.
- Frontend focused tests: 4 files /24 tests passed, including errors/expiry/
  response correlation, stale callbacks, concurrent save and cache isolation.
- FE conventions:0 error/0 warn. FE typecheck passed.
- Repository security scanner invoked on all13 changed/new FE production files:
  no findings. This scoped scan does not claim the backend or whole branch passed.
- Reviewed source SHA-256 fingerprint:
  `ab9d574853d866d38142a41ed49e266525c10c1325ff3b46a5ebfa4edb898ce5`.
  Production build normalized generated route-tree whitespace; no business source
  changed. Scoped security scan and evidence validator were rerun successfully.
- Browser verification was asked; no explicit yes received. Skipped under
  frontend-testing, and UI/E2E acceptance is not claimed.
- User approved security checkpoint with "continue". Final FE gate passed
  (989 logic tests,9 architecture tests, conventions/typecheck); UI suite862 tests
  passed and production build passed. FE code-quality review is recorded separately.

Security go-ahead received before the final verification layer. No production
deployment or VPS data change occurred.
