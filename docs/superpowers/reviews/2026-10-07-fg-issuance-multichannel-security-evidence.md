# FG Issuance Multi-channel Security Evidence

Scope: apps/api apps/web
Skills: backend-security-review, frontend-security-review
Status: PASS
Findings: Three spec-compliance gaps were found before security/quality review:
present corrupt job results omitted silently, fresh single results omitted
available counts, and actual >10 MB upload returned 400 instead of approved413.
All corrected with targeted RED/GREEN tests. No remaining security findings in
the changed scope; no credentials, raw HTML, unsafe redirects or public secrets.
Remediation: Owner-checked corrupt results return safe INVALID_IMPORT_RESULT;
single result preserves provided counts; GetUploadedFile(c,413) enforces413 at
the actual file boundary. Public Queue.toKey replaces protected test access.
Re-review: Independent backend_review inspected all corrections and relevant
tests, then passed spec compliance, backend-security-review and code quality.
Independent contract_review passed FE spec compliance, frontend-security-review
and code quality. Reviews read actual changes, not implementer claims.

Base: 295e8d9d. Shared contract handoff: b1b7de9a. Consumers remain uncommitted
until final gates. User approved both security/code review tracks at 21:41 WIB.
This evidence records
manual scoped review, not a final scanner/build/CI or deployment claim.

## Backend

- All four import routes retain inventory:fg-issuance:import, parent PASETO and
  active-account checks. Request UUID/body validation and multipart/MIME/file
  limits remain at the boundary. Existing import permission is the authorized
  module-specific policy; generic CRUD permission substitutions are out of scope.
- Redis preview/job ownership is checked before exposure. Malformed caches,
  results and worker jobs cannot be consumed as valid legacy data. Errors expose
  stable codes, not raw result contents, credentials or worker stack traces.
- Wide channel headers resolve against active master data; ALL, duplicates,
  unknown/ambiguous/inactive channels and structural failures are rejected.
  Int32 quantities and source/expanded limits prevent invalid DB writes or
  unbounded preview expansion. Master reads are batched.
- Worker/bulk SQL is parameterized with fixed identifiers, 500-entry chunk
  transactions and atomic locked_at conflict guard. Pair identity, retries,
  blank/zero/omitted/period behavior and real lock race are regression-tested.
- Execute missing/expired/foreign cache consistently returns400; GET foreign
  preview/job returns404. Neither discloses another actor's data.

## Frontend

- apiFetch remains the shared auth/SSR/error boundary. Response data is parsed
  by canonical shared schemas. Multi execution omits hidden channel defaults.
- React text renders CSV/master/error strings. No raw HTML, token persistence,
  redirects or new VITE secret configuration introduced.
- Existing route guard/import permission remains. Shared DTOs, typed mutations,
  API errors and terminal polling/cache invalidation satisfy relevant SOP rules.
- Browser explicitly declined; live rendered behavior remains unverified.

## Evidence

- Shared gate: 521 pass, check/typecheck PASS (root command).
- FE targeted: 38 pass, 3 files (frontend_impl runner); root affected check PASS.
- BE targeted after repairs: 44 pass, 4 files (backend_impl runner), correct RED
  failures observed before fixes. Runner exited and resource lease released.
- Root API typecheck initially detected protected test method use; code now uses
  public Queue.toKey. Fresh final API typecheck/full2813/conventions/build PASS;
  FE check/logic956/UI862/build PASS; source/evidence scanner26 files PASS.
- Optional coverage suggestions (not security findings): partial-warning UI
  assertion and blank-only inactive-channel worker fixture. Existing code and
  execute tests cover the relevant logic; no speculative tests added.
