import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { tokenHandler } from "./token.controller.js";

// Client authentication (SSO secret), not a user token: like /api/integration/* uses API keys (S01).
// The body is a form, not JSON, so the controller and the service parse it with TokenRequestSchema.
const tokenRoute = new Hono();

tokenRoute.post(
    "/",
    bodyLimit({
        maxSize: 8 * 1024,
        onError: (c) => {
            c.header("Cache-Control", "no-store");
            return c.json({ error: "invalid_request", error_description: "Request body is too large" }, 400);
        },
    }),
    tokenHandler,
);

export default tokenRoute;
