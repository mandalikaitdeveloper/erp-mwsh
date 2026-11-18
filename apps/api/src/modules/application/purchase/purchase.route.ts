import { Hono } from "hono";
import poRoute from "./po/po.route.js";
import trackingRoute from "./tracking/tracking.route.js";

// Chained so the typed tracking registrations reach AppType.
const purchaseRoute = new Hono()
    .route("/po", poRoute)
    .route("/tracking", trackingRoute);

export default purchaseRoute;
