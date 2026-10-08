# Forecast selection toolbar and recommendation defaults

Scope: apps/web
Skills: frontend-security-review, frontend-code-review
Status: PASS
Findings: No blocking security finding in the bounded self-review.
Remediation: Selected CSV/print actions reuse existing report transport and are composed into the existing FG/RM selection panels, with one clear action. Off-page selections remain available for reports; loaded-row planning actions are disabled without loaded targets. Recommendation defaults use the existing backend latest-sales descending order, with loader/hook/navigation agreement. Sidebar label changes retain route URLs and permission keys.
Re-review: Coordinator self-review checked the affected route, hooks, query defaults, toolbar composition and sidebar diff. Existing route guard and Can permissions remain. No new credentials, redirects to untrusted URLs, HTML injection, storage or API contract. Scoped regressions and frontend checks cover the change; browser testing remains omitted at user request.
