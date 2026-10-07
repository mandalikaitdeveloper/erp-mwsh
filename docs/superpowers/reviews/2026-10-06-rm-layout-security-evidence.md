# RM layout and mode read compatibility — security review

Scope: apps/api and apps/web
Skills: backend-security-review, frontend-security-review, rbac-permissions
Findings: No security defect in final scoped diff. User explicitly authorized global-settings GET to accept forecast:rm:read. Authentication remains mandatory; tokens without either read permission still receive 403. Settings PUT and FG groups retain existing gates. Non-system RM-only actor regression proves read 200, write/group read 403. Navigation validates shared query values; page redirects preserve only existing validated search. No raw HTML or credentials. Bulk mutations retain adjust permission and eligible selection. Sidebar skips global requests without RM permission.
Remediation: Add explicit requireAnyPerm on global-settings GET to support authorized RM mode consumption; no mutation or unrelated read permission expansion.
Re-review: Final backend route and frontend navigation/control diff reviewed with scoped route and UI regressions; authenticated dev RM-only GET 200 and FG groups 403 verified.
Status: PASS
