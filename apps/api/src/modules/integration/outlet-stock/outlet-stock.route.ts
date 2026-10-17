import { Hono } from "hono";
import { validate } from "../../../lib/validator.js";
import { requireScope } from "../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import { ParamIntegrationOutletStockSchema, QueryIntegrationOutletStockSchema } from "./outlet-stock.schema.js";
import { getHandler } from "./outlet-stock.controller.js";

const outletStockRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

// Auth dan rate limit sudah jalan di router induk. Scope sebelum validasi: client tanpa scope tidak dapat menebak code outlet dari beda 404/403 (spec §6.4).
outletStockRoute.get(
    "/:code/stock",
    requireScope("integration:outlet-stock:read"),
    validate("param", ParamIntegrationOutletStockSchema),
    validate("query", QueryIntegrationOutletStockSchema),
    getHandler,
);

export default outletStockRoute;
