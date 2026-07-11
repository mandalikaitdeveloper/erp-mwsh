import { Hono } from "hono";
import { getLatestHandler, refreshHandler } from "./exchange-rate.controller.js";
import { requirePerm } from "../../../../middleware/permission.js";

const exchangeRateRoute = new Hono();

exchangeRateRoute.get("/", getLatestHandler);

exchangeRateRoute.post(
  "/refresh",
  requirePerm("master:exchange_rate:refresh"),
  refreshHandler
);

export default exchangeRateRoute;
