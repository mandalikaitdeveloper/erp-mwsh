import { Hono } from "hono";
import { requireAnyPerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import {
    ParamForecastHistorySchema,
    QueryForecastHistorySchema,
} from "@erp/shared/forecast/history/history.schema";
import {
    archiveDetailHandler,
    archiveExportHandler,
    archiveRowHandler,
    archiveRowsHandler,
    listHandler,
    periodHandler,
} from "./history.controller.js";
import type { RequestUser } from "../../../../types/index.js";

const readPerms = ["forecast:read", "forecast:rm:read"] as const;

const historyRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Static paths precede the archive-id parameter.
historyRoute.get(
    "/",
    requireAnyPerm(...readPerms),
    validate("query", QueryForecastHistorySchema),
    listHandler,
);
historyRoute.get(
    "/period",
    requireAnyPerm(...readPerms),
    validate("query", QueryForecastHistorySchema),
    periodHandler,
);
historyRoute.get(
    "/:archive_id/rows/:entity_key",
    requireAnyPerm(...readPerms),
    validate("param", ParamForecastHistorySchema),
    archiveRowHandler,
);
historyRoute.get(
    "/:archive_id/rows",
    requireAnyPerm(...readPerms),
    validate("param", ParamForecastHistorySchema),
    validate("query", QueryForecastHistorySchema),
    archiveRowsHandler,
);
historyRoute.get(
    "/:archive_id/export",
    requireAnyPerm(...readPerms),
    validate("param", ParamForecastHistorySchema),
    validate("query", QueryForecastHistorySchema),
    archiveExportHandler,
);
historyRoute.get(
    "/:archive_id",
    requireAnyPerm(...readPerms),
    validate("param", ParamForecastHistorySchema),
    archiveDetailHandler,
);

export default historyRoute;
