import { Hono } from "hono";
import { ParamQCDefectPhotoSchema, RequestQCIncomingFinalDecisionSchema } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamQCDecisionPhotosSchema,
    ParamQCIncomingSchema,
    QueryQCIncomingSamplingPlansSchema,
} from "./incoming.schema.js";
import { decisionHandler, decisionPhotosHandler, defectPhotoHandler, finalDecisionHandler, samplingPlansHandler } from "./incoming.decision.controller.js";
import { incomingBodyLimit, multipartFilesBodyLimit } from "./internal/incoming-multipart.shared.js";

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
// The service checks the PO category read key and that the photo is of this Incoming (S05, AB12).
incomingDecisionRoute.get(
    "/:slug/defect-photos/:photoSlug",
    requirePerm(PERMISSIONS.qc.incomingRead),
    validate("param", ParamQCDefectPhotoSchema),
    defectPhotoHandler,
);
// final-decision BR52: every photo of one decision for the BA print. The service checks the PO category read key and that the
// decision is of this Incoming (S05, AB24).
incomingDecisionRoute.get(
    "/:slug/decisions/:decisionSlug/defect-photos",
    requirePerm(PERMISSIONS.qc.incomingRead),
    validate("param", ParamQCDecisionPhotosSchema),
    decisionPhotosHandler,
);
// S06, S22: the photo total of 100 MiB plus the multipart overhead, checked before the body is parsed.
incomingDecisionRoute.post(
    "/:slug/decisions",
    requirePerm(PERMISSIONS.qc.incomingDecide),
    validate("param", ParamQCIncomingSchema),
    multipartFilesBodyLimit(),
    decisionHandler,
);
// final-decision api.md: only Kepala QC, or another holder of the release key, releases a lot (BR36). The samples also need qc:issue:write, which the service checks before any read (BR16).
incomingDecisionRoute.post(
    "/:slug/final-decisions",
    requirePerm(PERMISSIONS.qc.incomingRelease),
    // The final decision creates a SENT Penyerahan whose sender name is printed (act-as BR7, BR8): an act-as session is refused.
    forbidActAs,
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", RequestQCIncomingFinalDecisionSchema),
    finalDecisionHandler,
);

export default incomingDecisionRoute;
