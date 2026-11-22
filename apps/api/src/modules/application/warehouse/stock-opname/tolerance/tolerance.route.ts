import { Hono } from "hono";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamWarehouseSchema } from "../../warehouse.schema.js";
import { RequestStockOpnameToleranceSchema } from "./tolerance.schema.js";
import { updateToleranceHandler } from "./tolerance.controller.js";

// PUT /api/app/warehouse/:slug/opname-tolerance. The key opens the endpoint; the service adds the Warehouse read scope (BR24).
const createToleranceRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    route.put("/:slug/opname-tolerance",
        requirePerm("warehouse:opname:tolerance"),
        validate("param", ParamWarehouseSchema),
        validate("json", RequestStockOpnameToleranceSchema),
        updateToleranceHandler,
    );
    return route;
};
export default createToleranceRoute;
