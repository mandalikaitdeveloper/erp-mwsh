// The fragrance import contract is byte-identical to the supplier master import
// (flamboyan `fragrance/import/import.schema.ts` re-exports `../../import`). Mirror
// that on the FE: re-export the supplier-import types so the two stay in lockstep.
export type {
    RequestExecuteSupplierImportDTO as RequestExecuteFragranceImportDTO,
    SupplierImportPreviewRow as FragranceImportPreviewRow,
    ResponseSupplierImport as ResponseFragranceImport,
    ResponseSupplierImportPreview as ResponseFragranceImportPreview,
    ResponseEnqueueSupplierImport as ResponseEnqueueFragranceImport,
    SupplierImportJobResult as FragranceImportJobResult,
    ResponseSupplierImportStatus as ResponseFragranceImportStatus,
    ImportJobState,
    ImportMode,
} from "../../import/import.schema";

export { RequestExecuteSupplierImportSchema as RequestExecuteFragranceImportSchema } from "../../import/import.schema";
