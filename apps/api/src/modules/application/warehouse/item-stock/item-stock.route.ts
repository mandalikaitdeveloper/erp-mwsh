import { Hono } from "hono";
import importRoute from "./import/import.route.js";
import conditionRoute from "./condition/condition.route.js";
import disposalRoute from "./disposal/disposal.route.js";
import outletRoute from "./outlet/outlet.route.js";
import outletReturnRoute from "./outlet-return/outlet-return.route.js";
import outletSalesRoute from "./outlet-sales/outlet-sales.route.js";
import stockRoute from "./stock/stock.route.js";

// Item stock module. Mounted at /item-stock in warehouse.route.ts, before the /:slug routes (api.md → Routes).
// The import routes are static paths under /{fg,rm}/import; they never meet the Kartu Stok path /{fg,rm}/:itemId/card.
// The condition, outlet return, and disposal routes mount before the stock routes: GET /fg/condition/:slug, GET /fg/outlet-return/:slug,
// and GET /fg/disposal/:slug must not meet GET /fg/:itemId/card.
// The outlet routes (S7f) live under the static prefix /outlet, so they never meet the /{fg,rm} routes.
// The S7g sales import routes live under /outlet/sales-import and mount before /outlet.
const itemStockRoute = new Hono();
itemStockRoute.route("/outlet/sales-import", outletSalesRoute);
itemStockRoute.route("/outlet", outletRoute);
itemStockRoute.route("/", conditionRoute);
itemStockRoute.route("/", outletReturnRoute);
itemStockRoute.route("/", disposalRoute);
itemStockRoute.route("/", stockRoute);
itemStockRoute.route("/", importRoute);

export default itemStockRoute;
