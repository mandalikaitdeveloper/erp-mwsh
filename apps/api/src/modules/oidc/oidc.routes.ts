import { Hono } from "hono";
import discoveryRoute from "./discovery/discovery.route.js";
import jwksRoute from "./jwks/jwks.route.js";
import logoutRoute from "./logout/logout.route.js";
import tokenRoute from "./token/token.route.js";

// OIDC provider (ADR 0006). Outside /api/app: callers are satellite servers and browsers of satellite apps.
const oidcRoutes = new Hono();

oidcRoutes.route("/.well-known/openid-configuration", discoveryRoute);
oidcRoutes.route("/jwks", jwksRoute);
oidcRoutes.route("/token", tokenRoute);
oidcRoutes.route("/logout", logoutRoute);

export default oidcRoutes;
