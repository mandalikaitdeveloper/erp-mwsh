import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { logoutHandler, oversizedBodyHandler } from "./logout.controller.js";

// Public by design (S01, like the token endpoint): the caller is the user's browser, sent by a satellite app.
// The signed id_token_hint is the credential, and the service checks it (BR20). The route is rate limited per IP.
// GET carries the parameters in the query and POST in a form body (Q22); both go through one handler.
const logoutRoute = new Hono();

logoutRoute.get("/", logoutHandler);
logoutRoute.post("/", bodyLimit({ maxSize: 8 * 1024, onError: oversizedBodyHandler }), logoutHandler);

export default logoutRoute;
