import { Hono } from "hono";
import { validate } from "../../../lib/validator.js";
import { requireScope } from "../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import { ParamIntegrationOutletSchema, QueryIntegrationOutletPageSchema } from "./outlet.schema.js";
import { detailHandler, pageHandler } from "./outlet.controller.js";

const outletRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

// Auth and rate limit run in the parent router. Scope before validation: a client without the scope cannot probe outlet codes by 404 versus 403.
outletRoute.get("/", requireScope("integration:outlet:read"), validate("query", QueryIntegrationOutletPageSchema), pageHandler);
outletRoute.get("/:code", requireScope("integration:outlet:read"), validate("param", ParamIntegrationOutletSchema), detailHandler);

export default outletRoute;
