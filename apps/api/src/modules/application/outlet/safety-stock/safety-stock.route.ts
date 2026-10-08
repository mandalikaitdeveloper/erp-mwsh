import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { QueryOutletSafetyStockSchema } from "./safety-stock.schema.js";
import { detailHandler, summaryHandler } from "./safety-stock.controller.js";

// Same read permission as Sales data: the output is derived from Sales only, so no new permission is introduced.
const createSafetyStockRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    route.get("/", requirePerm("outlet:sales:read"), validate("query", QueryOutletSafetyStockSchema), detailHandler);
    route.get("/summary", requirePerm("outlet:sales:read"), validate("query", QueryOutletSafetyStockSchema), summaryHandler);
    return route;
};
export default createSafetyStockRoute;
