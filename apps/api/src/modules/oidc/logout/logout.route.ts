import { Hono } from "hono";
import { logoutHandler } from "./logout.controller.js";

// Public by design (S01, like the token endpoint): the caller is the user's browser, sent by a satellite app.
// The signed id_token_hint is the credential, and the service checks it (BR20). The route is rate limited per IP.
const logoutRoute = new Hono();

logoutRoute.get("/", logoutHandler);

export default logoutRoute;
