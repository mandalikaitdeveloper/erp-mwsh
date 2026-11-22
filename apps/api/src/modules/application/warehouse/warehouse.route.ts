import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import { RequestWarehouseSchema, QueryWarehouseSchema, ParamWarehouseSchema } from "./warehouse.schema.js";
import {
    listHandler, detailHandler, createHandler, updateHandler,
    softDeleteHandler, restoreHandler, cleanHandler,
} from "./warehouse.controller.js";
import transferRoute from "./transfer/transfer.route.js";
import type { RequestUser } from "../../../types/index.js";

const warehouseRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Specific paths — MUST come before /:slug
// The transfer route is a static path beside /:slug; the slug "transfer" is reserved (api.md).
warehouseRoute.route("/transfer", transferRoute);

warehouseRoute.delete("/clean",
    requirePerm("warehouse:delete"),
    cleanHandler,
);

warehouseRoute.patch("/restore/:slug",
    requirePerm("warehouse:restore"),
    validate("param", ParamWarehouseSchema),
    restoreHandler,
);

// Collection routes
warehouseRoute.get("/",
    requirePerm("warehouse:read"),
    validate("query", QueryWarehouseSchema),
    listHandler,
);

warehouseRoute.post("/",
    requirePerm("warehouse:create"),
    validate("json", RequestWarehouseSchema),
    createHandler,
);

// Resource routes — /:slug last
warehouseRoute.put("/:slug",
    requirePerm("warehouse:update"),
    validate("param", ParamWarehouseSchema),
    validate("json", RequestWarehouseSchema.partial()),
    updateHandler,
);

warehouseRoute.get("/:slug",
    requirePerm("warehouse:read"),
    validate("param", ParamWarehouseSchema),
    detailHandler,
);

warehouseRoute.delete("/:slug",
    requirePerm("warehouse:delete"),
    validate("param", ParamWarehouseSchema),
    softDeleteHandler,
);

export default warehouseRoute;
