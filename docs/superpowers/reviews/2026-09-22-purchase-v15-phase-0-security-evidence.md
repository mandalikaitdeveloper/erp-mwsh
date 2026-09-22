# Security evidence

Skills: backend-security-review, frontend-security-review
Scope: apps/api/src/modules/application/purchase/po/{po.controller.ts,po.route.ts,po.service.ts,receipt/receipt.route.ts,receipt/receipt.service.ts}; apps/web/src/features/purchase/po/**
Findings: BSEC001 initially reported the Purchase PO and receipt routes because the static scanner recognised only `requirePerm(...)`. The routes use explicit `requireAnyPerm(...)` category gates; their services then enforce the resolved category/action through `assertPurchaseOrderPermission`. The scan also exposed three deprecated PO GET routes that returned 404 without an explicit permission middleware. No raw request-body parsing, unsafe raw SQL, credential/token exposure, token storage, unsafe redirects, untrusted HTML, or public secret-like VITE variable was found in the reviewed scope.
Remediation: Extended BSEC001 to accept explicit `requireAnyPerm(...)` alongside `requirePerm(...)`, with a regression test. This preserves the intended any-of-category authorization semantics; replacing it with multiple `requirePerm(...)` calls would incorrectly require every category permission. Added the existing PO read-category gate to each deprecated GET route and a route test proving no-permission callers receive 403 before the endpoint's stable 404 response.
Re-review: completed after remediation; the focused security-quality checker regression suite and the full security-quality diff scan pass.
Status: PASS
