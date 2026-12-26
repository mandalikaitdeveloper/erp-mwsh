import { RequestForecastOthersReportSchema } from "@erp/shared/forecast/forecast.schema";
import { reportOthersPrintHandler, reportOthersCsvHandler } from "./forecast.controller.js";
import { PayloadTooLargeError } from "../../../lib/errors.js";
import { REPORT_MAX_BODY_BYTES } from "@erp/shared/report/report.schema";
import { bodyLimit } from "hono/body-limit";
import { RequestForecastPrintReportSchema, RequestForecastReportSchema } from "@erp/shared/forecast/forecast.schema";
import { reportPrintHandler, reportCsvHandler } from "./forecast.controller.js";
import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RequestForecastSchema,
    QueryForecastSchema,
    QueryForecastFieldsSchema,
    ParamForecastSchema,
} from "@erp/shared/forecast/forecast.schema";
import {
    listHandler, exportCsvHandler, detailHandler, manualUpdateHandler, safetyRatioHandler,
    othersSafetyPercentageHandler,
    finalizeHandler, othersFinalizeHandler, unfinalizeHandler, othersUnfinalizeHandler, deleteByPeriodHandler, resetHandler, bulkResetHandler, othersBulkResetHandler,
} from "./forecast.controller.js";
import type { RequestUser } from "../../../types/index.js";
import runRoute from "./run/run.route.js";
import settingsRoute from "./settings/settings.route.js";
import rmForecastRoute from "./rm/rm-forecast.route.js";
import recommendationRoute from "./recommendation/recommendation.route.js";
import discontinueRoute from "./discontinue/discontinue.route.js";
import salesAnalyticsRoute from "./sales-analytics/sales-analytics.route.js";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "@erp/shared/forecast/forecast-period";

const forecastReadQuery = QueryForecastSchema.refine((query) => {
    const now = new Date();
    return isForecastPeriodRangeValid(query.start_year ?? now.getUTCFullYear(), query.start_month ?? now.getUTCMonth() + 1, query.horizon ?? 4);
}, { message: FORECAST_PERIOD_RANGE_ERROR });

const forecastRoute = new Hono<{ Variables: { user: RequestUser } }>();

forecastRoute.post("/others/report/print", requirePerm("forecast:read"), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestForecastOthersReportSchema), reportOthersPrintHandler);
forecastRoute.post("/others/report/csv", requirePerm("forecast:read"), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestForecastOthersReportSchema), reportOthersCsvHandler);

forecastRoute.post("/report/print", requirePerm("forecast:read"), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestForecastPrintReportSchema), reportPrintHandler);
forecastRoute.post("/report/csv", requirePerm("forecast:read"), bodyLimit({ maxSize: REPORT_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Report body exceeds 16 MiB."); } }), validate("json", RequestForecastReportSchema), reportCsvHandler);

// Static paths — MUST come before /:item_id
forecastRoute.route("/settings", settingsRoute);
forecastRoute.route("/run", runRoute);
forecastRoute.route("/rm", rmForecastRoute);
forecastRoute.route("/recommendation", recommendationRoute);
// The FG recipe screens moved to production/recipe (BR16, AC22). Without this line, GET /:item_id reads "recipe" as an item id and answers 422.
forecastRoute.all("/recipe", requirePerm("forecast:read"), (c) => c.notFound());
forecastRoute.route("/discontinue", discontinueRoute);
forecastRoute.route("/sales-analytics", salesAnalyticsRoute);
forecastRoute.patch(
    "/manual-update",
    requirePerm("forecast:adjust"),
    validate(
        "json",
        RequestForecastSchema
            .pick({ item_id: true, month: true, year: true, final_forecast: true, additional_ratio: true })
            .required({ item_id: true, month: true, year: true })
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
            .pick({ item_id: true, month: true, year: true, add_ss_ratio: true })
            .required({ item_id: true, month: true, year: true, add_ss_ratio: true }),
    ),
    safetyRatioHandler,
);
forecastRoute.patch(
    "/others/safety-percentage",
    requirePerm("forecast:adjust"),
    validate(
        "json",
        RequestForecastSchema
            .pick({ item_id: true, safety_percentage: true })
            .required({ item_id: true, safety_percentage: true }),
    ),
    othersSafetyPercentageHandler,
);
forecastRoute.patch(
    "/others/finalize",
    requirePerm("forecast:finalize"),
    validate(
        "json",
        RequestForecastSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    othersFinalizeHandler,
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
forecastRoute.patch(
    "/others/unfinalize",
    requirePerm("forecast:unfinalize"),
    validate(
        "json",
        RequestForecastSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    othersUnfinalizeHandler,
);
forecastRoute.patch(
    "/unfinalize",
    requirePerm("forecast:unfinalize"),
    validate(
        "json",
        RequestForecastSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    unfinalizeHandler,
);
forecastRoute.delete(
    "/period",
    requirePerm("forecast:finalize"),
    validate(
        "query",
        QueryForecastFieldsSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    deleteByPeriodHandler,
);
forecastRoute.patch(
    "/others/bulk-reset",
    requirePerm("forecast:adjust"),
    validate(
        "json",
        RequestForecastSchema
            .pick({ item_ids: true, month: true, year: true })
            .required({ item_ids: true, month: true, year: true }),
    ),
    othersBulkResetHandler,
);
forecastRoute.patch(
    "/bulk-reset",
    requirePerm("forecast:adjust"),
    validate(
        "json",
        RequestForecastSchema
            .pick({ item_ids: true, month: true, year: true })
            .required({ item_ids: true, month: true, year: true }),
    ),
    bulkResetHandler,
);
forecastRoute.delete(
    "/reset/:item_id",
    requirePerm("forecast:adjust"),
    validate("param", ParamForecastSchema),
    validate(
        "query",
        QueryForecastFieldsSchema.pick({ month: true, year: true }).required({ month: true, year: true }),
    ),
    resetHandler,
);

forecastRoute.get("/", requirePerm("forecast:read"), validate("query", forecastReadQuery), listHandler);
forecastRoute.get("/export", requirePerm("forecast:read"), validate("query", forecastReadQuery), exportCsvHandler);

// Parameterized routes last
forecastRoute.get(
    "/:item_id",
    requirePerm("forecast:read"),
    validate("param", ParamForecastSchema),
    validate(
        "query",
        QueryForecastFieldsSchema.pick({ month: true, year: true, horizon: true }).required({ month: true, year: true }).refine(
            (query) => isForecastPeriodRangeValid(query.year, query.month, query.horizon ?? 4),
            { message: FORECAST_PERIOD_RANGE_ERROR },
        ),
    ),
    detailHandler,
);

export default forecastRoute;
