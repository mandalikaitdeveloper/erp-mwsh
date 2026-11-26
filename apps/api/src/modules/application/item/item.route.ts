import { Hono } from "hono";
import categoryRoute from "./category/category.route.js";

const itemRoute = new Hono();

// Static paths first: the `/:type` routes of later tasks must not capture `category`.
itemRoute.route("/category", categoryRoute);

export default itemRoute;
