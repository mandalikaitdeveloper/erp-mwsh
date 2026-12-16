import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamDiscontinueFgSchema,
    QueryDiscontinueFgSchema,
    QueryDiscontinuePeriodSchema,
    RequestDiscontinueAnchorSaveSchema,
} from "./discontinue.schema.js";
import { listFgHandler, lossHandler, resetAnchorHandler, saveAnchorHandler } from "./discontinue.controller.js";
import materialRoute from "./material/material.route.js";
import signOffRoute from "./sign-off/sign-off.route.js";

const discontinueRoute = new Hono<{ Variables: { user: RequestUser } }>();

discontinueRoute.route("/materials", materialRoute);
discontinueRoute.route("/sign-off", signOffRoute);

// D4: read with forecast:rm:read; anchor save and reset with forecast:rm:adjust.
discontinueRoute.get("/fg", requirePerm("forecast:rm:read"), validate("query", QueryDiscontinueFgSchema, 400), listFgHandler);
discontinueRoute.get(
    "/fg/:fg_item_id/loss",
    requirePerm("forecast:rm:read"),
    validate("param", ParamDiscontinueFgSchema, 400),
    validate("query", QueryDiscontinuePeriodSchema, 400),
    lossHandler,
);
discontinueRoute.put("/anchors", requirePerm("forecast:rm:adjust"), validate("json", RequestDiscontinueAnchorSaveSchema, 400), saveAnchorHandler);
discontinueRoute.delete(
    "/anchors/:fg_item_id",
    requirePerm("forecast:rm:adjust"),
    validate("param", ParamDiscontinueFgSchema, 400),
    validate("query", QueryDiscontinuePeriodSchema, 400),
    resetAnchorHandler,
);

export default discontinueRoute;
