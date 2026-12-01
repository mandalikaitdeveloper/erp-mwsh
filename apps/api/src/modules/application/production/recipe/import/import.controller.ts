import type { Context } from "hono";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { GetUploadedFile } from "../../../../../lib/get.file.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamProductionRecipeImportDTO, RequestProductionRecipeImportDTO } from "./import.schema.js";
import * as importService from "./import.service.js";

// Every call writes one activity row after its answer is ready (BR24, S02). The rows never enter the log.

export const previewHandler = async (c: Context) => {
    const buffer = await GetUploadedFile(c, 413);
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.preview(buffer, actorEmail);
    await logActivity(c, "CREATE", `Pratinjau import resep ${data.import_id}`);
    return sendSuccess(c, data, 201);
};

export const getPreviewHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamProductionRecipeImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    return sendSuccess(c, await importService.getPreview(import_id, actorEmail), 200);
};

export const executeHandler = async (c: Context) => {
    const { import_id, mode } = getValidated<RequestProductionRecipeImportDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const data = await importService.execute(import_id, actorEmail, mode);
    await logActivity(c, "CREATE", `Jalankan import resep ${import_id} mode ${mode}`);
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = async (c: Context) => {
    const { import_id } = getValidated<ParamProductionRecipeImportDTO>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    return sendSuccess(c, await importService.getStatus(import_id, actorEmail), 200);
};
