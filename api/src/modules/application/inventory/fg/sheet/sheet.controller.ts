import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { getValidated } from "../../../../../lib/validator.js";
import * as sheetService from "./sheet.service.js";
import type { ParamResyncFGSheetDTO } from "./sheet.schema.js";

export const resyncOneHandler = async (c: Context) => {
    const { slug } = getValidated<ParamResyncFGSheetDTO>(c, "param");
    const data = await sheetService.resyncOne(slug);
    await logActivity(c, "CREATE", `Resync FG sheet #${slug}`);
    return sendSuccess(c, data, 202);
};

export const resyncFailedHandler = async (c: Context) => {
    const data = await sheetService.resyncFailed();
    await logActivity(c, "CREATE", `Resync FG sheet failures (${data.enqueued}/${data.total})`);
    return sendSuccess(c, data, 202);
};

export const resyncAllHandler = async (c: Context) => {
    const data = await sheetService.resyncAll();
    await logActivity(c, "CREATE", `Resync-all FG sheet enqueued #${data.jobId}`);
    return sendSuccess(c, data, 202);
};

export const resyncAllStatusHandler = async (c: Context) => {
    const data = await sheetService.getResyncAllStatus();
    return sendSuccess(c, data, 200);
};

