import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { validate } from "../../../../lib/validator.js";
import { authorizeHandler, listAppsHandler } from "./sso.controller.js";

// Self-service (S01, S05): no requirePerm. The service checks the app key in the database (BR6, BR7).
const ssoRoute = new Hono();

// The body only has to be a JSON object here. The service validates it with RequestSsoAuthorizeSchema, so every
// refusal of a parameter, a client, or a redirect URI answers 422 SSO_INVALID_REQUEST (api.md → Error cases).
const AuthorizeBodySchema = z.record(z.string(), z.unknown());

// A real authorize request is under 2 KiB. The limit runs before validate parses the body (S06).
const authorizeBodyLimit = bodyLimit({
    maxSize: 8 * 1024,
    onError: () => { throw new PayloadTooLargeError("Ukuran permintaan melebihi batas"); },
});

// BR8: an act-as session never opens a satellite app. The guard runs before the body is read.
ssoRoute.post("/authorize", forbidActAs, authorizeBodyLimit, validate("json", AuthorizeBodySchema), authorizeHandler);
ssoRoute.get("/apps", listAppsHandler);

export default ssoRoute;
