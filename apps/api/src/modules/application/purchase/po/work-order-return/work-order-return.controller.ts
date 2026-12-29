import type { Context } from "hono";
import { withoutControlText } from "@erp/shared/lib/control-text";
import { logActivity } from "../../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import type { ParamPurchaseOrderDTO } from "../po.schema.js";
import * as workOrderReturnService from "./work-order-return.service.js";
import type { WorkOrderReturnBody, WorkOrderReturnPreviewBody } from "./work-order-return.service.js";

type ReturnContext = Context<{ Variables: { user: RequestUser } }>;

// A dry-run POST: it writes nothing, so it has no activity log row (BR10, README D16; R002 exempts `previewHandler`).
export const previewHandler = async (c: ReturnContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    return sendSuccess(c, await workOrderReturnService.previewWorkOrderReturn(slug, getValidated<WorkOrderReturnPreviewBody>(c, "json"), c.get("user")), 200);
};

export const returnHandler = async (c: ReturnContext) => {
    const { slug } = getValidated<ParamPurchaseOrderDTO>(c, "param");
    const actor = c.get("user");
    const data = await workOrderReturnService.returnWorkOrders(slug, getValidated<WorkOrderReturnBody>(c, "json"), actor, actor.email);
    // A replay wrote nothing, so it logs nothing (S11). The ids are numbers; the slug is the validated path value, cleaned like the other PO logs.
    if (!data.replayed) {
        await logActivity(
            c, data.po.deleted ? "DELETE" : "UPDATE",
            `WO dikembalikan ke PPIC dari ${withoutControlText(slug)}: ${data.returned_work_order_ids.join(", ")}`,
        );
    }
    return sendSuccess(c, data, 200);
};
