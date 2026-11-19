import { Hono } from "hono";
import { validate } from "../../../lib/validator.js";
import { requireScope } from "../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import { ParamIntegrationWarehouseSchema, QueryIntegrationWarehousePageSchema } from "./warehouse.schema.js";
import { detailHandler, pageHandler } from "./warehouse.controller.js";

const warehouseRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

warehouseRoute.get("/", requireScope("integration:warehouse:read"), validate("query", QueryIntegrationWarehousePageSchema), pageHandler);
warehouseRoute.get("/:slug", requireScope("integration:warehouse:read"), validate("param", ParamIntegrationWarehouseSchema), detailHandler);

export default warehouseRoute;
