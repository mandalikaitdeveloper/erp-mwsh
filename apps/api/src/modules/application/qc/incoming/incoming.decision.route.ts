import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamQCIncomingSchema,
    QueryQCIncomingSamplingPlansSchema,
    RequestQCIncomingSchema,
    validateQCIncomingRequest,
} from "./incoming.schema.js";
import { decisionHandler, samplingPlansHandler } from "./incoming.decision.controller.js";

// The decision part of an Incoming, mounted at the root of incoming.route.ts.
const incomingDecisionRoute = new Hono<{ Variables: { user: RequestUser } }>();

const DecideIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, idempotency_key: true, decision_items: true })
    .required({ expected_version: true, decision_items: true })
    .superRefine(validateQCIncomingRequest);

// S06 (QA Q6): the largest decision body is about 1.7 MB: 100 decision lots, each with a slug of 255, a reason of 500,
// and its own note of 2,000 characters, every character an escaped control character (6 bytes). The 2 MiB
// limit keeps a margin above that. A larger body is refused with 413 before it is parsed.
const DECISION_MAX_BODY_BYTES = 2 * 1024 * 1024;
const decisionBodyLimit = bodyLimit({
    maxSize: DECISION_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 2 MB"); },
});

// sampling-standard-simplify api.md: the choose key and the read key; the service checks the PO category grant (S05).
incomingDecisionRoute.get(
    "/:slug/sampling-plans",
    requirePerm(PERMISSIONS.qc.incomingRead),
    requirePerm(PERMISSIONS.qc.incomingSamplingChoose),
    validate("param", ParamQCIncomingSchema),
    validate("query", QueryQCIncomingSamplingPlansSchema),
    samplingPlansHandler,
);
incomingDecisionRoute.post(
    "/:slug/decisions",
    requirePerm(PERMISSIONS.qc.incomingDecide),
    validate("param", ParamQCIncomingSchema),
    decisionBodyLimit,
    validate("json", DecideIncomingSchema),
    decisionHandler,
);

export default incomingDecisionRoute;
