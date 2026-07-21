import {
    ParamResyncFGSheetSchema,
    type ParamResyncFGSheetDTO,
    ResponseResyncOneFGSheetSchema,
    type ResponseResyncOneFGSheetDTO,
    ResponseResyncFailedFGSheetSchema,
    type ResponseResyncFailedFGSheetDTO,
    ResponseResyncAllFGSheetSchema,
    type ResponseResyncAllFGSheetDTO,
    FG_SHEET_RESYNC_STATES,
    ResponseResyncAllStatusFGSheetSchema,
    type ResponseResyncAllStatusFGSheetDTO,
} from "@erp/shared/inventory/fg/sheet/sheet.schema";

export { ParamResyncFGSheetSchema, type ParamResyncFGSheetDTO };

export const ResponseResyncOneSchema = ResponseResyncOneFGSheetSchema;
export type ResponseResyncOneDTO = ResponseResyncOneFGSheetDTO;

export const ResponseResyncFailedSchema = ResponseResyncFailedFGSheetSchema;
export type ResponseResyncFailedDTO = ResponseResyncFailedFGSheetDTO;

export const ResponseResyncAllSchema = ResponseResyncAllFGSheetSchema;
export type ResponseResyncAllDTO = ResponseResyncAllFGSheetDTO;

export { FG_SHEET_RESYNC_STATES };

export const ResponseResyncAllStatusSchema = ResponseResyncAllStatusFGSheetSchema;
export type ResponseResyncAllStatusDTO = ResponseResyncAllStatusFGSheetDTO;
