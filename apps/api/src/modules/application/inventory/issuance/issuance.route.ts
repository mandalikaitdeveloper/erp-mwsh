import { Hono } from "hono";
import type { RequestUser } from "../../../../types/index.js";
import fgIssuanceRoute from "./fg/issuance.route.js";
import rmIssuanceRoute from "./rm/issuance.route.js";

const issuanceRoute = new Hono<{ Variables: { user: RequestUser } }>();

issuanceRoute.route("/fg", fgIssuanceRoute);
issuanceRoute.route("/rm", rmIssuanceRoute);

export default issuanceRoute;
