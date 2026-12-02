import type { ItemType } from "@prisma/client";
import type { Context } from "hono";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { ValidationError } from "../../../../../lib/errors.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    RequestPreviewItemStockImportSchema,
    type ParamItemStockImportDTO,
    type RequestExecuteItemStockImportDTO,
} from "./import.schema.js";
import * as importService from "./import.service.js";

// One handler set per item type: each type has its own routes and keys (api.md → Import endpoints). Reads answer
// no-store. Only the preview and the execute write an activity log row (S02, AC74); a GET writes none (A04).

const ownerOf = (c: Context): string => (c.get("user") as RequestUser).email;

export const createImportHandlers = (type: ItemType) => ({
    template: async (c: Context) => {
        const file = await importService.buildImportTemplate(type);
        c.header("Cache-Control", "no-store");
        return csvResponse(file, `template-saldo-awal-${type.toLowerCase()}.csv`);
    },
    // The file check comes first (api.md → Request rules → Import preview, step 2); the service checks the size again.
    // S7d only opts in to the upload gate of ADR 0024 §5: the Excel CSV type is accepted and a renamed .xlsx is refused.
    preview: async (c: Context) => {
        const buffer = await GetUploadedFile(c, 413, { excelCompat: true });
        const slug = (await c.req.formData()).get("location_slug");
        const fields = RequestPreviewItemStockImportSchema.safeParse({ location_slug: typeof slug === "string" ? slug : "" });
        if (!fields.success) throw new ValidationError("Validasi gagal", fields.error.issues);
        const data = await importService.preview(type, buffer, fields.data, ownerOf(c));
        await logActivity(c, "CREATE", `Previewed ${type} item stock import ${data.import_id} @${data.location.slug}: ${data.rows.length} rows`);
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
    getPreview: async (c: Context) => {
        const { import_id } = getValidated<ParamItemStockImportDTO>(c, "param");
        const data = await importService.getPreview(type, import_id, ownerOf(c));
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
    execute: async (c: Context) => {
        const { import_id } = getValidated<RequestExecuteItemStockImportDTO>(c, "json");
        const data = await importService.execute(type, import_id, ownerOf(c));
        await logActivity(c, "CREATE", `Queued ${type} item stock import ${import_id}`);
        return sendSuccess(c, data, 202);
    },
    getStatus: async (c: Context) => {
        const { import_id } = getValidated<ParamItemStockImportDTO>(c, "param");
        const data = await importService.getStatus(type, import_id, ownerOf(c));
        c.header("Cache-Control", "no-store");
        return sendSuccess(c, data, 200);
    },
});
