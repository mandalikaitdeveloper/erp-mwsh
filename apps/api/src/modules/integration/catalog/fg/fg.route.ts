import { Hono } from "hono";
import { validate } from "../../../../lib/validator.js";
import { requireScope } from "../../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../../types/index.js";
import { QueryIntegrationCatalogSchema } from "./fg.schema.js";
import { listHandler } from "./fg.controller.js";

const catalogFgRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

catalogFgRoute.get("/", requireScope("integration:catalog:read"), validate("query", QueryIntegrationCatalogSchema), listHandler);

export default catalogFgRoute;
