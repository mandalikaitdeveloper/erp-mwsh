import { Hono } from "hono";
import stockRoute from "./stock/stock.route.js";

// Item stock module. Mounted at /item-stock in warehouse.route.ts, before the /:slug routes (api.md → Routes).
const itemStockRoute = new Hono();
itemStockRoute.route("/", stockRoute);

export default itemStockRoute;
