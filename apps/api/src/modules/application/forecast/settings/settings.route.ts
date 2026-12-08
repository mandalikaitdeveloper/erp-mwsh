import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamForecastGroupSchema,
    QueryForecastItemOptionSchema,
    QueryForecastGroupSchema,
    QueryForecastHistorySchema,
    QueryForecastPercentageSchema,
    RequestForecastBootstrapConfirmSchema,
    RequestForecastBootstrapSchema,
    RequestForecastGroupSchema,
    RequestForecastHistoryClearSchema,
    RequestForecastHorizonSchema,
    RequestForecastPercentageSchema,
    RequestForecastSettingSchema,
} from "./settings.schema.js";
import {
    clearHistoryHandler,
    confirmBootstrapHandler,
    createGroupHandler,
    deleteGroupHandler,
    getGlobalSettingsHandler,
    getGroupHandler,
    getPercentagesHandler,
    listItemOptionsHandler,
    listGroupsHandler,
    listHistoryHandler,
    previewHandler,
    updateForecastHorizonHandler,
    updateGlobalSettingsHandler,
    updateGroupHandler,
    updatePercentagesHandler,
} from "./settings.controller.js";

const settingsRoute = new Hono<{ Variables: { user: RequestUser } }>();

settingsRoute.get("/", requireAnyPerm("forecast:read", "forecast:rm:read"), getGlobalSettingsHandler);
settingsRoute.put(
    "/",
    requirePerm("forecast:settings"),
    validate("json", RequestForecastSettingSchema),
    updateGlobalSettingsHandler,
);
// Shared Forecast FG horizon (the same for every viewer). Its own key: a holder needs no `forecast:settings`.
settingsRoute.put(
    "/horizon",
    requirePerm("forecast:horizon-settings"),
    validate("json", RequestForecastHorizonSchema),
    updateForecastHorizonHandler,
);

settingsRoute.get(
    "/groups",
    requirePerm("forecast:read"),
    validate("query", QueryForecastGroupSchema),
    listGroupsHandler,
);
settingsRoute.post(
    "/groups",
    requirePerm("forecast:settings"),
    validate("json", RequestForecastGroupSchema.omit({ version: true })),
    createGroupHandler,
);

settingsRoute.post(
    "/groups/bootstrap-preview",
    requirePerm("forecast:read"),
    validate("json", RequestForecastBootstrapSchema),
    previewHandler,
);
settingsRoute.post(
    "/groups/bootstrap-confirm",
    requirePerm("forecast:settings"),
    validate("json", RequestForecastBootstrapConfirmSchema),
    confirmBootstrapHandler,
);

settingsRoute.get(
    "/groups/:id",
    requirePerm("forecast:read"),
    validate("param", ParamForecastGroupSchema),
    getGroupHandler,
);
settingsRoute.put(
    "/groups/:id",
    requireAnyPerm("forecast:settings", "forecast:acuan-manage", "forecast:edar-manage"),
    validate("param", ParamForecastGroupSchema),
    validate("json", RequestForecastGroupSchema.required({ version: true })),
    updateGroupHandler,
);
settingsRoute.delete(
    "/groups/:id",
    requirePerm("forecast:settings"),
    validate("param", ParamForecastGroupSchema),
    deleteGroupHandler,
);

settingsRoute.get(
    "/item-options",
    requirePerm("forecast:read"),
    validate("query", QueryForecastItemOptionSchema),
    listItemOptionsHandler,
);
settingsRoute.get(
    "/percentages",
    requirePerm("forecast:read"),
    validate("query", QueryForecastPercentageSchema),
    getPercentagesHandler,
);
settingsRoute.put(
    "/percentages",
    requirePerm("forecast:settings"),
    validate("json", RequestForecastPercentageSchema),
    updatePercentagesHandler,
);
settingsRoute.get(
    "/history",
    requirePerm("forecast:read"),
    validate("query", QueryForecastHistorySchema),
    listHistoryHandler,
);
settingsRoute.post(
    "/history/clear",
    requirePerm("forecast:history-clear"),
    validate("json", RequestForecastHistoryClearSchema),
    clearHistoryHandler,
);

export default settingsRoute;
