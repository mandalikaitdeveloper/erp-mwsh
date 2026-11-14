import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { RequestForecastRmSchema } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { z } from "zod";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";
import { enqueueHandler, statusHandler } from "./run.controller.js";

const runRmRoute = new Hono<{ Variables: { user: RequestUser } }>();

runRmRoute.post(
    "/",
    requirePerm("forecast:rm:run"),
    validate("json", RequestForecastRmSchema.pick({
        rm_slug: true, start_month: true, start_year: true, horizon: true, model_used: true,
    }).required({ start_month: true, start_year: true }).refine(
        (body) => isForecastPeriodRangeValid(body.start_year, body.start_month, body.horizon ?? 4),
        { message: FORECAST_PERIOD_RANGE_ERROR },
    )),
    enqueueHandler,
);
runRmRoute.get(
    "/:jobId",
    requirePerm("forecast:rm:run"),
    validate("param", z.object({ jobId: z.string().trim().min(1).max(150) })),
    statusHandler,
);

export default runRmRoute;