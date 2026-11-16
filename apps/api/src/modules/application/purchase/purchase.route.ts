import { Hono } from "hono";
import poRoute from "./po/po.route.js";
import generalItemRoute from "./general-item/general-item.route.js";

const purchaseRoute = new Hono();
purchaseRoute.route("/po", poRoute);
// Barang Umum (item master IM24): general items in the Purchase menu, with inventory:item:*.
purchaseRoute.route("/general-items", generalItemRoute);

export default purchaseRoute;
