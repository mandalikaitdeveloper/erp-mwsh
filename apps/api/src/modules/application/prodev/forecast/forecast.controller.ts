import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import type { ParamProdevProjectionDTO } from "@erp/shared/prodev/projection.schema";
import type { RequestProdevForecastAdjustDTO, RequestProdevRunDTO } from "./forecast.schema.js";
import * as forecastService from "./forecast.service.js";

type ProdevContext = Context<{ Variables: { user: RequestUser } }>;

export const readHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    return sendSuccess(c, await forecastService.read(id), 200);
};

export const runHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevRunDTO>(c, "json");
    const result = await forecastService.run(id, body);
    await logActivity(c, "UPDATE", `Ran Prodev forecast of Projection ${id}: ${result.row_count} rows for ${result.member_count} members`);
    return sendSuccess(c, result, 200);
};

export const adjustHandler = async (c: ProdevContext) => {
    const { id } = getValidated<ParamProdevProjectionDTO>(c, "param");
    const body = getValidated<RequestProdevForecastAdjustDTO>(c, "json");
    const result = await forecastService.adjust(id, body, c.get("user").email);
    await logActivity(c, "UPDATE", `Adjusted Prodev forecast of Projection ${id}: item ${body.item_id} ${body.year}-${body.month} = ${body.final_forecast}`);
    return sendSuccess(c, result, 200);
};
