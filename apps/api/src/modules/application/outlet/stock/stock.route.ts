import { Hono } from "hono";
import { requirePerm } from "../../../../middleware/permission.js";
import { validate } from "../../../../lib/validator.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamOutletStockSchema, QueryOutletStockDetailSchema, QueryOutletStockSchema } from "./stock.schema.js";
import { detailHandler, listHandler } from "./stock.controller.js";

const createStockRoute = () => {
    const route = new Hono<{ Variables: { user: RequestUser } }>();
    route.get("/",
        requirePerm("outlet:stock:read"),
        validate("query", QueryOutletStockSchema),
        listHandler,
    );
    route.get("/:slug",
        requirePerm("outlet:stock:read"),
        validate("param", ParamOutletStockSchema),
        validate("query", QueryOutletStockDetailSchema),
        detailHandler,
    );
    return route;
};
export default createStockRoute;
