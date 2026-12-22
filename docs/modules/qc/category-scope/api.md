# QC category scope keys — API

Status: implemented (branch `feature/item-s12d-followups`, plan d). Rules: [README](README.md). Screens: [ui.md](ui.md).
No new endpoint, no request or response field change. The change is which permission key each QC check reads (H06: the
wire stays the same; a 403 moves from one key to another).

## Permission keys (`packages/shared/src/rbac/permissions.ts`)

| Key | Constant | Description (UI) | Group |
|---|---|---|---|
| `qc:category:fragrance:read` | `PERMISSIONS.qc.categoryFragranceRead` | "Lihat dan kerjakan QC kategori Fragrance" | "QC — Kategori PO" |
| `qc:category:import:read` | `PERMISSIONS.qc.categoryImportRead` | "Lihat dan kerjakan QC kategori Import" | "QC — Kategori PO" |
| `qc:category:local:read` | `PERMISSIONS.qc.categoryLocalRead` | "Lihat dan kerjakan QC kategori Local" | "QC — Kategori PO" |

- `permission-dependencies.ts`: each new key depends on nothing (`[]`), as `purchase:po:<category>:read`.
- `permission-levels.ts`: level `view`, as the other read keys.
- The comment at `permissions.ts:193` changes to the new rule: "QC access to a PO category needs the QC category key;
  receive and reverse also need the Purchase receive or reverse key of the category."
- Key count tests: QC keys 21 → 24 (`permissions.test.ts:344-361`); `purchase:po:` keys stay 39 (`:71`).

## Server check per action (`apps/api/src/modules/application/qc/internal/qc.shared.ts`)

| Action of the helper | Keys before | Keys after |
|---|---|---|
| `read` (lists, details, downloads, plans, photos, checks, final decisions, DECISION corrections, attachment writes, Goods Issue, Penyerahan) | `purchase:po:<c>:read` | `qc:category:<c>:read` |
| `receive` (receive, counts, COUNT corrections, edit of Terima Fisik, supplier batches, internal batch suggestion, COUNT attachments) | `purchase:po:<c>:read` + `purchase:po:<c>:receive` | `qc:category:<c>:read` + `purchase:po:<c>:receive` |
| `reverse` (cancel, RECEIVE corrections) | `purchase:po:<c>:read` + `purchase:po:<c>:reverse` | `qc:category:<c>:read` + `purchase:po:<c>:reverse` |

Names follow the new meaning (readable code): `assertPurchaseCategory` → `assertQcCategory`, `readablePurchaseCategories`
→ `readableQcCategories`, `readsEveryPurchaseCategory` → `readsEveryQcCategory`, type `PurchaseCategoryAction` →
`QcCategoryAction`. `purchaseCategoryOf` and `supplierCategoryWhere` keep their names: they map a supplier to the PO
category, which does not change. `hasPurchaseCategory` (`:85`) has no caller; the plan removes it with the rename.

Unchanged: the quantity-difference notification recipients
(`incoming/internal/quantity-difference-notification.shared.ts:9-19`), the Penyerahan warehouse-receiver bypass
(`penyerahan.service.ts:292`), every Purchase route.

## Status codes

Unchanged shapes: a missing key answers 403 `FORBIDDEN` with "Permission required: <key>"; a list without any QC category
key answers an empty page (BR4). Only the named key changes.

## Web (`apps/web/src/features/qc/`)

- New `features/qc/qc-category-permissions.ts`: `qcCategoryPermission(category)` → the QC category key. The QC components
  use it where they call `poPermission(category, "read")` today (README BR7).
- `poPermission` stays for the PO number link (BR6) and for the receive and reverse keys.
