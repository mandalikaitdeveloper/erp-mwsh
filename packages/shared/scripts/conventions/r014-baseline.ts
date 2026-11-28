// Known R014 hits: hand-written list envelopes and local paging helpers (H01, ADR 0022, #537).
// Debt rows go away when their list moves to zPaginated; a stale row fails the gate, so this list only shrinks.
// The four integration rows are permanent exceptions (ADR 0022 §3).
export interface R014BaselineEntry {
  /** Repo-relative path, for example `packages/shared/src/qc/issue/issue.schema.ts`. */
  file: string;
  /** Name of the top-level declaration that holds the hit (an exported schema or a helper). */
  symbol: string;
  reason: string;
}

export const R014_BASELINE: R014BaselineEntry[] = [
  { file: "packages/shared/src/integration/catalog/fg/fg.schema.ts", symbol: "ResponseIntegrationFGPageSchema", reason: "Permanent exception: integration API page envelope for external clients (strict, items.max, no query), ADR 0022 §3." },
  { file: "packages/shared/src/integration/forecast-group/forecast-group.schema.ts", symbol: "ResponseIntegrationForecastGroupPageSchema", reason: "Permanent exception: integration API page envelope for external clients (strict, items.max, no query), ADR 0022 §3." },
  { file: "packages/shared/src/integration/outlet/outlet.schema.ts", symbol: "ResponseIntegrationOutletPageSchema", reason: "Permanent exception: integration API page envelope for external clients (strict, items.max, no query), ADR 0022 §3." },
  { file: "packages/shared/src/integration/warehouse/warehouse.schema.ts", symbol: "ResponseIntegrationWarehousePageSchema", reason: "Permanent exception: integration API page envelope for external clients (strict, items.max, no query), ADR 0022 §3." },
  { file: "packages/shared/src/qc/handover/handover.schema.ts", symbol: "ResponseQCHandoverListSchema", reason: "Migrate to zPaginated in #537 T7." },
  { file: "packages/shared/src/qc/incoming/incoming.schema.ts", symbol: "ResponseQCIncomingListSchema", reason: "Migrate to zPaginated in #537 T7." },
  { file: "packages/shared/src/qc/issue/issue.schema.ts", symbol: "ResponseQCIssueListSchema", reason: "Migrate to zPaginated in #537 T7." },
  { file: "packages/shared/src/rbac/account/account.schema.ts", symbol: "ResponseRbacAccountListSchema", reason: "Migrate to zPaginated in #537 T7." },
  { file: "packages/shared/src/rbac/division/division.schema.ts", symbol: "ResponseDivisionListSchema", reason: "Migrate to zPaginated in #537 T7." },
  { file: "packages/shared/src/rbac/role/role.schema.ts", symbol: "ResponseRoleListSchema", reason: "Migrate to zPaginated in #537 T7." },
  { file: "packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts", symbol: "ResponseStockOpnameListSchema", reason: "Migrate to zPaginated in #537 T7." },
  { file: "packages/shared/src/warehouse/stock/stock.schema.ts", symbol: "ResponseWarehouseStockSchema", reason: "Migrate to zPaginated in #537 T7." },
  { file: "packages/shared/src/warehouse/transfer/transfer.schema.ts", symbol: "ResponseStockTransferListSchema", reason: "Migrate to zPaginated in #537 T7." },
];
