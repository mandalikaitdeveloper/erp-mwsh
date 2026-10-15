import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { requireScope } from "../../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../../types/index.js";
import { QueryIntegrationCatalogSchema } from "./outlet.schema.js";
import { listHandler } from "./outlet.controller.js";

const catalogOutletRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

catalogOutletRoute.get("/", requireScope("integration:catalog:read"), validate("query", QueryIntegrationCatalogSchema), listHandler);

export default catalogOutletRoute;
