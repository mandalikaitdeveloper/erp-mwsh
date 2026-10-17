import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamStockConditionSchema, QueryStockConditionSchema } from "./stock-condition.schema.js";
import { detailHandler, listHandler } from "./stock-condition.controller.js";

// Read-only condition documents; postings happen through the owning modules (reject FG, QC).
const stockConditionRoute = new Hono<{ Variables: { user: RequestUser } }>();

stockConditionRoute.get("/",
    requirePerm(PERMISSIONS.inventory.stockConditionRead),
    validate("query", QueryStockConditionSchema),
    listHandler,
);
stockConditionRoute.get("/:slug",
    requirePerm(PERMISSIONS.inventory.stockConditionRead),
    validate("param", ParamStockConditionSchema),
    detailHandler,
);

export default stockConditionRoute;
