# Frontend security evidence — PO discount as a deduction (fe track)

Skill: frontend-security-review
Scope: apps/web/src/features/purchase/po, apps/web/src/features/master/charge-category (diff 5e6b5b6c..HEAD, tasks T9–T12). No route, guard, token, storage, or env file changed. The route-side items (requirePerm on PO writers, BR3 check) are "verify after merge" because the `be` track is separate.
Findings: none high or medium.
1. Low, no fix needed: `po-print.ts` keeps the legacy `window.open` + `document.write` popup (L057). The change adds only escaped values. The popup flow is not part of this change.
2. Low, verify after merge: `treatment` and `billed_by` are read from form state only for the browser preview (FD09). The payload builders (`po-form-payload.ts`, `po-amend-payload.ts`) send no treatment. The server recomputes the pair (AB2). The test "the editor total subtracts a discount row, and the body sends no treatment (AB2)" asserts the exact body.
Remediation: not needed.
Re-review: Checked on the diff. FS01: no screen, route, or sidebar entry added; the master dialog and PO screens keep their guards. FS02/FS07: no token or storage use. FS03: every value that `po-print.ts` interpolates (labels, category names, formatted amounts, the "− " prefix) passes `escapeHtml`; no `dangerouslySetInnerHTML`. FS04: no redirect. FS05: no `VITE_*` value. FS06: the new 422 `PO_DISCOUNT_EXCEEDS_SUBTOTAL` shows a fixed Indonesian message, not the server text or a stack. FS09/FD09: totals, discount, and row amounts are preview only; the saved totals come from the response. FS10: no new mutation; no idempotency change. FS11: no personal data in a URL. HTTP N+1: no API call per row; the picker query is shared by key. Dependencies: no package added. Last line of `bun run check:security` after the evidence commit: `security-quality: PASS (69 changed files, 1 security scope(s))`.
Status: PASS
