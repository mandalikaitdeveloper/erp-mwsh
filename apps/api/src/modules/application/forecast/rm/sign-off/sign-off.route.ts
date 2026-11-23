import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { forbidActAs } from "../../../../../middleware/act-as.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { QueryRmSignOffSchema, RequestRmRevokeSchema, RequestRmSignOffSchema } from "./sign-off.schema.js";
import { revokeHandler, signHandler, viewHandler } from "./sign-off.controller.js";

// Mounted at /sign-off in rm-forecast.route.ts. Sign and revoke refuse act-as (BR16): the key, then forbidActAs, then validate.
const signOffRoute = new Hono<{ Variables: { user: RequestUser } }>();

signOffRoute.get("/", requirePerm("forecast:rm:read"), validate("query", QueryRmSignOffSchema), viewHandler);
signOffRoute.post("/", requirePerm("forecast:rm:finalize"), forbidActAs, validate("json", RequestRmSignOffSchema), signHandler);
signOffRoute.post("/revoke", requirePerm("forecast:rm:finalize"), forbidActAs, validate("json", RequestRmRevokeSchema), revokeHandler);

export default signOffRoute;
