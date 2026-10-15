import { Hono } from "hono";
import { requirePerm } from "../../../middleware/permission.js";
import { validate } from "../../../lib/validator.js";
import { PERMISSIONS } from "../../../lib/permissions.js";
import type { RequestUser } from "../../../types/index.js";
import {
    ParamIntegrationApiKeySchema, ParamIntegrationClientSchema, QueryIntegrationClientSchema,
    RequestIntegrationApiKeySchema, RequestIntegrationClientSchema,
} from "./integration-client.schema.js";
import {
    activateHandler, createHandler, createKeyHandler, detailHandler, listHandler, revokeKeyHandler, suspendHandler, updateHandler,
} from "./integration-client.controller.js";

const read = requirePerm(PERMISSIONS.system.integrationRead);
const manage = requirePerm(PERMISSIONS.system.integrationManage);

const integrationClientRoute = new Hono<{ Variables: { user: RequestUser } }>();

integrationClientRoute.get("/", read, validate("query", QueryIntegrationClientSchema), listHandler);
integrationClientRoute.post("/", manage, validate("json", RequestIntegrationClientSchema), createHandler);
integrationClientRoute.get("/:code", read, validate("param", ParamIntegrationClientSchema), detailHandler);
integrationClientRoute.put("/:code", manage, validate("param", ParamIntegrationClientSchema), validate("json", RequestIntegrationClientSchema.omit({ code: true }).partial()), updateHandler);
integrationClientRoute.post("/:code/suspend", manage, validate("param", ParamIntegrationClientSchema), suspendHandler);
integrationClientRoute.post("/:code/activate", manage, validate("param", ParamIntegrationClientSchema), activateHandler);
integrationClientRoute.post("/:code/keys", manage, validate("param", ParamIntegrationClientSchema), validate("json", RequestIntegrationApiKeySchema), createKeyHandler);
integrationClientRoute.post("/:code/keys/:prefix/revoke", manage, validate("param", ParamIntegrationApiKeySchema), revokeKeyHandler);

export default integrationClientRoute;
