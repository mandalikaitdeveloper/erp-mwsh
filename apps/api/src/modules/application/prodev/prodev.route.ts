import { Hono } from "hono";
import type { RequestUser } from "../../../types/index.js";
import forecastRoute from "./forecast/forecast.route.js";
import optionsRoute from "./options/options.route.js";
import projectionRoute from "./projection/projection.route.js";
import recommendationRoute from "./recommendation/recommendation.route.js";
import signOffRoute from "./sign-off/sign-off.route.js";
import workOrderRoute from "./work-order/work-order.route.js";

const prodevRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Sub-routes of one Projection first; each file owns its paths under /projections/:id.
prodevRoute.route("/projections/:id/work-orders", workOrderRoute);
prodevRoute.route("/projections/:id", forecastRoute);
prodevRoute.route("/projections/:id", recommendationRoute);
prodevRoute.route("/projections/:id", signOffRoute);
prodevRoute.route("/projections", projectionRoute);
prodevRoute.route("/", optionsRoute);

export default prodevRoute;
