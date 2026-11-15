import {
    RM_IMPORT_HEADERS,
    RequestExecuteRMImportSchema,
    type RequestExecuteRMImportDTO,
    type ImportMode,
    type ImportJobState,
    type RMImportPreviewRow,
    type RMImportJobResult,
    type ResponseRMImportDTO,
    type ResponseRMImportPreviewDTO,
    type ResponseEnqueueRMImportDTO,
    type ResponseRMImportStatusDTO,
} from "@erp/shared/inventory/rm/import/import.schema";

export {
    RM_IMPORT_HEADERS,
    RequestExecuteRMImportSchema,
    type RequestExecuteRMImportDTO,
    type ImportMode,
    type ImportJobState,
    type RMImportPreviewRow,
    type RMImportJobResult,
};

// FE-friendly short aliases (shared uses DTO suffix)
export type ResponseRMImport = ResponseRMImportDTO;
export type ResponseRMImportPreview = ResponseRMImportPreviewDTO;
export type ResponseEnqueueRMImport = ResponseEnqueueRMImportDTO;
export type ResponseRMImportStatus = ResponseRMImportStatusDTO;
