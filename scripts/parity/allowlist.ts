import type { InlineBaselineEntry } from "./enum-parity.ts";

// Documented intentional FE-only surfaces (no BE module by design).
// Additions require review — this is the only escape hatch from --strict.
export const FE_ALLOWLIST: readonly string[] = [
  "features/forecast/others", // manual Others RM UI reusing application/forecast/rm with is_others=true
  "(application)/settings", // pure UI page (renders rbac settings) — no data module
  "(application)/purchase/draft", // standalone DRAFT list reusing BE module application/purchase/po
  "(application)/purchase/candidates", // bucketed RM candidate pages reusing BE module application/purchase/po/candidates
  "(application)/purchase/docs", // static Purchase guide route; no API module
  "features/purchase/docs", // static Purchase guide UI; no API module
  "(application)/outlet/sales", // Sales JSON upload page backed by shared BE module application/outlet/upload
  "(application)/outlet/bardat", // BARDAT JSON upload page backed by shared BE module application/outlet/upload
];

// Shared array name → Prisma enum name, where `normalizeName` cannot pair them (enum parity, L348).
// Without an alias the array is never compared with its Prisma enum.
export const ENUM_NAME_ALIASES: Readonly<Record<string, string>> = {
  RM_ANCHOR_ROLES: "RmAnchorRole",
};

// Known inline `z.enum([...])` copies of a Prisma enum in `packages/shared/src` (enum parity, L348).
// Key: repo-relative file + Prisma enum name; `count` is the number of copies. Every entry needs a reason.
// A fix is an `@erp/shared` contract change, so it has its own job: issue #550. A stale entry is an error: the list only shrinks.
export const INLINE_ENUM_BASELINE: readonly InlineBaselineEntry[] = [
  { file: "packages/shared/src/purchase/po/compat-pre-discount/po.schema.discount-enum.frozen.ts", prisma: "PurchaseChargeTreatment", count: 1, reason: "Frozen compat copy of the pre-discount PO contract; it must keep its own values." },
  { file: "packages/shared/src/purchase/po/candidates/candidates.schema.ts", prisma: "RMWorkOrderStatus", count: 2, reason: "Inline status list; enums.ts has no array for RMWorkOrderStatus yet." },
  { file: "packages/shared/src/inventory/stock-condition/stock-condition.schema.ts", prisma: "ItemType", count: 1, reason: "Inline FG/RM list for the entity_type filter; use ITEM_TYPE from enums.ts." },
  { file: "packages/shared/src/me/me.schema.ts", prisma: "STATUS", count: 1, reason: "Inline status list; use the STATUS array from enums.ts." },
  { file: "packages/shared/src/prodev/recommendation.schema.ts", prisma: "RMWorkOrderStatus", count: 1, reason: "Inline status list; enums.ts has no array for RMWorkOrderStatus yet." },
  { file: "packages/shared/src/forecast/rm/rm-planning.schema.ts", prisma: "RmPlanningGroup", count: 1, reason: "Inline group list; enums.ts has no array for RmPlanningGroup yet." },
  { file: "packages/shared/src/forecast/rm/work-order.schema.ts", prisma: "RMWorkOrderChangeType", count: 1, reason: "Inline change type list; enums.ts has no array for RMWorkOrderChangeType yet." },
  { file: "packages/shared/src/forecast/rm/work-order.schema.ts", prisma: "RMWorkOrderStatus", count: 3, reason: "Inline status list; enums.ts has no array for RMWorkOrderStatus yet." },
  { file: "packages/shared/src/forecast/rm/rm-forecast.schema.ts", prisma: "RMWorkOrderStatus", count: 3, reason: "Inline status list; enums.ts has no array for RMWorkOrderStatus yet." },
  { file: "packages/shared/src/forecast/rm/rm-forecast.schema.ts", prisma: "SupplierCurrency", count: 1, reason: "Inline currency list; use SupplierCurrency from enums.ts." },
  { file: "packages/shared/src/forecast/discontinue/discontinue.schema.ts", prisma: "RMWorkOrderStatus", count: 1, reason: "Inline status list; enums.ts has no array for RMWorkOrderStatus yet." },
  { file: "packages/shared/src/inventory/fg/import/import.schema.ts", prisma: "GENDER", count: 1, reason: "Inline gender list in the FG import row; use GENDER from enums.ts. Found by the multi-line scan, not in the first probe." },
  { file: "packages/shared/src/suppliers/import/import.schema.ts", prisma: "SupplierSource", count: 1, reason: "Inline source list in the supplier import row; use SupplierSource from enums.ts. Found by the multi-line scan, not in the first probe." },
];
