# Frontend Security Review — revert of PR #1247 on main

Scope: apps/web/src/features/purchase/po/ (po-view-mode, components/index, po-infinite-lists, po-list-card, po-list-table), apps/web/src/app/(application)/purchase/po/index.tsx
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: not needed; no finding
Status: PASS

## Checked

- The change is `git revert -m 1 44fa0cea63`. `git diff 268bfcd03e HEAD` shows only the revert plan and this file.
  So `apps/web` has the exact tree of `main` before PR #1247, which production runs today.
- Authorization (FS01): the route guard `requirePurchaseOrderListCategory` and the row link permissions are the pre-#1247 code.
- Tokens and storage (FS02): the stored view choice "po" or "item" applies again to the tab "Terbuka". No new key.
- Requests (FS09, FS10, FS11): no new call, no mutation, and no new URL key.
- Rendering and redirects (FS03, FS04): no HTML builder and no redirect changes.

### Coverage (owasp.md)

- Idempotency: n/a: read-only screens
- Race conditions: n/a: read-only screens
- N+1: not found: the document and item feeds keep one request per page
- A01 Access control / API1 / API5 / API7: not found: the route guard and the row link permissions are the pre-#1247 code
- A02 Misconfiguration / API8: n/a: no config change
- A03 Supply chain: n/a: no dependency change
- A04 Cryptography: n/a
- A05 Injection: not found: the restored markup has React escaping only
- A06 Insecure design / API6: not found: the view toggle is display only
- A07 Authentication / API2: n/a: no session change
- A08 Data integrity: n/a: read-only screens
- A09 Logging and alerting: n/a
- A10 Exceptional conditions: not found: both lists keep their loading, error, and empty states
- API3 Object properties: not found: `estimated_completion_date` shows again as "Estimasi Selesai", as before #1247
- API4 Resource consumption: not found: the loader is the pre-#1247 code
- API9 Inventory: n/a: no endpoint change
- API10 Third-party APIs: n/a
