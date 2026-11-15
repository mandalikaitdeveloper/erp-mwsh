import {
    FG_IMPORT_HEADERS,
    type FGImportJobResult,
    type FGImportPreviewRow,
    type ImportJobState,
    type RequestFGImportDTO,
    type ResponseEnqueueFGImportDTO,
    type ResponseFGImportDTO,
    type ResponseFGImportPreviewDTO,
    type ResponseFGImportStatusDTO,
} from "@erp/shared/inventory/fg/import/import.schema";

// The CSV header map and the row shapes come from `@erp/shared` (IM1b: the identity column is "SKU").
export { FG_IMPORT_HEADERS };
export type { RequestFGImportDTO, ImportJobState, FGImportPreviewRow, FGImportJobResult };

export type ImportMode = NonNullable<RequestFGImportDTO["mode"]>;

// FE-friendly short aliases (shared uses the DTO suffix), as in the RM import.
export type ResponseFGImport = ResponseFGImportDTO;
export type ResponseFGImportPreview = ResponseFGImportPreviewDTO;
export type ResponseEnqueueFGImport = ResponseEnqueueFGImportDTO;
export type ResponseFGImportStatus = ResponseFGImportStatusDTO;
