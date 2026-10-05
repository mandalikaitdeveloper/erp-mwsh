# Forecast stock allocation and configurable report security review

Scope: apps/api/src/modules/application/forecast, apps/web/src/features/forecast, apps/web/src/components/ui/table, packages/shared/src/forecast; complete pending changes and branch integration against origin/main.
Findings: No unresolved security findings. Applied backend-security-review and frontend-security-review. Report columns are bounded to 500 characters, allowlisted and unique; action/select fields cannot enter the CSV projection. Export retains explicit forecast:read middleware and canonical query validation. HTML names/values remain escaped. No new credentials, redirects, uploads, raw SQL, permission keys or DB mutation in reporting.
Remediation: Historical Percentage projection uses base gross before stock allocation, including finalized rows; MODEL retains stored override demand. Others displays allocated final values. Print and selected CSV use a shared typed projection, while the existing CSV format remains available when selection is omitted. CSV keeps BOM, CRLF, RFC 4180 escaping and the existing pre-render row cap. Table callback reads rendered columns after hide/order/pin changes; persisted input retains existing guards.
Re-review: Inspected final report mapping, schema boundary, service/controller/route authorization, HTML escaping, CSV data and table notifications. Real route tests cover 200/401/403 and invalid selections (422); service tests parse selected and detailed CSV. Manual backend/frontend code reviews found no unresolved issues in the remediation. Prior seed changes remain bounded to fixtures and were covered by the full Forecast suite. Browser and Excel visual verification were not performed; user explicitly declined browser, and no merge is being performed.
Status: PASS

Execution: inherited FULL mode, branch feature/forecast-percentages. No migration
or permission change. User authorized all uncommitted work and PR to main.
Verification counts and logs are recorded in the stock-allocation code-review
report alongside this evidence.
