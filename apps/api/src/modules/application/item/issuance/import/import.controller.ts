import type { Context } from "hono";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { csvResponse, sendSuccess } from "../../../../../lib/api.response.js";
import { PayloadTooLargeError, ValidationError } from "../../../../../lib/errors.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ItemTypeValue } from "../../shared/item.shared.js";
import * as importService from "./import.service.js";
import {
    ITEM_ISSUANCE_IMPORT_MAX_BYTES,
    RequestPreviewItemIssuanceImportSchema,
    type ParamItemIssuanceImportDTO,
    type QueryItemIssuanceImportTemplateDTO,
    type RequestExecuteItemIssuanceImportDTO,
} from "./import.schema.js";

// One handler set for both types; the route passes the type of its path (BR2, BR14).
// Preview and execute write the activity log (BR17); the reads write none.

const actorOf = (c: Context): string => (c.get("user") as RequestUser).email;

const formText = (value: FormDataEntryValue | null): string | undefined => (typeof value === "string" ? value : undefined);

export const previewHandler = (type: ItemTypeValue) => async (c: Context) => {
    const buffer = await GetUploadedFile(c, 413);
    if (buffer.length > ITEM_ISSUANCE_IMPORT_MAX_BYTES) throw new PayloadTooLargeError("File import melebihi 10 MiB");
    // GetUploadedFile has read the multipart body; the form is cached, so the fields come from the same parse.
    const form = await c.req.formData();
    const fields = RequestPreviewItemIssuanceImportSchema.safeParse({
        year: formText(form.get("year")),
        month: formText(form.get("month")),
        channel_code: formText(form.get("channel_code")),
    });
    if (!fields.success) throw new ValidationError("Validasi gagal", fields.error.issues);
    const data = await importService.preview(type, buffer, fields.data, actorOf(c));
    await logActivity(c, "CREATE", `Preview ${type} item issuance import ${data.import_id} ${data.year}-${data.month} (${data.mode})`);
    return sendSuccess(c, data, 200);
};

export const getPreviewHandler = (type: ItemTypeValue) => async (c: Context) => {
    const { import_id } = getValidated<ParamItemIssuanceImportDTO>(c, "param");
    return sendSuccess(c, await importService.getPreview(type, import_id, actorOf(c)), 200);
};

export const executeHandler = (type: ItemTypeValue) => async (c: Context) => {
    const { import_id } = getValidated<RequestExecuteItemIssuanceImportDTO>(c, "json");
    const data = await importService.execute(type, import_id, actorOf(c));
    await logActivity(c, "CREATE", `Queued ${type} item issuance import ${import_id}`);
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = (type: ItemTypeValue) => async (c: Context) => {
    const { import_id } = getValidated<ParamItemIssuanceImportDTO>(c, "param");
    return sendSuccess(c, await importService.getStatus(type, import_id, actorOf(c)), 200);
};

const TEMPLATE_FILE_MODE = { single: "satu-channel", multi: "semua-channel" } as const;

// BR13: a read, so no activity log (A04).
export const templateHandler = (type: ItemTypeValue) => async (c: Context) => {
    const { mode } = getValidated<QueryItemIssuanceImportTemplateDTO>(c, "query");
    const file = await importService.buildImportTemplate(type, mode);
    return csvResponse(file, `template-import-issuance-${type.toLowerCase()}-${TEMPLATE_FILE_MODE[mode]}.csv`);
};
