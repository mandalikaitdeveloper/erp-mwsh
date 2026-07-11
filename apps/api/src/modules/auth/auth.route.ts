import { Hono } from "hono";
import { originGuard } from "../../middleware/origin.js";
import { authenticate } from "../../middleware/auth.js";
import { validate } from "../../lib/validator.js";
import { RequestRegisterSchema, RequestLoginSchema, RequestRefreshSchema } from "./auth.schema.js";
import {
    registerHandler,
    loginHandler,
    refreshHandler,
    logoutHandler,
    meHandler,
} from "./auth.controller.js";
import type { RequestUser } from "../../types/index.js";

type Variables = { user: RequestUser };

const authRoute = new Hono<{ Variables: Variables }>();

authRoute.post('/register', validate('json', RequestRegisterSchema), registerHandler);
authRoute.post('/login',    validate('json', RequestLoginSchema),    loginHandler);
authRoute.post('/refresh',  originGuard, validate('json', RequestRefreshSchema), refreshHandler);
authRoute.post('/logout',   originGuard, validate('json', RequestRefreshSchema),  logoutHandler);
authRoute.get("/me", authenticate, meHandler);

export default authRoute;
