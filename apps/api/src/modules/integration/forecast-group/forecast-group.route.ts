import { Hono } from "hono";
import { validate } from "../../../lib/validator.js";
import { requireScope } from "../../../middleware/integration-scope.js";
import type { IntegrationClientContext } from "../../../types/index.js";
import { QueryIntegrationForecastGroupPageSchema } from "./forecast-group.schema.js";
import { pageHandler } from "./forecast-group.controller.js";

const forecastGroupRoute = new Hono<{ Variables: { integrationClient: IntegrationClientContext } }>();

forecastGroupRoute.get("/", requireScope("integration:forecast-group:read"), validate("query", QueryIntegrationForecastGroupPageSchema), pageHandler);

export default forecastGroupRoute;
