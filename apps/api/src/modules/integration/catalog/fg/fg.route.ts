import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { requireScope } from "../../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../../types/index.js";
import { QueryIntegrationCatalogSchema, QueryIntegrationFGPageSchema } from "./fg.schema.js";
import { filterOptionsHandler, listHandler, pageHandler } from "./fg.controller.js";

const catalogFgRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

catalogFgRoute.get("/", requireScope("integration:catalog:read"), validate("query", QueryIntegrationCatalogSchema), listHandler);
catalogFgRoute.get("/page", requireScope("integration:catalog:read"), validate("query", QueryIntegrationFGPageSchema), pageHandler);
catalogFgRoute.get("/filter-options", requireScope("integration:catalog:read"), filterOptionsHandler);

export default catalogFgRoute;
