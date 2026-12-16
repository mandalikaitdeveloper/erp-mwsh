import type { InlineBaselineEntry } from "./enum-parity.ts";

// Documented intentional FE-only surfaces (no BE module by design).
// Additions require review — this is the only escape hatch from --strict.
export const FE_ALLOWLIST: readonly string[] = [
  "features/forecast/others", // manual Others RM UI reusing application/forecast/rm with is_others=true
  "(application)/settings", // pure UI page (renders rbac settings) — no data module
  "(application)/purchase/draft", // standalone DRAFT list reusing BE module application/purchase/po
  "(application)/purchase/candidates", // bucketed RM candidate pages reusing BE module application/purchase/po/candidates
  "(application)/purchase/delivery", // PO Delivery list reusing BE module application/purchase/tracking (GET /deliveries)
  "(application)/purchase/docs", // static Purchase guide route; no API module
  "features/purchase/docs", // static Purchase guide UI; no API module
  "(application)/outlet/sales", // Sales JSON upload page backed by shared BE module application/outlet/upload
  "(application)/outlet/bardat", // BARDAT JSON upload page backed by shared BE module application/outlet/upload
  "(application)/outlet/stock", // S7f "Stok Item Outlet" in the Outlet menu (design Q1, user 2026-12-06) backed by BE module application/warehouse/stock (features/warehouse/stock); S10 moved the route from /outlet/item-stock (BR10, Decision 2026-12-08 item 4)
  "features/dashboard", // Dashboard KPI page moved out of (application)/index.tsx (FA01, plan 2026-12-08-stock-module-refactor T27); reads FG and RM stock modules, no BE module
];

// Shared array name → Prisma enum name, where `normalizeName` cannot pair them (enum parity, L348).
// Without an alias the array is never compared with its Prisma enum.
export const ENUM_NAME_ALIASES: Readonly<Record<string, string>> = {
  RM_ANCHOR_ROLES: "RmAnchorRole",
};

// Permanent exceptions: inline `z.enum([...])` copies of a Prisma enum in `packages/shared/src` (enum parity, L348).
// A frozen compat copy must keep its own values when the live enum changes, so it is not debt.
// Any other entry is debt: fix it with the array of `enums.ts`. A stale entry is an error: the list only shrinks.
// Key: repo-relative file + Prisma enum name; `count` is the number of copies. Every entry needs a reason.
export const INLINE_ENUM_BASELINE: readonly InlineBaselineEntry[] = [
  { file: "packages/shared/src/purchase/po/compat-pre-discount/po.schema.discount-enum.frozen.ts", prisma: "PurchaseChargeTreatment", count: 1, reason: "Permanent exception: a frozen compat copy of the pre-discount PO contract must keep its own values when the live enum changes." },
];
