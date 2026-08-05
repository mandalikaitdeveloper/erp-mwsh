import { Hono } from "hono";
import { z } from "zod";
import { validate } from "../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamForecastGroupSchema,
    QueryForecastFgOptionSchema,
    QueryForecastGroupSchema,
    QueryForecastHistorySchema,
    QueryForecastPercentageSchema,
    RequestForecastBootstrapCandidateSchema,
    RequestForecastBootstrapSchema,
    RequestForecastGroupSchema,
    RequestForecastHistoryClearSchema,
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
    listFgOptionsHandler,
    listGroupsHandler,
    listHistoryHandler,
    previewHandler,
    updateGlobalSettingsHandler,
    updateGroupHandler,
    updatePercentagesHandler,
} from "./settings.controller.js";

const settingsRoute = new Hono<{ Variables: { user: RequestUser } }>();

const bootstrapConfirmSchema = z.object({
    groups: z.array(RequestForecastBootstrapCandidateSchema).min(1),
    reason: z.string().trim().max(500).optional(),
});

settingsRoute.get("/", requirePerm("forecast:read"), getGlobalSettingsHandler);
settingsRoute.put(
    "/",
    requirePerm("forecast:settings"),
    validate("json", RequestForecastSettingSchema),
    updateGlobalSettingsHandler,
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
    validate("json", bootstrapConfirmSchema),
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
    "/fg-options",
    requirePerm("forecast:read"),
    validate("query", QueryForecastFgOptionSchema),
    listFgOptionsHandler,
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
