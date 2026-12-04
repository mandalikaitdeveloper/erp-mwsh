import { Hono } from "hono";
import categoryRoute from "./category/category.route.js";
import importRoute from "./import/import.route.js";
import issuanceRoute from "./issuance/issuance.route.js";
import fgRoute from "./fg/fg.route.js";
import rmRoute from "./rm/rm.route.js";

const itemRoute = new Hono();

// Static paths first: the `/:type` routes of later tasks must not capture `category`.
itemRoute.route("/category", categoryRoute);
// `/issuance/{type}` has its own keys and must not fall into `/:type/import/*` or `/:type`.
itemRoute.route("/issuance", issuanceRoute);
// `/:type/import/*` paths: they have more segments than `/:id`, and they come before the type routes anyway.
itemRoute.route("/", importRoute);
itemRoute.route("/fg", fgRoute);
itemRoute.route("/rm", rmRoute);

export default itemRoute;
