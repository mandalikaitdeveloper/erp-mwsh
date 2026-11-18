import { Hono } from "hono";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { ParamQCHandoverSchema, QueryQCHandoverSchema, RequestQCHandoverSchema, validateQCHandoverRequest } from "./handover.schema.js";
import {
    approveQcHandler,
    approveRmHandler,
    cancelHandler,
    createHandler,
    detailHandler,
    listHandler,
    printDataHandler,
    receiveHandler,
    rejectHandler,
    reverseHandler,
    reviseHandler,
    submitHandler,
} from "./handover.controller.js";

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
// Approve and reject act on one revision; a newer revision refuses the decision.
const DecideHandoverSchema = RequestQCHandoverSchema
    .pick({ expected_version: true, expected_revision: true, idempotency_key: true })
    .required({ expected_version: true, expected_revision: true });
const RejectHandoverSchema = RequestQCHandoverSchema
    .pick({ expected_version: true, expected_revision: true, idempotency_key: true, reason: true })
    .required({ expected_version: true, expected_revision: true, reason: true });
// Receive: received_by is the server actor; surrendered_by_user_slug is the account id of an active user.
const ReceiveHandoverSchema = RequestQCHandoverSchema
    .pick({ expected_version: true, expected_revision: true, idempotency_key: true, surrendered_by_user_slug: true, items: true })
    .required({ expected_version: true, expected_revision: true, surrendered_by_user_slug: true })
    .superRefine(validateQCHandoverRequest);
const ReverseHandoverSchema = RequestQCHandoverSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true, physical_return_confirmed: true })
    .required({ expected_version: true, reason: true, physical_return_confirmed: true });
const CancelHandoverSchema = RequestQCHandoverSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ expected_version: true, reason: true });

handoverRoute.get("/", requirePerm(PERMISSIONS.qc.handoverRead), validate("query", QueryQCHandoverSchema), listHandler);
handoverRoute.post("/", requirePerm(PERMISSIONS.qc.handoverWrite), forbidActAs, validate("json", CreateHandoverSchema), createHandler);
handoverRoute.get("/:slug", requirePerm(PERMISSIONS.qc.handoverRead), validate("param", ParamQCHandoverSchema), detailHandler);
handoverRoute.patch("/:slug", requirePerm(PERMISSIONS.qc.handoverWrite), validate("param", ParamQCHandoverSchema), validate("json", ReviseHandoverSchema), reviseHandler);
handoverRoute.post("/:slug/submit", requirePerm(PERMISSIONS.qc.handoverSubmit), forbidActAs, validate("param", ParamQCHandoverSchema), validate("json", SubmitHandoverSchema), submitHandler);
handoverRoute.post("/:slug/cancel", requirePerm(PERMISSIONS.qc.handoverCancel), validate("param", ParamQCHandoverSchema), validate("json", CancelHandoverSchema), cancelHandler);

handoverRoute.post("/:slug/approve-qc", requirePerm(PERMISSIONS.qc.handoverApproveQc), forbidActAs, validate("param", ParamQCHandoverSchema), validate("json", DecideHandoverSchema), approveQcHandler);
handoverRoute.post("/:slug/approve-rm", requirePerm(PERMISSIONS.qc.handoverApproveRm), forbidActAs, validate("param", ParamQCHandoverSchema), validate("json", DecideHandoverSchema), approveRmHandler);
// Reject: the route admits either stage key; the service requires the key of the active stage.
handoverRoute.post(
    "/:slug/reject",
    requireAnyPerm(PERMISSIONS.qc.handoverApproveQc, PERMISSIONS.qc.handoverApproveRm),
    forbidActAs,
    validate("param", ParamQCHandoverSchema),
    validate("json", RejectHandoverSchema),
    rejectHandler,
);

handoverRoute.post("/:slug/receive", requirePerm(PERMISSIONS.qc.handoverReceive), forbidActAs, validate("param", ParamQCHandoverSchema), validate("json", ReceiveHandoverSchema), receiveHandler);
handoverRoute.post("/:slug/reverse", requirePerm(PERMISSIONS.qc.handoverReverse), validate("param", ParamQCHandoverSchema), validate("json", ReverseHandoverSchema), reverseHandler);
// Print data needs read and print (contract §5).
handoverRoute.get(
    "/:slug/print-data",
    requirePerm(PERMISSIONS.qc.handoverRead),
    requirePerm(PERMISSIONS.qc.handoverPrint),
    validate("param", ParamQCHandoverSchema),
    printDataHandler,
);

export default handoverRoute;
