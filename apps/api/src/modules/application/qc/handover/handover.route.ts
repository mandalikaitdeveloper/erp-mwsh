import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamQCHandoverSchema, QueryQCHandoverSchema, RequestQCHandoverSchema, validateQCHandoverRequest } from "./handover.schema.js";
import { cancelHandler, createHandler, detailHandler, listHandler, reviseHandler, submitHandler } from "./handover.controller.js";

const handoverRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Routes pick and require the fields of one operation from the shared base, then apply the cross-field helper.
const CreateHandoverSchema = RequestQCHandoverSchema
    .pick({ source_warehouse_slug: true, destination_warehouse_slug: true, occurred_on: true, notes: true, idempotency_key: true, items: true })
    .required({ source_warehouse_slug: true, destination_warehouse_slug: true, occurred_on: true, items: true })
    .superRefine(validateQCHandoverRequest);
const ReviseHandoverSchema = RequestQCHandoverSchema
    .pick({
        expected_version: true, idempotency_key: true, source_warehouse_slug: true, destination_warehouse_slug: true,
        occurred_on: true, notes: true, items: true,
    })
    .required({ expected_version: true })
    .superRefine(validateQCHandoverRequest);
const SubmitHandoverSchema = RequestQCHandoverSchema.pick({ expected_version: true, idempotency_key: true }).required({ expected_version: true });
const CancelHandoverSchema = RequestQCHandoverSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ expected_version: true, reason: true });

handoverRoute.get("/", requirePerm(PERMISSIONS.qc.handoverRead), validate("query", QueryQCHandoverSchema), listHandler);
handoverRoute.post("/", requirePerm(PERMISSIONS.qc.handoverWrite), validate("json", CreateHandoverSchema), createHandler);
handoverRoute.get("/:slug", requirePerm(PERMISSIONS.qc.handoverRead), validate("param", ParamQCHandoverSchema), detailHandler);
handoverRoute.patch("/:slug", requirePerm(PERMISSIONS.qc.handoverWrite), validate("param", ParamQCHandoverSchema), validate("json", ReviseHandoverSchema), reviseHandler);
handoverRoute.post("/:slug/submit", requirePerm(PERMISSIONS.qc.handoverSubmit), validate("param", ParamQCHandoverSchema), validate("json", SubmitHandoverSchema), submitHandler);
handoverRoute.post("/:slug/cancel", requirePerm(PERMISSIONS.qc.handoverCancel), validate("param", ParamQCHandoverSchema), validate("json", CancelHandoverSchema), cancelHandler);

export default handoverRoute;
