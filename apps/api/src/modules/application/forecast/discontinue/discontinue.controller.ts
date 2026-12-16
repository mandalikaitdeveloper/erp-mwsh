import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import { withoutControlChars } from "../../../../lib/log-text.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
    ParamDiscontinueFgDTO,
    QueryDiscontinueFgDTO,
    QueryDiscontinuePeriodDTO,
    RequestDiscontinueAnchorSaveDTO,
} from "./discontinue.schema.js";
import * as discontinueService from "./discontinue.service.js";

export const listFgHandler = async (c: Context) => {
    const query = getValidated<QueryDiscontinueFgDTO>(c, "query");
    return sendSuccess(c, await discontinueService.listFg(query), 200);
};

export const lossHandler = async (c: Context) => {
    const { fg_item_id } = getValidated<ParamDiscontinueFgDTO>(c, "param");
    const period = getValidated<QueryDiscontinuePeriodDTO>(c, "query");
    return sendSuccess(c, await discontinueService.getLoss(fg_item_id, period), 200);
};

export const saveAnchorHandler = async (c: Context) => {
    const body = getValidated<RequestDiscontinueAnchorSaveDTO>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await discontinueService.saveAnchor(body, actorEmail);
    // S26, L139: both SKUs are user text; every log line of this controller keeps none of their control characters.
    const fgSku = withoutControlChars(result.sku);
    const anchorSku = withoutControlChars(result.anchor?.sku ?? "-");
    await logActivity(c, "UPDATE", `Anchor Discontinue ${fgSku} ${body.month}/${body.year}: ${anchorSku} ${body.quantity}`);
    return sendSuccess(c, result, 200);
};

export const resetAnchorHandler = async (c: Context) => {
    const { fg_item_id } = getValidated<ParamDiscontinueFgDTO>(c, "param");
    const period = getValidated<QueryDiscontinuePeriodDTO>(c, "query");
    const result = await discontinueService.resetAnchor(fg_item_id, period);
    await logActivity(c, "DELETE", `Anchor Discontinue ${withoutControlChars(fg_item_id)} ${period.month}/${period.year} direset`);
    return sendSuccess(c, result, 200);
};
