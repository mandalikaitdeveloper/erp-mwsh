// The fragrance import contract is byte-identical to the supplier master import
// (flamboyan `fragrance/import/import.schema.ts` re-exports `../../import`). Mirror
// that on the FE: re-export the supplier-import types so the two stay in lockstep.
export type {
    RequestSupplierImportDTO as RequestExecuteFragranceImportDTO,
    SupplierImportPreviewRow as FragranceImportPreviewRow,
    ResponseSupplierImportDTO as ResponseFragranceImport,
    ResponseSupplierImportPreviewDTO as ResponseFragranceImportPreview,
    ResponseEnqueueSupplierImportDTO as ResponseEnqueueFragranceImport,
    SupplierImportJobResult as FragranceImportJobResult,
    ResponseSupplierImportStatusDTO as ResponseFragranceImportStatus,
    ImportJobState,
    ImportMode,
} from "@erp/shared/suppliers/import/import.schema";
