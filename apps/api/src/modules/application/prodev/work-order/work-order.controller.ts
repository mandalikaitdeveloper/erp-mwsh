import type { Context } from "hono";
import type { ParamProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { RequestProdevWorkOrderDiscardDTO, RequestProdevWorkOrderUpsertDTO } from "./work-order.schema.js";
import * as workOrderService from "./work-order.service.js";

type ProdevContext = Context<{ Variables: { user: RequestUser } }>;

export const upsertHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevWorkOrderUpsertDTO>(c, "json");
    const user = c.get("user");
    const { result, replayed } = await workOrderService.upsert(id, body, { id: user.id, email: user.email });
    if (replayed) return sendSuccess(c, result, 200);
    const created = result.results.filter((row) => row.action === "CREATED").length;
    await logActivity(c, "UPDATE",
        `Saved Prodev Work Orders of Projection ${id}: ${created} created, ${result.results.length - created} updated (key ${body.idempotency_key})`);
    return sendSuccess(c, result, 200);
};

export const discardHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevWorkOrderDiscardDTO>(c, "json");
    const result = await workOrderService.discard(id, body, c.get("user").email);
    await logActivity(c, "DELETE", `Discarded Prodev Work Orders of Projection ${id}: ${result.work_order_ids.join(", ")}`);
    return sendSuccess(c, result, 200);
};
