import { Hono } from "hono";
import poRoute from "./po/po.route.js";
import generalItemRoute from "./general-item/general-item.route.js";
import itemsRoute from "./items/items.route.js";

const purchaseRoute = new Hono();
purchaseRoute.route("/po", poRoute);
// Barang Umum (item master IM24): general items in the Purchase menu, with inventory:item:*.
purchaseRoute.route("/general-items", generalItemRoute);
purchaseRoute.route("/items", itemsRoute);

export default purchaseRoute;
