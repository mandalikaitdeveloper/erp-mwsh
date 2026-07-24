import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { getValidated } from "../../../../../../lib/validator.js";
import { GetUploadedFile } from "../../../../../../lib/get.file.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import * as importService from "./import.service.js";
import type {
    RequestExecuteRMIssuanceImportDTO,
    QueryRMIssuanceImportDTO,
    ParamRMIssuanceImportDTO,
} from "./import.schema.js";
import type { RequestUser } from "../../../../../../types/index.js";

type ImportContext = Context<{ Variables: { user: RequestUser } }>;

export const previewHandler = async (c: ImportContext) => {
    const user = c.get("user");
    const data = await importService.preview(await GetUploadedFile(c), user.email);
    await logActivity(c, "CREATE", `Preview import issuance RM #${data.import_id}`);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: ImportContext) => {
    const { import_id } = getValidated<ParamRMIssuanceImportDTO>(c, "param");
    const actorEmail = c.get("user").email;
    return sendSuccess(c, await importService.getPreview(import_id, actorEmail), 200);
};

export const executeHandler = async (c: ImportContext) => {
    const body = getValidated<RequestExecuteRMIssuanceImportDTO>(c, "json");
    const actorEmail = c.get("user").email;
    const data = await importService.execute(body.import_id, actorEmail, body.year, body.month, body.channel_code);
    await logActivity(c, "CREATE", `Execute RM issuance import ${body.import_id} (${body.year}-${body.month})`);
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: ImportContext) => {
    const { import_id } = getValidated<ParamRMIssuanceImportDTO>(c, "param");
    const actorEmail = c.get("user").email;
    return sendSuccess(c, await importService.getStatus(import_id, actorEmail), 200);
};
