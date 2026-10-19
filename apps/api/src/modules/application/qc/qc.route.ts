import { Hono } from "hono";
import type { RequestUser } from "../../../types/index.js";
import incomingRoute from "./incoming/incoming.route.js";
import issueRoute from "./issue/issue.route.js";

// QC module: every sub-route gates each endpoint with its own validator and permission.
const qcRoute = new Hono<{ Variables: { user: RequestUser } }>();
qcRoute.route("/incoming", incomingRoute);
qcRoute.route("/issue", issueRoute);

export default qcRoute;
