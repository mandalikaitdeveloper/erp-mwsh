import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated, hasPerm } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import * as importService from "./import.service.js";
import { importActorKeysOf } from "../../shared/item-import.shared.js";
import type { RequestExecuteRMImportDTO, ParamRMImportDTO } from "./import.schema.js";
import type { RequestUser } from "../../../../../types/index.js";

export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c);
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.preview(buffer, actorEmail);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getPreview(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestExecuteRMImportDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.execute(
        import_id,
        mode ?? "update",
        actorEmail,
        hasPerm(c, "supplier:fragrance:read"),
        hasPerm(c, "inventory:rm-forecast:write"),
        importActorKeysOf((key) => hasPerm(c, key)),
    );
    await logActivity(
        c,
        "CREATE",
        `Enqueued RM import ${import_id} in mode ${mode ?? "update"}`,
    );
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamRMImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.getStatus(import_id, actorEmail);
    return sendSuccess(c, data, 200);
};
