# Forecast cleanup and Unfinalize security review

Scope: apps/api/src/modules/application/forecast/ and apps/web/src/features/forecast/, shared permission registry, and removal of Forecast History integration.

Skills: backend-security-review, frontend-security-review, rbac-permissions.

Findings: No SQL injection or missing endpoint authorization found. Unfinalize routes explicitly require forecast:unfinalize or forecast:rm:unfinalize and validate month/year using the canonical shared schemas. SQL uses parameterized tagged templates and transactions with row locks. Controllers record audit activity after success. No token persistence, unsafe redirects, untrusted HTML rendering, or client secrets were introduced. FE actions use Can and the existing authenticated apiFetch transport. Existing page read guards remain in place.

Remediation: The partially finalized FG/Others UI condition was corrected so permitted users can reopen mixed periods. Others Unfinalize now matches Finalize's active, non-deleted master scope. Additional hook tests cover success, no-op, errors and cache invalidation; RM concurrent requests reopen the record once. Forecast History routes and capture logic were removed, with a forward migration dropping only the three History tables.

Re-review: Reviewed the corrected route, controller, service, SQL, registry, UI and hook paths. Fourteen authorization/route regressions and the additional RM concurrency regression passed. Seventy focused frontend regressions passed. Backend/frontend typechecks and convention checks passed. Pre-push gates passed, including 943 frontend logic tests. No unresolved security findings remain in the reviewed scope. Browser verification was not performed.

Status: PASS
