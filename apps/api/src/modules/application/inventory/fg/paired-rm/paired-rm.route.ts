import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { requirePerm } from "../../../../../middleware/permission.js";
import { validate } from "../../../../../lib/validator.js";
import { PayloadTooLargeError } from "../../../../../lib/errors.js";
import { ParamFGSchema, RequestFGPairedRmSchema } from "./paired-rm.schema.js";
import { pairHandler } from "./paired-rm.controller.js";
import type { RequestUser } from "../../../../../types/index.js";

// The pair body is one mode and one RM slug (S06).
const PAIRED_RM_MAX_BODY_BYTES = 4 * 1024;

const pairedRmRoute = new Hono<{ Variables: { user: RequestUser } }>();

pairedRmRoute.post(
    "/:slug/paired-rm",
    requirePerm(PERMISSIONS.inventory.fgWrite),
    bodyLimit({ maxSize: PAIRED_RM_MAX_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Pair body exceeds 4 KiB."); } }),
    validate("param", ParamFGSchema),
    validate("json", RequestFGPairedRmSchema),
    pairHandler,
);

export default pairedRmRoute;
