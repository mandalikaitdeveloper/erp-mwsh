import type { Context } from "hono";
import { sendSuccess } from "../../../../../../lib/api.response.js";
import { logActivity } from "../../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../../lib/get.file.js";
import { getValidated } from "../../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../../types/index.js";
import * as importService from "./import.service.js";
import type {
    ParamFGIssuanceImportDTO,
    RequestExecuteFGIssuanceImportDTO,
} from "./import.schema.js";

type ImportContext = Context<{ Variables: { user: RequestUser } }>;

export const previewHandler = async (c: ImportContext) => {
    const user = c.get("user");
    const data = await importService.preview(await GetUploadedFile(c, 413), user.email);
    await logActivity(c, "CREATE", `Preview import issuance FG #${data.import_id}`);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: ImportContext) => {
    const { import_id } = getValidated<ParamFGIssuanceImportDTO>(c, "param");
    return sendSuccess(c, await importService.getPreview(import_id, c.get("user").email), 200);
};

export const executeHandler = async (c: ImportContext) => {
    const body = getValidated<RequestExecuteFGIssuanceImportDTO>(c, "json");
    const data = await importService.execute(
        body.import_id,
        c.get("user").email,
        body.year,
        body.month,
        body.channel_code,
    );
    await logActivity(c, "CREATE", `Execute import issuance FG #${body.import_id} ${body.month}/${body.year}`);
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: ImportContext) => {
    const { import_id } = getValidated<ParamFGIssuanceImportDTO>(c, "param");
    return sendSuccess(c, await importService.getStatus(import_id, c.get("user").email), 200);
};
