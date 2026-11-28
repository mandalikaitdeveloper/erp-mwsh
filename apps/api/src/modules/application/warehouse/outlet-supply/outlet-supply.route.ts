import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamWarehouseSchema } from "../warehouse.schema.js";
import { RequestWarehouseOutletSupplySchema } from "./outlet-supply.schema.js";
import { saveOutletSuppliesHandler } from "./outlet-supply.controller.js";

// SEC-3 (S06, API4): the largest valid body is about 128 KB (500 slugs of up to 255 characters). A larger body is refused before it is parsed.
const OUTLET_SUPPLY_MAX_BODY_BYTES = 256 * 1024;
const outletSupplyBodyLimit = bodyLimit({
    maxSize: OUTLET_SUPPLY_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 256 KB"); },
});

// PUT /api/app/warehouse/:slug/outlet-supplies (ux-flow BR11). All three keys are required: the Warehouse read and update
// keys, and the Outlet update key, because the save changes Outlet rows. Scope is checked in the service (S05).
const createOutletSupplyRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    route.put("/:slug/outlet-supplies",
        requirePerm("warehouse:read"),
        requirePerm("warehouse:update"),
        requirePerm("outlet:update"),
        outletSupplyBodyLimit,
        validate("param", ParamWarehouseSchema),
        validate("json", RequestWarehouseOutletSupplySchema),
        saveOutletSuppliesHandler,
    );
    return route;
};
export default createOutletSupplyRoute;
