import { Hono } from "hono";
import fgRoute from "./fg/fg.route.js";
import rmRoute from "./rm/rm.route.js";
import issuanceRoute from "./issuance/issuance.route.js";
import stockConditionRoute from "./stock-condition/stock-condition.route.js";

const inventoryRoute = new Hono();

inventoryRoute.route("/fg", fgRoute);
inventoryRoute.route("/rm", rmRoute);
inventoryRoute.route("/issuance", issuanceRoute);
inventoryRoute.route("/stock-condition", stockConditionRoute);

export default inventoryRoute;
