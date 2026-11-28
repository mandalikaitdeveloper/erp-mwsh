import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import {
    RequestOutletCreateSchema, UpdateOutletSchema, QueryOutletSchema, ParamOutletSchema,
} from "./outlet.schema.js";
import {
    listHandler, detailHandler, createHandler, updateHandler,
    softDeleteHandler, restoreHandler, cleanHandler,
} from "./outlet.controller.js";
import createUploadRoute from "./upload/upload.route.js";
import createViewRoute from "./view/view.route.js";
import createSafetyStockRoute from "./safety-stock/safety-stock.route.js";
import createStockRoute from "./stock/stock.route.js";
import type { RequestUser } from "../../../types/index.js";

const outletRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths — MUST come before /:slug
outletRoute.delete("/clean",
    requirePerm("outlet:delete"),
    cleanHandler,
);

outletRoute.patch("/restore/:slug",
    requirePerm("outlet:restore"),
    validate("param", ParamOutletSchema),
    restoreHandler,
);

// Sales/BARDAT JSON upload mounts — separate permission, before /:slug
outletRoute.route("/sales/upload", createUploadRoute("SALES"));
outletRoute.route("/bardat/upload", createUploadRoute("BARDAT"));
outletRoute.route("/sales/safety-stock", createSafetyStockRoute());
outletRoute.route("/sales", createViewRoute("SALES"));
outletRoute.route("/bardat", createViewRoute("BARDAT"));
outletRoute.route("/stock", createStockRoute());

// Collection routes
outletRoute.get("/",
    requirePerm("outlet:read"),
    validate("query", QueryOutletSchema),
    listHandler,
);

outletRoute.post("/",
    requirePerm("outlet:create"),
    validate("json", RequestOutletCreateSchema),
    createHandler,
);

// Resource routes — /:slug last
outletRoute.put("/:slug",
    requirePerm("outlet:update"),
    validate("param", ParamOutletSchema),
    validate("json", UpdateOutletSchema),
    updateHandler,
);

outletRoute.get("/:slug",
    requirePerm("outlet:read"),
    validate("param", ParamOutletSchema),
    detailHandler,
);

outletRoute.delete("/:slug",
    requirePerm("outlet:delete"),
    validate("param", ParamOutletSchema),
    softDeleteHandler,
);

export default outletRoute;
