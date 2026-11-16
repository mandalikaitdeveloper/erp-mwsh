import { Hono } from "hono";
import { jwksHandler } from "./jwks.controller.js";

// Public by design (S01, like /health): the document holds public keys only.
const jwksRoute = new Hono();

jwksRoute.get("/", jwksHandler);

export default jwksRoute;
