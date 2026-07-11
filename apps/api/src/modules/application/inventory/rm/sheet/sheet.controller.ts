import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as sheetService from "./sheet.service.js";
import type { ParamResyncRMSheetDTO } from "./sheet.schema.js";

export const resyncOneHandler = async (c: Context) => {
    const { slug } = getValidated<ParamResyncRMSheetDTO>(c, "param");
    const data = await sheetService.resyncOne(slug);
    await logActivity(c, "CREATE", `Resync RM sheet ${slug}`);
    return sendSuccess(c, data, 202);
};

export const resyncFailedHandler = async (c: Context) => {
    const data = await sheetService.resyncFailed();
    await logActivity(c, "CREATE", `Resync RM sheet failures (${data.enqueued}/${data.total})`);
    return sendSuccess(c, data, 202);
};

export const resyncAllHandler = async (c: Context) => {
    const data = await sheetService.resyncAll();
    await logActivity(c, "CREATE", `Resync all RM sheet`);
    return sendSuccess(c, data, 202);
};

export const getResyncAllStatusHandler = async (c: Context) => {
    const data = await sheetService.getResyncAllStatus();
    return sendSuccess(c, data, 200);
};
