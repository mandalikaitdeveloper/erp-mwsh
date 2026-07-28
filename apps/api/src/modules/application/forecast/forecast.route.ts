import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RequestForecastSchema,
    QueryForecastSchema,
    ParamForecastSchema,
    RequestForecastSettingSchema,
} from "@erp/shared/forecast/forecast.schema";
import {
    runHandler, listHandler, detailHandler, manualUpdateHandler, safetyRatioHandler,
    finalizeHandler, deleteByPeriodHandler, resetHandler, bulkResetHandler, getSettingHandler, updateSettingHandler,
} from "./forecast.controller.js";
import type { RequestUser } from "../../../types/index.js";

const forecastRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Static paths — MUST come before /:fg_id
forecastRoute.get("/settings", requirePerm("forecast:read"), getSettingHandler);
forecastRoute.put("/settings", requirePerm("forecast:settings"), validate("json", RequestForecastSettingSchema), updateSettingHandler);

forecastRoute.post(
    "/run",
    requirePerm("forecast:run"),
    validate(
        "json",
        RequestForecastSchema
            .pick({ fg_id: true, start_month: true, start_year: true, horizon: true, model_used: true })
            .required({ start_month: true, start_year: true }),
    ),
    runHandler,
);
forecastRoute.patch(
    "/manual-update",
    requirePerm("forecast:adjust"),
    validate(
        "json",
        RequestForecastSchema
            .pick({ fg_id: true, month: true, year: true, final_forecast: true, additional_ratio: true })
            .required({ fg_id: true, month: true, year: true })
            .refine(
                (body) => (body.final_forecast === undefined) !== (body.additional_ratio === undefined),
                { message: "Isi tepat satu dari final_forecast atau additional_ratio" },
            ),
    ),
    manualUpdateHandler,
);
forecastRoute.patch(
    "/safety-ratio",
    requirePerm("forecast:adjust"),
    validate(
        "json",
        RequestForecastSchema
            .pick({ fg_id: true, month: true, year: true, add_ss_ratio: true })
            .required({ fg_id: true, month: true, year: true, add_ss_ratio: true }),
    ),
    safetyRatioHandler,
);
forecastRoute.patch(
    "/finalize",
    requirePerm("forecast:finalize"),
    validate(
        "json",
        RequestForecastSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    finalizeHandler,
);
forecastRoute.delete(
    "/period",
    requirePerm("forecast:finalize"),
    validate(
        "query",
        QueryForecastSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    deleteByPeriodHandler,
);
forecastRoute.patch(
    "/bulk-reset",
    requirePerm("forecast:adjust"),
    validate(
        "json",
        RequestForecastSchema
            .pick({ fg_ids: true, month: true, year: true })
            .required({ fg_ids: true, month: true, year: true }),
    ),
    bulkResetHandler,
);
forecastRoute.delete(
    "/reset/:fg_id",
    requirePerm("forecast:adjust"),
    validate("param", ParamForecastSchema),
    validate(
        "query",
        QueryForecastSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    resetHandler,
);

forecastRoute.get("/", requirePerm("forecast:read"), validate("query", QueryForecastSchema), listHandler);

// Parameterized routes last
forecastRoute.get(
    "/:fg_id",
    requirePerm("forecast:read"),
    validate("param", ParamForecastSchema),
    validate(
        "query",
        QueryForecastSchema.pick({ month: true, year: true, horizon: true }).required({ month: true, year: true }),
    ),
    detailHandler,
);

export default forecastRoute;
