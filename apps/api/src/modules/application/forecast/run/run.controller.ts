import type { Context } from "hono";
import { logActivity } from "../../../../lib/activity-logger.js";
import { sendSuccess } from "../../../../lib/api.response.js";
import { getValidated } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { z } from "zod";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import * as runService from "./run.service.js";

export async function enqueueHandler(c: Context) {
    const body = getValidated<Pick<z.infer<typeof RequestForecastSchema>, "item_id" | "horizon" | "model_used"> &
        Required<Pick<z.infer<typeof RequestForecastSchema>, "start_month" | "start_year">>>(c, "json");
    const user = c.get("user") as RequestUser;
    const result = await runService.enqueue(body, user.email, user.act?.email);
    await logActivity(
        c,
        "CREATE",
        `Forecast Run: ${body.item_id ? `FG ${body.item_id}` : "semua FG"} mulai ${body.start_month}/${body.start_year}`,
    );
    return sendSuccess(c, result, 202);
}

export async function statusHandler(c: Context) {
    const { jobId } = getValidated<{ jobId: string }>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    return sendSuccess(c, await runService.getStatus(jobId, actorEmail), 200);
}
