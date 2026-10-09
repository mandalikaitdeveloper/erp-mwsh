# RM import preview completeness

Scope: apps/web/src/features/inventory/rm/import/components/index.tsx
Skills: systematic-debugging, frontend-ui-design, frontend-type-safety, frontend-security-review, frontend-code-review.
Path: small reversible presentation change on main under existing user instructions. No schema, backend, supplier matching, import execution or permission changes.

Context: Existing canonical RMImportPreviewRow already includes supplier code, price, min_buy, lead_time, min_stock, is_others and z_value. Existing preview table rendered supplier/price/MOQ/lead/min-stock but omitted Others/Z-value and placed commercial fields beyond the initial viewport. Backend batches supplier lookup by Supplier.code and rejects unknown/deleted suppliers. User confirmed CSV uses SUPPLIER and PRICE.

Change: Display Others and Z-value, clarify Supplier Code/Harga/MOQ/Lead Time labels, show canonical CSV headers and required fields, explain supplier code matching and horizontal scrolling. Add accessible labeled, keyboard-focusable scroll region, stable minimum table width and opaque sticky header. No supplier name disclosure or speculative supplier-code alias added.

Findings: No blocking issues from frontend-security-review or frontend-code-review.
Remediation: None required. Data is rendered through React escaping; uses existing shared DTO/header constants. No new token storage, HTML injection, navigation, credential, environment variable or auth behavior.
Re-review: Matched fourteen table headings/cells against the canonical import fields plus status/validation. Existing row errors/warnings and execution gating retained. Numeric zero and boolean false remain visible; missing optional values use an em dash.
Status: PASS

Verification: apps/web conventions 0 errors/warnings; architecture 9 tests pass; typecheck exit 0. git diff --check exit 0. No browser visual verification performed; deployed version/data not inspected. New component tests not required for presentation wiring under testing-policy.md.
