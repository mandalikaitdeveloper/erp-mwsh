import { Hono } from "hono";
import { discoveryHandler } from "./discovery.controller.js";

// Public by design (S01, like /health): the document holds no secret.
const discoveryRoute = new Hono();

discoveryRoute.get("/", discoveryHandler);

export default discoveryRoute;
