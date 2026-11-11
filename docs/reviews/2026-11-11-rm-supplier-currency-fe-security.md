# RM supplier currency frontend security review

Skill: frontend-security-review
Scope: apps/web/src/features/inventory/rm, apps/web/src/features/inventory/fg/builder, apps/web/src/features/purchase/po/components/form, apps/web/src/features/purchase/po/components/actions (diff 25c9e3d9..HEAD, tasks T11, T12, T13)
Findings: 1 (low, should fix). F1: `apps/web/src/features/inventory/rm/components/rm-supplier-table.tsx:139` and `apps/web/src/features/inventory/fg/builder/components/supplier-form-section.tsx:122` reset the row currency to the supplier default each time the user picks a supplier, also when the user picks the same supplier again (FS09, BR3, BR11). Risk: an existing USD link with price 12.5 changes to IDR 12.5 after one extra click on the same supplier. The pair (price, currency) is then wrong but valid, and the server stores it. Route-side items are marked "verify after merge" below.
Remediation: F1 proposed fix, not applied (the launch says do not fix now). In `rm-supplier-table.tsx`, call `form.setValue(<currency path>, picked.currency)` only when `slug !== f.value` (the supplier really changed). In `supplier-form-section.tsx`, give `ExistingSupplier` the same check: read `form.getValues("<path>.supplier_slug")` before the pick and skip the currency write when the slug is equal. Add one UI test per screen: re-picking the same supplier keeps the row currency. Optional, same fix: when the supplier changes on a row that already has a price above zero, keep the currency the user typed.
Disposition (orchestrator, 2026-11-11): F1 accepted. The fix in Remediation is dispatched as the fe continuation.
Optional part (keep the currency when the supplier changes on a row with a price) is not accepted: picking another
supplier is a new link, and BR11 sets its default to the supplier currency.
Re-review: fix commit 1f1a00e9. `NODE_OPTIONS=--max-old-space-size=8192 bun run gate` exit 0 (conventions 0 error, arch 10 passed, tsc clean, logic 2450 passed). `bun run test:ui src/test/inventory/rm src/test/inventory/fg/builder src/test/purchase/po` exit 0 (467 passed). `verify-greps.ts --include-ui` no hit. `check:parity` 0 error. `check:security` last line: `security-quality: PASS (51 changed files, 1 security scope(s))`.
Status: PASS

## Entry points reviewed: 4

1. RM form create and edit: `RMSupplierTable` → `CreateRMBody` / `EditRMBody` → `useFormInventoryRM` → `rm.service` → RM create and update routes (`inventory:rm:write`). Verify after merge: the route key and the 422 on a row without `currency` (T15).
2. FG builder: `SupplierFormSection` → builder wizard → `useFormFGBuilder` → `builder.service` → builder create route (`inventory:fg:write`). Verify after merge: same items.
3. PO draft editor: `PurchaseOrderEditor` → `PoLineEditor` → `useFormPurchaseOrder` → `po.service` draft create and replace (`purchase:po:<category>:write`). Verify after merge (T6): the server writes the line price and the PO currency to the link only with the category write key (AB2).
4. PO amend drawer: `AmendDrawer` → `AmendPriceLines` → amend service (`purchase:po:<category>:amend`). Verify after merge (T7): same key check (AB2).

No new route, permission key, sidebar entry, or `<Can>` gate. The existing three layers of these screens stay as they are.

## Checked, no issue

- Authorization: no screen added. The sync checkbox is UX only. The backend `requirePerm` decides (FS01, AB2).
- Tokens: no Web Storage, no token or user in the server-side store, no new `apiFetch` call outside a service (FS02, FA02).
- Integrity: the browser sends `currency` as a value of the row, never as an authority. `master_unit_price` and `supplier_currency` are FE-only and never reach the request (`po-form-currency.test.ts`). Totals stay display only (FD09).
- Rendering: no `dangerouslySetInnerHTML`, no print builder change. New text is static Indonesian text and React text nodes.
- URLs and logs: no new search param, query key, or `console.*` call.
- Contract: no local copy of a wire schema. `supplierLinkCurrency` reads `currency ?? supplier_currency` until T15 (plan N6).

## Coverage (owasp.md)

- Idempotency: not found. The three request schemas have no `idempotency_key`. The change adds none. The PO save keeps its version check (`expected_version`).
- Race conditions: n/a for the browser. Two writers of one link (RM form and PO sync) are a backend race. The request carries price and currency together (BR3, AB5). Backend held-lock tests are T10.
- N+1: not found. No API call per row or in a loop. The RM list, the builder, and the PO editor keep their calls. The currency select adds none.
- A01 Access control / API1 / API5 / API7: no gate changed. Verify after merge that each route above keeps its key (list in Entry points).
- A02 Misconfiguration / API8: n/a. No env value, header, or transport change.
- A03 Supply chain: n/a. No dependency added.
- A04 Cryptography: n/a. No token or key handling changed.
- A05 Injection: not found. The change renders currency codes from the shared enum and supplier names as React text.
- A06 Insecure design / API6: F1. The currency default can overwrite the link currency on a repeated pick. The server accepts any enum value (AB1), so the damage is a wrong pair from one user action.
- A07 Authentication / API2: n/a. All calls use the existing `apiFetch` refresh and error behavior.
- A08 Data integrity: F1 above. Otherwise the pair price and currency leaves one form submit (BR3). The server owns the stored value.
- A09 Logging and alerting: n/a. No log call added. The PO activity log of a master write is backend (T6, T7).
- A10 Exceptional conditions: the row without `currency` sends none until T15 and gets 422 afterwards. The form maps field errors with `handleApiFormError` as before (FF06).
- API3 Object properties: the row sends only fields of `RequestSupplierMaterialSchema`. The PO request builder lists its fields explicitly.
- API4 Resource consumption: n/a. No new list, page size, or timer.
- API9 Inventory: n/a. No path or method added. Verify after merge that the paths match `api.md`.
- API10 Third-party APIs: n/a. The change calls only the ERP API.
