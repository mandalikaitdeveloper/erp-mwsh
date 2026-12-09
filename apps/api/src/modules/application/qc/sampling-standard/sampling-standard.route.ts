import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamQCSamplingStandardSchema,
    QueryQCSamplingStandardDeleteSchema,
    QueryQCSamplingStandardSchema,
    RequestQCSamplingStandardCreateSchema,
    RequestQCSamplingStandardPublishSchema,
    RequestQCSamplingStandardSaveSchema,
} from "./sampling-standard.schema.js";
import {
    createHandler,
    deleteHandler,
    detailHandler,
    listHandler,
    publishHandler,
    saveHandler,
} from "./sampling-standard.controller.js";

// docs/modules/qc/sampling-standard/api.md: a reader of Incoming sees every version, the draft too (BR14).
// docs/modules/qc/sampling-standard-simplify/api.md (BR15): qc:sampling-standard:write creates, saves, and deletes
// the draft; qc:sampling-standard:publish publishes it.
const P = PERMISSIONS.qc;

// S06, S22 (api.md → Request bounds, AB9): the largest valid save body is about 29 KB (50 ranges of seven cells with
// their largest numbers, four texts at their maximum with each character escaped). A larger body than 64 KiB is refused
// with 413 before it is parsed, so the limit comes before `validate`.
const SAMPLING_STANDARD_MAX_BODY_BYTES = 64 * 1024;
const samplingStandardBodyLimit = bodyLimit({
    maxSize: SAMPLING_STANDARD_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 64 KB"); },
});

const samplingStandardRoute = new Hono<{ Variables: { user: RequestUser } }>();

samplingStandardRoute.get("/", requirePerm(P.incomingRead), validate("query", QueryQCSamplingStandardSchema), listHandler);
samplingStandardRoute.post(
    "/",
    requirePerm(P.samplingStandardWrite),
    samplingStandardBodyLimit,
    validate("json", RequestQCSamplingStandardCreateSchema),
    createHandler,
);
samplingStandardRoute.get("/:slug", requirePerm(P.incomingRead), validate("param", ParamQCSamplingStandardSchema), detailHandler);
samplingStandardRoute.put(
    "/:slug",
    requirePerm(P.samplingStandardWrite),
    samplingStandardBodyLimit,
    validate("param", ParamQCSamplingStandardSchema),
    validate("json", RequestQCSamplingStandardSaveSchema),
    saveHandler,
);
samplingStandardRoute.post(
    "/:slug/publish",
    requirePerm(P.samplingStandardPublish),
    samplingStandardBodyLimit,
    validate("param", ParamQCSamplingStandardSchema),
    validate("json", RequestQCSamplingStandardPublishSchema),
    publishHandler,
);
samplingStandardRoute.delete(
    "/:slug",
    requirePerm(P.samplingStandardWrite),
    validate("param", ParamQCSamplingStandardSchema),
    validate("query", QueryQCSamplingStandardDeleteSchema),
    deleteHandler,
);

export default samplingStandardRoute;
