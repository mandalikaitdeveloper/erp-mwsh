import { Hono } from "hono";
import type { RequestUser } from "../../../../types/index.js";
import planRoute from "./plan/plan.route.js";
import countRoute from "./count/count.route.js";
import decisionRoute from "./decision/decision.route.js";

// /api/app/warehouse/stock-opname. The warehouse route mounts it before /:slug (api.md).
// Static paths of the plan route come first; the other routes use /:slug/<action> segments.
const stockOpnameRoute = new Hono<{ Variables: { user: RequestUser } }>();

stockOpnameRoute.route("/", planRoute);
stockOpnameRoute.route("/", countRoute);
stockOpnameRoute.route("/", decisionRoute);

export default stockOpnameRoute;
