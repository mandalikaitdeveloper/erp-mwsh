// Known R005 hits that predate the mechanical-derivative check (H01 Iron Law, L348).
// Each entry needs a reason. A fix is an `@erp/shared` contract change, so it has its own job.
// An entry that no longer matches a hit is an error: this list can only shrink.
export interface R005BaselineEntry {
  /** Repo-relative path, for example `packages/shared/src/outlet/outlet.schema.ts`. */
  file: string;
  /** Exported const or type alias name. */
  symbol: string;
  reason: string;
}

export const R005_BASELINE: R005BaselineEntry[] = [
  {
    file: "packages/shared/src/forecast/sign-off/sign-off.schema.ts",
    symbol: "ResponseSignOffSummarySchema",
    reason: "Maker view of ResponseSignOffSchema through .omit() only (BR20). Needs a contract decision, issue #536 follow-up.",
  },
  {
    file: "packages/shared/src/outlet/outlet.schema.ts",
    symbol: "UpdateOutletDTO",
    reason: "Partial<Omit<RequestOutletDTO>> type that the outlet update form uses. Needs a contract change, issue #536 follow-up.",
  },
  {
    file: "packages/shared/src/warehouse/warehouse.schema.ts",
    symbol: "UpdateWarehouseDTO",
    reason: "Partial<RequestWarehouseDTO> & relation slugs that the warehouse update form uses. Needs a contract change, issue #536 follow-up.",
  },
];
