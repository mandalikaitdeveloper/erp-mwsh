import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { ParamProdevProjectionSchema } from "@erp/shared/prodev/projection.schema";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { discardHandler, upsertHandler } from "./work-order.controller.js";
import { RequestProdevWorkOrderDiscardSchema, RequestProdevWorkOrderUpsertSchema } from "./work-order.schema.js";

// Mounted at /projections/:id/work-orders in prodev.route.ts.
const workOrderRoute = new Hono<{ Variables: { user: RequestUser } }>();

const workOrderBodyLimit = bodyLimit({
    maxSize: 256 * 1024,
    onError: () => { throw new PayloadTooLargeError("Body melebihi 256 KiB"); },
});

workOrderRoute.post(
    "/",
    requirePerm(PERMISSIONS.prodev.manage),
    workOrderBodyLimit,
    validate("param", ParamProdevProjectionSchema),
    validate("json", RequestProdevWorkOrderUpsertSchema),
    upsertHandler,
);
workOrderRoute.delete(
    "/",
    requirePerm(PERMISSIONS.prodev.manage),
    workOrderBodyLimit,
    validate("param", ParamProdevProjectionSchema),
    validate("json", RequestProdevWorkOrderDiscardSchema),
    discardHandler,
);

export default workOrderRoute;
