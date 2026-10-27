import { Hono } from "hono";
import poRoute from "./po/po.route.js";

const purchaseRoute = new Hono();
purchaseRoute.route("/po", poRoute);

export default purchaseRoute;
