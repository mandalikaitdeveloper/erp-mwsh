# RM supplier access correction

Scope: apps/api, apps/web
Skills: backend-security-review, frontend-security-review, backend-code-review, frontend-code-review, rbac-permissions
Status: PASS
Findings: RM returned linked supplier identities regardless of supplier category read permission. RM edit and import only checked the general RM write permission.
Remediation: Controllers derive supplier:read and supplier:fragrance:read from hasPerm. List/detail/write responses and CSV/print projections omit unreadable supplier associations and their prices. Supplier-name search/filter uses the same access predicate. Materials linked to FFO reject direct editing, supplier removal/replacement, bulk eligibility changes and import without fragrance read. The import queue records a server-derived boolean; the worker validates it and denies missing permission under row locks before material writes. RM update and bulk eligibility lock material rows before authorization checks. Shared can_edit is a strict optional boolean used to hide Edit and block the form; API remains the security boundary. General material editing retains its existing RM permission.
Re-review: Bounded coordinator self-review checked affected contracts, controller/service/worker call chains, parameterized SQL and FE enforcement. Existing route permissions, auth refresh, tokens, queue owner checks and input validation remain. No new credential storage, redirects or HTML injection. No independent reviewer claim.

Verification: RED leak route and FE form tests reproduced the issues. GREEN: 145 RM service/route/import cases passed before the final lock adjustment; 4 affected authorization/bulk cases then passed on final code. Shared 11 tests, FE edit form 5 tests passed. API gate and web check passed. Test DB/Redis restored. Browser testing omitted at user request.
