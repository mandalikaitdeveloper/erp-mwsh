# Frontend security review: purchase tracking and delivery split

Scope: apps/web/src/features/purchase/tracking, apps/web/src/features/purchase/po/components (po-category-radio, po-list-header), apps/web/src/app/(application)/purchase/delivery, apps/web/src/app/(application)/purchase/tracking, apps/web/src/routeTree.gen.ts
Skill: frontend-security-review
Findings: none
Remediation: none needed
Re-review: all checklist items above checked again on the committed diff. `bun run check:security -- --base 6281e4750 --head HEAD` → `security-quality: PASS (23 changed files, 1 security scope(s))`.
Status: PASS

## Entry points reviewed: 3

1. `/purchase/delivery/$poSlug` (new route) → `DeliveryDetail` → `useTrackingDetail` → `GET /api/app/purchase/tracking/:poSlug`. The shipment write path (`useFormTrackingShipment` → `POST` / `PATCH shipments`) is unchanged and now reachable only from this page.
2. `/purchase/tracking/$poSlug` → `TrackingDetail view="production"` → production and remark writes (unchanged service calls).
3. `/purchase/tracking` and `/purchase/delivery` lists → `PurchaseOrderCategoryRadio` → URL search `category` → existing feed queries.

## Checked, no issue

- **Authorization (FS01).** The new route has `beforeLoad: requireTrackingAccess`, the guard of the tracking URLs (tracking read and a category read). The sidebar entry for PO Delivery is unchanged. Write controls stay under `<Can perm={TRACKING_WRITE}>` and the API capability flags. The category radio lists only categories with a `poPermission(category, "read")` key; it is UX, the API `requirePerm` is the authority. A category forced in the URL that the user may not read falls back to the first readable one on the client, and the API still checks every request.
- **Tokens and session (FS02).** No storage, no token in a URL or query key. The new hook reads only the router search and permissions.
- **Redirects (FS04).** The new `Link` targets are fixed routes with a typed `poSlug` param. No `navigate` with a user value. The old `from=delivery` search is still parsed to a fixed word.
- **Client trust (FS09, FS10, FS11).** The search `item` is a slug that must pass `StockSlugSchema`. The page uses it only to find a row of the loaded detail. The shipment form opens only when the live detail allows it (writable, editable PO, document keys, shippable item), once. The slug is not sent to the API as an authority. The request body of a shipment is built by the unchanged form. The URL holds slugs, tab, category and the search text only, as before.
- **Idempotency (FS12).** The shipment command slot and the idempotency key lifecycle are unchanged. The slot and the sheet stay in one page state per PO (`key={poSlug}`).
- **Rendering (FS03).** No `dangerouslySetInnerHTML`, no print builder change, no raw HTML.
- **Errors (FS06).** The existing error and terminal-access states are reused for the new page.
- **Env and dependencies.** No `VITE_*` value, no new package.
- **HTTP N+1 (FD06).** The page reads the same detail, shipments and changes queries as before. No call per row.
- **Redirect (FS04), added with the category fix.** The list routes redirect with a fixed `to` and the validated search plus one `category` from the enum. No user value picks the target. The helper reads `isSuperAdminAtom` and the permission keys only.
- **Routes.** `routeTree.gen.ts` is the generated tree: one new route entry.
