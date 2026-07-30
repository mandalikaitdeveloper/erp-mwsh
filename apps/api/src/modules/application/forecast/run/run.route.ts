import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import {
} from "./run.schema.js";
import { RequestForecastSchema } from "@erp/shared/forecast/forecast.schema";
import { z } from "zod";
import { enqueueHandler, statusHandler } from "./run.controller.js";

const runRoute = new Hono<{ Variables: { user: RequestUser } }>();

runRoute.post(
    "/",
    requirePerm("forecast:run"),
    validate("json", RequestForecastSchema.pick({
        fg_slug: true, start_month: true, start_year: true, horizon: true, model_used: true,
    }).required({ start_month: true, start_year: true })),
    enqueueHandler,
);
runRoute.get(
    "/:jobId",
    requirePerm("forecast:run"),
    validate("param", z.object({ jobId: z.string().trim().min(1).max(150) })),
    statusHandler,
);

export default runRoute;
