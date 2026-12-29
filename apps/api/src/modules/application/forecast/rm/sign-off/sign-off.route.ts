import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import { requirePerm } from "../../../../../middleware/permission.js";
import type { RequestUser } from "../../../../../types/index.js";
import { QueryRmSignOffSchema } from "./sign-off.schema.js";
import { viewHandler } from "./sign-off.controller.js";

// Mounted at /sign-off in rm-forecast.route.ts. Only the view stays: a finished legacy unit shows it (purchase-estimate BR12, BR14).
const signOffRoute = new Hono<{ Variables: { user: RequestUser } }>();

signOffRoute.get("/", requirePerm("forecast:rm:read"), validate("query", QueryRmSignOffSchema), viewHandler);

export default signOffRoute;
