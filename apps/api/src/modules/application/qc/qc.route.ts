import { Hono } from "hono";
import type { RequestUser } from "../../../types/index.js";
import incomingRoute from "./incoming/incoming.route.js";
import issueRoute from "./issue/issue.route.js";
import attachmentRoute from "./attachment/attachment.route.js";
import penyerahanRoute from "./penyerahan/penyerahan.route.js";
import samplingStandardRoute from "./sampling-standard/sampling-standard.route.js";
import penyerahanRoute from "./penyerahan/penyerahan.route.js";

// QC module: every sub-route gates each endpoint with its own validator and permission.
const qcRoute = new Hono<{ Variables: { user: RequestUser } }>();
qcRoute.route("/incoming", incomingRoute);
qcRoute.route("/issue", issueRoute);
qcRoute.route("/attachment", attachmentRoute);
qcRoute.route("/penyerahan", penyerahanRoute);
qcRoute.route("/sampling-standard", samplingStandardRoute);
qcRoute.route("/penyerahan", penyerahanRoute);

export default qcRoute;
