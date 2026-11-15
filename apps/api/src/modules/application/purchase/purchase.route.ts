import { Hono } from "hono";
import poRoute from "./po/po.route.js";
import itemsRoute from "./items/items.route.js";

const purchaseRoute = new Hono();
purchaseRoute.route("/po", poRoute);
purchaseRoute.route("/items", itemsRoute);

export default purchaseRoute;
