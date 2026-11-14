import { Hono } from "hono";
import { getLatestHandler, refreshHandler } from "./exchange-rate.controller.js";
import { requirePerm } from "../../../../middleware/permission.js";
import { rateLimiter } from "../../../../middleware/rate.limit.js";

const exchangeRateRoute = new Hono();

// S01 global lookup read: the latest rates are reference data that many screens read.
exchangeRateRoute.get("/", getLatestHandler);

exchangeRateRoute.post(
  "/refresh",
  requirePerm("master:exchange_rate:refresh"),
  // Each refresh calls Bank Indonesia and inserts a history row; cap it per account.
  rateLimiter({
    namespace: "exchange-rate-refresh",
    maxRequests: 5,
    interval: 60,
    temporaryBlockDuration: 60,
    enableBlocking: false,
  }),
  refreshHandler
);

export default exchangeRateRoute;
