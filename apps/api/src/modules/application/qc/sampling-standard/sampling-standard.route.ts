import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamQCSamplingStandardSchema,
    QueryQCSamplingStandardDeleteSchema,
    QueryQCSamplingStandardIsoMatrixSchema,
    QueryQCSamplingStandardSchema,
    RequestQCSamplingStandardArchiveSchema,
    RequestQCSamplingStandardCreateLegacySchema,
    RequestQCSamplingStandardCreateSchema,
    RequestQCSamplingStandardPublishSchema,
    RequestQCSamplingStandardRestoreSchema,
    RequestQCSamplingStandardSaveLegacySchema,
    RequestQCSamplingStandardSaveSchema,
    RequestQCSamplingStandardSetDefaultSchema,
    RequestQCSamplingStandardSetSpecialDefaultSchema,
} from "./sampling-standard.schema.js";
import {
    archiveHandler,
    createHandler,
    deleteHandler,
    detailHandler,
    isoMatrixHandler,
    listHandler,
    publishHandler,
    restoreHandler,
    saveHandler,
    setDefaultHandler,
    setSpecialDefaultHandler,
} from "./sampling-standard.controller.js";

// docs/modules/qc/sampling-standard-simplify/api.md (BR15): qc:sampling-standard:read sees the list and every version,
// the draft too; :write creates, saves, and deletes the draft and reads the ISO matrix for the edit form; :publish
// publishes the draft, sets the default, archives, and restores. special-test BR6: :publish also moves the mark
// "Default Uji Khusus" (the key exists; no new key).
const P = PERMISSIONS.qc;

// S06, S22 (api.md → Request bounds, AB9): the largest valid save body is about 29 KB (50 ranges of seven cells with
// their largest numbers, four texts at their maximum with each character escaped). A larger body than 64 KiB is refused
// with 413 before it is parsed, so the limit comes before `validate`.
const SAMPLING_STANDARD_MAX_BODY_BYTES = 64 * 1024;
const samplingStandardBodyLimit = bodyLimit({
    maxSize: SAMPLING_STANDARD_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 64 KB"); },
});

/**
 * api.md → Old request shape (BR20): the body of the current schema, or else of its legacy shape, which the service
 * only checks against a stored event. A body that fits neither answers the issues of the current schema, so a client
 * gets the field paths of the current form. The strict objects keep the two shapes apart.
 */
const orLegacyShape = <T, L>(current: z.ZodType<T>, legacy: z.ZodType<L>) =>
    z.unknown().transform((value, ctx): T | L => {
        const parsed = current.safeParse(value);
        if (parsed.success) return parsed.data;
        const old = legacy.safeParse(value);
        if (old.success) return old.data;
        for (const issue of parsed.error.issues) ctx.addIssue({ ...issue });
        return z.NEVER;
    });
const CreateBodySchema = orLegacyShape(RequestQCSamplingStandardCreateSchema, RequestQCSamplingStandardCreateLegacySchema);
const SaveBodySchema = orLegacyShape(RequestQCSamplingStandardSaveSchema, RequestQCSamplingStandardSaveLegacySchema);

const samplingStandardRoute = new Hono<{ Variables: { user: RequestUser } }>();

samplingStandardRoute.get("/", requirePerm(P.samplingStandardRead), validate("query", QueryQCSamplingStandardSchema), listHandler);
samplingStandardRoute.post(
    "/",
    requirePerm(P.samplingStandardWrite),
    samplingStandardBodyLimit,
    validate("json", CreateBodySchema),
    createHandler,
);
// A static path before /:slug (Hono matches top-down).
samplingStandardRoute.get(
    "/iso-matrix",
    requirePerm(P.samplingStandardWrite),
    validate("query", QueryQCSamplingStandardIsoMatrixSchema),
    isoMatrixHandler,
);
samplingStandardRoute.get("/:slug", requirePerm(P.samplingStandardRead), validate("param", ParamQCSamplingStandardSchema), detailHandler);
samplingStandardRoute.put(
    "/:slug",
    requirePerm(P.samplingStandardWrite),
    samplingStandardBodyLimit,
    validate("param", ParamQCSamplingStandardSchema),
    validate("json", SaveBodySchema),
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
samplingStandardRoute.post(
    "/:slug/set-default",
    requirePerm(P.samplingStandardPublish),
    samplingStandardBodyLimit,
    validate("param", ParamQCSamplingStandardSchema),
    validate("json", RequestQCSamplingStandardSetDefaultSchema),
    setDefaultHandler,
);
samplingStandardRoute.post(
    "/:slug/set-special-default",
    requirePerm(P.samplingStandardPublish),
    samplingStandardBodyLimit,
    validate("param", ParamQCSamplingStandardSchema),
    validate("json", RequestQCSamplingStandardSetSpecialDefaultSchema),
    setSpecialDefaultHandler,
);
samplingStandardRoute.post(
    "/:slug/archive",
    requirePerm(P.samplingStandardPublish),
    samplingStandardBodyLimit,
    validate("param", ParamQCSamplingStandardSchema),
    validate("json", RequestQCSamplingStandardArchiveSchema),
    archiveHandler,
);
samplingStandardRoute.post(
    "/:slug/restore",
    requirePerm(P.samplingStandardPublish),
    samplingStandardBodyLimit,
    validate("param", ParamQCSamplingStandardSchema),
    validate("json", RequestQCSamplingStandardRestoreSchema),
    restoreHandler,
);

export default samplingStandardRoute;
