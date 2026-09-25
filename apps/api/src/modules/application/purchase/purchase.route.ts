import { Hono } from "hono";
import poRoute from "./po/po.route.js";
import discrepancyRoute from "./discrepancy/discrepancy.route.js";

const purchaseRoute = new Hono();
purchaseRoute.route("/po", poRoute);
purchaseRoute.route("/discrepancy", discrepancyRoute);

export default purchaseRoute;
