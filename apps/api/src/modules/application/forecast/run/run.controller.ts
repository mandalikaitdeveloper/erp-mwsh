import type { Context } from "hono";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import { logActivity } from "../../../../lib/activity-logger.js";
import type { RequestUser } from "../../../../types/index.js";
import type {
} from "./run.schema.js";
import { z } from "zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import * as runService from "./run.service.js";

export async function enqueueHandler(c: Context) {
    const body = getValidated<Pick<z.infer<typeof RequestForecastSchema>, "fg_slug" | "horizon" | "model_used"> &
        Required<Pick<z.infer<typeof RequestForecastSchema>, "start_month" | "start_year">>>(c, "json");
    const actorEmail = (c.get("user") as RequestUser).email;
    const result = await runService.enqueue(body, actorEmail);
    return sendSuccess(c, result, 202);
}

export async function statusHandler(c: Context) {
    const { jobId } = getValidated<{ jobId: string }>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    return sendSuccess(c, await runService.getStatus(jobId, actorEmail), 200);
}
