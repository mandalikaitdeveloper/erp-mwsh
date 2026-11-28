import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamWarehouseSchema } from "../warehouse.schema.js";
import { RequestWarehouseOutletSupplySchema } from "./outlet-supply.schema.js";
import { saveOutletSuppliesHandler } from "./outlet-supply.controller.js";

// PUT /api/app/warehouse/:slug/outlet-supplies (ux-flow BR11). All three keys are required: the Warehouse read and update
// keys, and the Outlet update key, because the save changes Outlet rows. Scope is checked in the service (S05).
const createOutletSupplyRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    route.put("/:slug/outlet-supplies",
        requirePerm("warehouse:read"),
        requirePerm("warehouse:update"),
        requirePerm("outlet:update"),
        validate("param", ParamWarehouseSchema),
        validate("json", RequestWarehouseOutletSupplySchema),
        saveOutletSuppliesHandler,
    );
    return route;
};
export default createOutletSupplyRoute;
