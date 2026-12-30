# Frontend security review — purchase order history

Scope: apps/web/src/features/purchase/po, apps/web/src/components/ui/sheet.tsx, apps/web/src/test/purchase/po
Skill: frontend-security-review
Findings: None.
Remediation: None needed.
Re-review: The denied-page test hides cached records. Chromium kept the unsaved draft on Back and still requested confirmation on cancel. security-quality: PASS (99 changed files, 1 security scope(s))
Status: PASS

## Entry points

- The PO detail route checks read capability. The saved draft editor mounts the same read-only history on request.
- PoHistorySection uses usePurchaseOrderHistory, poQueries.history and po.service.history. Only the existing slug, page and take reach the history service.
- The GET guard in history.route.ts checks fragranceRead, importRead or localRead. The service enforces the category for the requested order.
- PurchaseOrderTimeline reads the detail response. The route in po.route.ts checks PO read permissions.
- The optional Sheet close label uses text. Existing callers retain their original label.

### Coverage (owasp.md)

- Idempotency — All controls in the history use non-submit buttons. The session issues no PO commands.
- Race conditions — The pager disables navigation during a fetch. A failed next page keeps the current page available for retry.
- N+1 — Opening the sheet reuses the first page. Tests confirm two requests for two pages, including repeat visits.
- A01 Access control / API1 / API5 / API7 — Read permissions stay server-side. A 401, 403 or 404 hides cached history.
- A02 Misconfiguration / API8 — No environment or deployment changes.
- A03 Supply chain — No package changes.
- A04 Cryptography — No credential, token or key changes.
- A05 Injection — React escapes names, reasons, item labels and values. No new HTML sinks, redirects or print builders.
- A06 Insecure design / API6 — The sheet adds an entry at the same URL. A different order or edit mode still triggers the dirty guard.
- A07 Authentication / API2 — The API client retains the existing session and retry behavior.
- A08 Data integrity — Display formatting leaves ordered quantities, prices, versions and the cached timeline unchanged.
- A09 Logging and alerting — No new logs, browser storage or history content in URLs.
- A10 Exceptional conditions — The UI shows generic errors and supports retry. Tests cover denied access, unavailable pages and empty responses.
- API3 Object properties — The UI reads existing DTOs. The page handler receives no new authority fields.
- API4 Resource consumption — The UI renders up to three recent entries and one archive page. The history subscription cleans up on unmount.
- API9 Inventory — No new endpoints.
- API10 Third-party APIs — No new integrations, uploads or downloads.
