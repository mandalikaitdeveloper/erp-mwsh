import { Hono } from "hono";
import { z } from "zod";
import { validate } from "../../../../lib/validator.js";
import { authorizeHandler, listAppsHandler } from "./sso.controller.js";

// Self-service (S01, S05): no requirePerm. The service checks the app key in the database (BR6, BR7).
const ssoRoute = new Hono();

// The body only has to be a JSON object here. The service validates it with RequestSsoAuthorizeSchema, so every
// refusal of a parameter, a client, or a redirect URI answers 422 SSO_INVALID_REQUEST (api.md → Error cases).
const AuthorizeBodySchema = z.record(z.string(), z.unknown());

ssoRoute.post("/authorize", validate("json", AuthorizeBodySchema), authorizeHandler);
ssoRoute.get("/apps", listAppsHandler);

export default ssoRoute;
