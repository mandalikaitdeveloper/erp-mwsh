import type { Context } from "hono";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import { withoutControlChars } from "../../../../../lib/log-text.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    RequestPreviewItemStockSalesImportSchema,
    type ParamItemStockSalesImportDTO,
    type ParamItemStockSalesImportRunDTO,
    type QueryItemStockSalesImportDTO,
    type QueryItemStockSalesImportLineDTO,
    type RequestCancelItemStockSalesImportDTO,
    type RequestExecuteItemStockSalesImportDTO,
} from "./outlet-sales.schema.js";
import * as salesImportService from "./outlet-sales.service.js";

// S7g sales import handlers (api.md → S7g delta). Reads answer no-store. The preview writes an activity log row (S02); the execute and the cancel write one on
// their first success, and a replay writes none (S11). A GET writes none (A04).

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
    const { data, created } = await salesImportService.execute(import_id, ownerOf(c));
    // S11: only the call that wrote the status logs. A repeat answers the stored state and writes no row.
    if (created) await logActivity(c, "CREATE", `Queued item stock sales import ${import_id}`);
    return sendSuccess(c, data, 202);
};

export const getStatusSalesImportHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamItemStockSalesImportRunDTO>(c, "param");
    const data = await salesImportService.getStatus(import_id, ownerOf(c));
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const listSalesImportHandler = async (c: Context) => {
    const query = getValidated<QueryItemStockSalesImportDTO>(c, "query");
    const data = await salesImportService.list(query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const detailSalesImportHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockSalesImportDTO>(c, "param");
    const data = await salesImportService.detail(slug);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const linesSalesImportHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockSalesImportDTO>(c, "param");
    const query = getValidated<QueryItemStockSalesImportLineDTO>(c, "query");
    const data = await salesImportService.lines(slug, query);
    c.header("Cache-Control", "no-store");
    return sendSuccess(c, data, 200);
};

export const cancelSalesImportHandler = async (c: Context) => {
    const { slug } = getValidated<ParamItemStockSalesImportDTO>(c, "param");
    const body = getValidated<RequestCancelItemStockSalesImportDTO>(c, "json");
    const user = c.get("user") as RequestUser;
    const { import: salesImport, replayed } = await salesImportService.cancel(slug, body, { id: user.id, email: user.email });
    // S26: the reason is user text; the log line keeps none of its control characters.
    if (!replayed) {
        await logActivity(c, "UPDATE", `Cancelled item stock sales import ${salesImport.document_number} (${salesImport.slug}): ${withoutControlChars(body.reason)}`);
    }
    return sendSuccess(c, salesImport, 200);
};
