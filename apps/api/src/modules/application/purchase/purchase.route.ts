import { Hono } from "hono";
import poRoute from "./po/po.route.js";
import trackingRoute from "./tracking/tracking.route.js";

const purchaseRoute = new Hono();
purchaseRoute.route("/po", poRoute);
purchaseRoute.route("/tracking", trackingRoute);

export default purchaseRoute;
