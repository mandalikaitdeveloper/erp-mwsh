import { Hono } from "hono";
import importRoute from "./import/import.route.js";
import conditionRoute from "./condition/condition.route.js";
import outletReturnRoute from "./outlet-return/outlet-return.route.js";
import stockRoute from "./stock/stock.route.js";

// Item stock module. Mounted at /item-stock in warehouse.route.ts, before the /:slug routes (api.md → Routes).
// The import routes are static paths under /{fg,rm}/import; they never meet the Kartu Stok path /{fg,rm}/:itemId/card.
// The condition and outlet return routes mount before the stock routes: GET /fg/condition/:slug and GET /fg/outlet-return/:slug
// must not meet GET /fg/:itemId/card.
const itemStockRoute = new Hono();
itemStockRoute.route("/", conditionRoute);
itemStockRoute.route("/", outletReturnRoute);
itemStockRoute.route("/", stockRoute);
itemStockRoute.route("/", importRoute);

export default itemStockRoute;
