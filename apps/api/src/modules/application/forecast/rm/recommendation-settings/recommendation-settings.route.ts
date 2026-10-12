import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import {
    ParamRmRecommendationSettingSchema,
    RequestRmRecommendationSettingSchema,
} from "./recommendation-settings.schema.js";
import { listHandler, updateHandler } from "./recommendation-settings.controller.js";

const recommendationSettingsRoute = new Hono<{ Variables: { user: RequestUser } }>();

recommendationSettingsRoute.get("/", requirePerm("forecast:rm:read"), listHandler);
recommendationSettingsRoute.put(
    "/:group",
    requirePerm("forecast:rm:horizon-settings"),
    validate("param", ParamRmRecommendationSettingSchema, 400),
    validate("json", RequestRmRecommendationSettingSchema, 400),
    updateHandler,
);

export default recommendationSettingsRoute;
