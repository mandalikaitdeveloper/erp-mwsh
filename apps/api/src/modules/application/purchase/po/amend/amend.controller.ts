import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import { logActivity } from "../../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import type { RequestPurchaseOrderAmendDTO } from "./amend.schema.js";
import * as amendService from "./amend.service.js";

type PurchaseContext = Context<{ Variables: { user: RequestUser } }>;

export const amendHandler = async (c: PurchaseContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const body = getValidated<RequestPurchaseOrderAmendDTO>(c, "json");
    const actor = c.get("user");
    const { data, activity } = await amendService.amendPurchaseOrder(slug, body, actor, actor.email);
    await logActivity(c, "UPDATE", activity);
    return sendSuccess(c, data, 200);
};
