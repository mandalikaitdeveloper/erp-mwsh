import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    RequestFGSchema,
    QueryFGSchema,
    ParamFGSchema,
    RequestFGBulkForecastSchema,
} from "./fg.schema.js";
import {
    listHandler,
    detailHandler,
    createHandler,
    updateHandler,
    changeStatusHandler,
    setForecastEligibilityHandler,
    softDeleteHandler,
    restoreHandler,
    cleanHandler,
    exportCsvHandler,
    exportRowsHandler,
} from "./fg.controller.js";
import type { RequestUser } from "../../../../types/index.js";
import sheetRoute from "./sheet/sheet.route.js";
import importRoute from "./import/import.route.js";
import fgStockRoute from "./stock/stock.route.js";
import builderRoute from "./builder/builder.route.js";

const fgRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Sub-routers — MUST be before /:slug
fgRoute.route("/builder", builderRoute);
fgRoute.route("/sheet", sheetRoute);
fgRoute.route("/import", importRoute);
fgRoute.route("/stock", fgStockRoute);

fgRoute.get(
    "/",
    requirePerm("inventory:fg:read"),
    validate("query", QueryFGSchema),
    listHandler,
);

fgRoute.post(
    "/",
    requirePerm("inventory:fg:write"),
    validate("json", RequestFGSchema),
    createHandler,
);

// MUST be before /:slug
fgRoute.get(
    "/export",
    requirePerm("inventory:fg:read"),
    validate("query", QueryFGSchema),
    exportCsvHandler,
);

// JSON counterpart of /export for the FE print column-picker — MUST be before /:slug
fgRoute.get(
    "/export/print",
    requirePerm("inventory:fg:read"),
    validate("query", QueryFGSchema),
    exportRowsHandler,
);

fgRoute.patch(
    "/status/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamFGSchema),
    validate("query", QueryFGSchema.pick({ status: true }).required()),
    changeStatusHandler,
);

fgRoute.patch(
    "/forecast-eligibility",
    requirePerm("inventory:fg:write"),
    validate("json", RequestFGBulkForecastSchema),
    setForecastEligibilityHandler,
);

fgRoute.patch(
    "/restore/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamFGSchema),
    restoreHandler,
);

fgRoute.delete(
    "/clean",
    requirePerm("inventory:fg:delete"),
    cleanHandler,
);

// Dynamic routes AFTER specific ones
fgRoute.get(
    "/:slug",
    requirePerm("inventory:fg:read"),
    validate("param", ParamFGSchema),
    detailHandler,
);

fgRoute.patch(
    "/:slug",
    requirePerm("inventory:fg:write"),
    validate("param", ParamFGSchema),
    validate("json", RequestFGSchema.omit({ forecast_group: true }).partial().strict()),
    updateHandler,
);

fgRoute.delete(
    "/:slug",
    requirePerm("inventory:fg:delete"),
    validate("param", ParamFGSchema),
    softDeleteHandler,
);

export default fgRoute;
