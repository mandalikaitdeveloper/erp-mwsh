import { Hono } from "hono";
import categoryRoute from "./category/category.route.js";
import fgRoute from "./fg/fg.route.js";
import rmRoute from "./rm/rm.route.js";

const itemRoute = new Hono();

// Static paths first: the `/:type` routes of later tasks must not capture `category`.
itemRoute.route("/category", categoryRoute);
itemRoute.route("/fg", fgRoute);
itemRoute.route("/rm", rmRoute);

export default itemRoute;
