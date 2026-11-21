import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import { PERMISSIONS } from "../../../lib/permissions.js";
import type { RequestUser } from "../../../types/index.js";
import {
    ParamIntegrationApiKeySchema, ParamIntegrationClientSchema, ParamIntegrationSsoSecretSchema,
    RequestIntegrationSsoSecretSchema, RequestIntegrationSsoSettingsSchema, QueryIntegrationClientSchema, QueryIntegrationStockLocationOptionSchema,
    RequestIntegrationApiKeySchema, RequestIntegrationClientSchema,
} from "./integration-client.schema.js";
import {
    activateHandler, createHandler, createKeyHandler, createSsoSecretHandler, revokeSsoSecretHandler, updateSsoHandler, detailHandler, listHandler, revokeKeyHandler, stockLocationOptionsHandler,
    suspendHandler, updateHandler,
} from "./integration-client.controller.js";
import ssoCatalogRoute from "./sso-catalog/sso-catalog.route.js";

const integrationClientRoute = new Hono<{ Variables: { user: RequestUser } }>();

integrationClientRoute.get("/", requirePerm(PERMISSIONS.system.integrationRead), validate("query", QueryIntegrationClientSchema), listHandler);
integrationClientRoute.post("/", requirePerm(PERMISSIONS.system.integrationManage), validate("json", RequestIntegrationClientSchema), createHandler);
// Static path before /:code, so "stock-location-options" is never read as a client code.
integrationClientRoute.get("/stock-location-options", requirePerm(PERMISSIONS.system.integrationManage), validate("query", QueryIntegrationStockLocationOptionSchema), stockLocationOptionsHandler);
integrationClientRoute.get("/:code", requirePerm(PERMISSIONS.system.integrationRead), validate("param", ParamIntegrationClientSchema), detailHandler);
integrationClientRoute.put("/:code", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), validate("json", RequestIntegrationClientSchema.omit({ code: true }).partial()), updateHandler);
integrationClientRoute.post("/:code/suspend", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), suspendHandler);
integrationClientRoute.post("/:code/activate", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), activateHandler);
integrationClientRoute.post("/:code/keys", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), validate("json", RequestIntegrationApiKeySchema), createKeyHandler);
integrationClientRoute.post("/:code/keys/:prefix/revoke", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationApiKeySchema), revokeKeyHandler);
integrationClientRoute.put("/:code/sso", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), validate("json", RequestIntegrationSsoSettingsSchema), updateSsoHandler);
integrationClientRoute.post("/:code/sso/secrets", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationClientSchema), validate("json", RequestIntegrationSsoSecretSchema), createSsoSecretHandler);
integrationClientRoute.post("/:code/sso/secrets/:prefix/revoke", requirePerm(PERMISSIONS.system.integrationManage), validate("param", ParamIntegrationSsoSecretSchema), revokeSsoSecretHandler);
integrationClientRoute.route("/:code/sso/catalog", ssoCatalogRoute);

export default integrationClientRoute;
