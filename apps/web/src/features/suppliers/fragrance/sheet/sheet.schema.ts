// Re-exports the supplier sheet schema — mirrors the BE's own
// `suppliers/fragrance/sheet/sheet.schema.ts`, which re-exports the supplier
// sheet schema verbatim. Fragrance is the SAME Supplier table partitioned by
// `is_fragrance`; the sheet-sync contract is byte-for-byte identical, only the
// path prefix (/suppliers/fragrance/sheet) and perm (supplier:fragrance:update)
// differ. Review whenever ../../sheet/sheet.schema.ts changes.
export {
    ParamResyncSupplierSheetSchema as ParamResyncFragranceSheetSchema,
    ResponseEnqueueSupplierSheetSyncSchema as ResponseEnqueueFragranceSheetSyncSchema,
    ResponseResyncFailedSupplierSheetSchema as ResponseResyncFailedFragranceSheetSchema,
    ResponseResyncAllSupplierSheetSchema as ResponseResyncAllFragranceSheetSchema,
    ResponseResyncAllStatusSupplierSheetSchema as ResponseResyncAllStatusFragranceSheetSchema,
} from "../../sheet/sheet.schema";

export type {
    ParamResyncSupplierSheetDTO as ParamResyncFragranceSheetDTO,
    ResponseEnqueueSupplierSheetSyncDTO as ResponseEnqueueFragranceSheetSyncDTO,
    ResponseResyncFailedSupplierSheetDTO as ResponseResyncFailedFragranceSheetDTO,
    ResponseResyncAllSupplierSheetDTO as ResponseResyncAllFragranceSheetDTO,
    ResponseResyncAllStatusSupplierSheetDTO as ResponseResyncAllStatusFragranceSheetDTO,
} from "../../sheet/sheet.schema";
