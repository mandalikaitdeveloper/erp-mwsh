import type { Context } from "hono";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    RequestPreviewItemStockSalesImportSchema,
    type ParamItemStockSalesImportRunDTO,
    type RequestExecuteItemStockSalesImportDTO,
} from "./outlet-sales.schema.js";
import * as salesImportService from "./outlet-sales.service.js";

// S7g sales import handlers (api.md → S7g delta). Reads answer no-store. The preview and the execute write an activity log row (S02);
// a GET writes none (A04). The cancel comes with its own task.

const ownerOf = (c: Context): string => (c.get("user") as RequestUser).email;

export const templateSalesImportHandler = async (c: Context) => {
    const file = salesImportService.buildSalesImportTemplate();
    c.header("Cache-Control", "no-store");
    return csvResponse(file, "template-impor-penjualan-outlet.csv");
};

// The file check comes first (S06; the upload gate of ADR 0024 §5: a renamed .xlsx or .xls is refused); the service checks the size again.
export const previewSalesImportHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c, 413);
    const form = await c.req.formData();
    const date = form.get("sales_date");
    const file = form.get("file");
    const fields = RequestPreviewItemStockSalesImportSchema.safeParse({ sales_date: typeof date === "string" ? date : "" });
    if (!fields.success) throw new ValidationError("Validasi gagal", fields.error.issues);
    const data = await salesImportService.preview(
        buffer,
        { sales_date: fields.data.sales_date, original_filename: file instanceof File ? file.name : "" },
        ownerOf(c),
    );
    await logActivity(c, "CREATE", `Previewed item stock sales import ${data.import_id} ${data.sales_date}: ${data.rows.length} rows`);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const getPreviewSalesImportHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamItemStockSalesImportRunDTO>(c, "param");
    const data = await salesImportService.getPreview(import_id, ownerOf(c));
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const executeSalesImportHandler = async (c: Context) => {
    const { import_id } = getValidated<RequestExecuteItemStockSalesImportDTO>(c, "json");
    const data = await salesImportService.execute(import_id, ownerOf(c));
    await logActivity(c, "CREATE", `Queued item stock sales import ${import_id}`);
    return sendSuccess(c, data, 202);
};

export const getStatusSalesImportHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamItemStockSalesImportRunDTO>(c, "param");
    const data = await salesImportService.getStatus(import_id, ownerOf(c));
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};
