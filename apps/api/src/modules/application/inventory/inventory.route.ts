import { Hono } from "hono";
import fgRoute from "./fg/fg.route.js";
import rmRoute from "./rm/rm.route.js";
import issuanceRoute from "./issuance/issuance.route.js";

const inventoryRoute = new Hono();

inventoryRoute.route("/fg", fgRoute);
inventoryRoute.route("/rm", rmRoute);
inventoryRoute.route("/issuance", issuanceRoute);

export default inventoryRoute;
