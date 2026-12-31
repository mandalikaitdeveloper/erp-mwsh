# Frontend security review — PO tab "Ordered" lists items only

Scope: apps/web (apps/web/src/features/purchase/po, apps/web/src/app/(application)/purchase/po)
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: `bun run check:security -- --base "$(git merge-base origin/staging HEAD)" --head HEAD` → `security-quality: PASS (15 changed files, 1 security scope(s))`. Run again after the fix commit c252d3d3e (filtered empty state of the item list; it adds no call, input, or write).
Status: PASS

## Entry points reviewed: 1

Route `/purchase/po` (tab "Ordered") → `PurchaseOrderInfiniteLineList` → `usePurchaseOrderLinesInfinite` →
`poQueries.linesFeed` → `GET /purchase/po/lines` (`requireAnyPerm(...readPermissions)`, unchanged).

The change selects which existing read the page shows. It adds no route, service call, mutation, input, or permission key.

## Checked, no issue

- Authorization: the route guard `requirePurchaseOrderListCategory` and the sidebar entry are unchanged. The item table
  still gates the PO link by the read keys of the category.
- Tokens: no token, session, or server-store change.
- Storage: the change reads the existing view preference and writes no new value. The value holds `po` or `item` only.
- Integrity: no request body, authority field, or `idempotency_key` change.
- Rendering: no `dangerouslySetInnerHTML`, no new `href` from user data, no redirect change.
- Dependencies: none added.

## Coverage (owasp.md)

- Idempotency: n/a: the change adds no write.
- Race conditions: n/a: the change adds no write.
- N+1: not found: checked the loader and the page. Ordered reads one item feed and starts no document feed.
- A01 Access control / API1 / API5 / API7: not found: checked the route guard, the sidebar entry, and the lines route keys.
- A02 Misconfiguration / API8: n/a: no configuration or header change.
- A03 Supply chain: n/a: no dependency change.
- A04 Cryptography: n/a: no secret or token change.
- A05 Injection: not found: checked the diff for HTML rendering, print builders, and URL building. None changed.
- A06 Insecure design / API6: n/a: no business flow change.
- A07 Authentication / API2: n/a: no authentication change.
- A08 Data integrity: n/a: no write.
- A09 Logging and alerting: not found: the diff adds no log call.
- A10 Exceptional conditions: not found: the item list keeps its existing loading, empty, and error states.
- API3 Object properties: n/a: no response or request shape change.
- API4 Resource consumption: not found: the item feed keeps its existing paged infinite query.
- API9 Inventory: n/a: no route change.
- API10 Third-party APIs: n/a: no outbound call.
