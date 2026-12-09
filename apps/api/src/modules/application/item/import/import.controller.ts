import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { GetUploadedFile } from "../../../../lib/get.file.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ItemTypeValue } from "../item.service.js";
import { hasForecastAccess } from "../item-forecast.service.js";
import { supplierAccess } from "../item-supplier.service.js";
import * as importService from "./import.service.js";
import { ITEM_IMPORT_MAX_BYTES, type ParamItemImportDTO, type RequestExecuteItemImportDTO } from "./import.schema.js";

const requestUser = (c: Context): RequestUser | undefined => c.get("user") as RequestUser | undefined;

// One handler set for both types; the route passes the type of its path (BR1, BR14).

const actorOf = (c: Context): string => (c.get("user") as RequestUser).email;

export const previewHandler = (type: ItemTypeValue) => async (c: Context) => {
    const buffer = await GetUploadedFile(c, 413);
    if (buffer.length > ITEM_IMPORT_MAX_BYTES) throw new PayloadTooLargeError("File import melebihi 5 MiB");
    return sendSuccess(c, await importService.preview(type, buffer, actorOf(c), supplierAccess(requestUser(c)), hasForecastAccess(requestUser(c))), 200);
};

export const getPreviewHandler = (type: ItemTypeValue) => async (c: Context) => {
    const { import_id } = getValidated<ParamItemImportDTO>(c, "param");
    return sendSuccess(c, await importService.getPreview(type, import_id, actorOf(c)), 200);
};

export const executeHandler = (type: ItemTypeValue) => async (c: Context) => {
    const { import_id, mode = "update" } = getValidated<RequestExecuteItemImportDTO>(c, "json");
    const data = await importService.execute(type, import_id, actorOf(c), mode, supplierAccess(requestUser(c)), hasForecastAccess(requestUser(c)));
    await logActivity(c, "CREATE", `Queued ${type} item import ${import_id} (mode ${mode})`);
    return sendSuccess(c, data, 202);
};

export const getStatusHandler = (type: ItemTypeValue) => async (c: Context) => {
    const { import_id } = getValidated<ParamItemImportDTO>(c, "param");
    return sendSuccess(c, await importService.getStatus(type, import_id, actorOf(c)), 200);
};
