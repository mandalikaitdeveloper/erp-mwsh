# Outlet Sales Safety Stock UIT

Browser status: skipped, explicitly declined by user. Checklist only, not executed.
Automated API/logic evidence lives in the Safety Stock review and request-budget report.

| Case | Expected URL/request/render proof | Status |
| --- | --- | --- |
| Read permission | Sales reader sees page; upload-only/BARDAT-only denied | Skipped |
| Detail | Selected month/year, service level and filters match request and outlet × FG rows | Skipped |
| Summary | Summary request and FG totals agree with detail aggregation | Skipped |
| Navigation | Filters, Reset, reload/back/forward match URL and rendered input values | Skipped |
| Source | Missing months, explicit zero, incomplete weeks and future periods remain distinguishable | Skipped |
| Refresh | Atomic upload replacement yields new data after refresh | Skipped |
| Error | Corrupt file yields sanitized message; no server path/token/stack | Skipped |
| Rate limit | Combined detail/summary exceeds 30/minute → 429; no retry loop, later recovery | Skipped |
| Accessibility | Keyboard focus, narrow viewport scrolling, labels and contrast readable | Skipped |

Use existing agreed fixtures and authorized account. Record URL, request/status,
response and rendered quantities; screenshots/console errors without credentials.
Do not mutate shared fixtures or start browser/server without scope authorization.
