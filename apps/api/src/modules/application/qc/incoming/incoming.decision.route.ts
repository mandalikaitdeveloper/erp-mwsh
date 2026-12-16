import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamQCIncomingSchema,
    QueryQCIncomingSamplingPlansSchema,
} from "./incoming.schema.js";
import { decisionHandler, samplingPlansHandler } from "./incoming.decision.controller.js";
import { multipartFilesBodyLimit } from "./internal/incoming-multipart.shared.js";

// The decision part of an Incoming, mounted at the root of incoming.route.ts.
const incomingDecisionRoute = new Hono<{ Variables: { user: RequestUser } }>();

// sampling-standard-simplify api.md: the choose key and the read key; the service checks the PO category grant (S05).
incomingDecisionRoute.get(
    "/:slug/sampling-plans",
    requirePerm(PERMISSIONS.qc.incomingRead),
    requirePerm(PERMISSIONS.qc.incomingSamplingChoose),
    validate("param", ParamQCIncomingSchema),
    validate("query", QueryQCIncomingSamplingPlansSchema),
    samplingPlansHandler,
);
// S06, S22: the photo total of 100 MiB plus the multipart overhead, checked before the body is parsed.
incomingDecisionRoute.post(
    "/:slug/decisions",
    requirePerm(PERMISSIONS.qc.incomingDecide),
    validate("param", ParamQCIncomingSchema),
    multipartFilesBodyLimit(),
    decisionHandler,
);

export default incomingDecisionRoute;
