import type { Context } from "hono";
import { sendSuccess } from "../../../../../lib/api.response.js";
import { getValidated } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { z } from "zod";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import * as runService from "./run.service.js";

export async function enqueueHandler(c: Context) {
    const body = getValidated<
        Pick<z.infer<typeof RequestForecastRmSchema>, "rm_slug" | "horizon" | "model_used"> &
            Required<Pick<z.infer<typeof RequestForecastRmSchema>, "start_month" | "start_year">>
    >(c, "json");
    const user = c.get("user") as RequestUser;
    const result = await runService.enqueue(body, user.email, user.act?.email);
    return sendSuccess(c, result, 202);
}

export async function statusHandler(c: Context) {
    const { jobId } = getValidated<{ jobId: string }>(c, "param");
    const actorEmail = (c.get("user") as RequestUser).email;
    return sendSuccess(c, await runService.getStatus(jobId, actorEmail), 200);
}