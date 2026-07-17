// Re-exports the supplier schema — mirrors the BE's own
// `suppliers/fragrance/fragrance.schema.ts`, which re-exports
// `supplier.schema.ts` verbatim. Fragrance is the SAME Supplier table
// partitioned by `is_fragrance`; the wire DTO is byte-for-byte identical.
//
// Review this file whenever supplier.schema.ts changes. Split into a standalone
// schema only if fragrance ever needs different fields.
export {
    RequestSupplierSchema as RequestFragranceSchema,
    ResponseSupplierSchema as ResponseFragranceSchema,
    QuerySupplierSchema as QueryFragranceSchema,
    ParamSupplierSchema as ParamFragranceSchema,
    SUPPLIER_SOURCE_VALUES as FRAGRANCE_SOURCE_VALUES,
    SUPPLIER_CURRENCY_VALUES as FRAGRANCE_CURRENCY_VALUES,
    SUPPLIER_SORT_KEYS as FRAGRANCE_SORT_KEYS,
    ExportColumnSchema,
    ExportRowSchema,
    ResponseSupplierExportRowsSchema as ResponseFragranceExportRowsSchema,
} from "../supplier.schema";

export type {
    RequestSupplierDTO as RequestFragranceDTO,
    ResponseSupplierDTO as ResponseFragranceDTO,
    QuerySupplierDTO as QueryFragranceDTO,
    ParamSupplierDTO as ParamFragranceDTO,
    ExportColumnDTO,
    ExportRowDTO,
    ResponseSupplierExportRowsDTO as ResponseFragranceExportRowsDTO,
} from "../supplier.schema";
