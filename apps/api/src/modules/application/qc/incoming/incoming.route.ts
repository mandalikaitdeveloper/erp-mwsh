import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { QCIncomingCorrectionKindEnumSchema } from "@erp/shared/enums";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { multipartFilesBodyLimit } from "./internal/incoming-multipart.shared.js";
import {
    ParamQCIncomingSchema,
    QCIncomingItemInputSchema,
    QueryQCIncomingSchema,
    RequestQCIncomingCountCorrectionSchema,
    RequestQCIncomingCountSchema,
    RequestQCIncomingSchema,
    validateQCIncomingRequest,
} from "./incoming.schema.js";
import {
    cancelHandler,
    correctionHandler,
    countHandler,
    createHandler,
    detailHandler,
    listDestinationWarehousesHandler,
    listHandler,
    receiveHandler,
    updateHandler,
} from "./incoming.controller.js";
import incomingDecisionRoute from "./incoming.decision.route.js";

const incomingRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Routes pick and require the fields of one operation from the shared base, then apply the cross-field helper.
const ArrivalItemSchema = QCIncomingItemInputSchema.pick({ po_item_slug: true, sj_qty: true }).required({ sj_qty: true });
const ArrivalItemsSchema = z.array(ArrivalItemSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item");
const CreateIncomingSchema = RequestQCIncomingSchema
    .pick({
        po_slug: true, expected_po_version: true, idempotency_key: true, sj_number: true, sj_date: true,
        qc_warehouse_slug: true, destination_warehouse_slug: true, notes: true,
    })
    .required({ po_slug: true, expected_po_version: true, sj_number: true, sj_date: true, qc_warehouse_slug: true })
    .extend({ items: ArrivalItemsSchema })
    .superRefine(validateQCIncomingRequest);
const UpdateIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, idempotency_key: true, sj_number: true, sj_date: true, qc_warehouse_slug: true, notes: true })
    .required({ expected_version: true })
    .extend({ items: ArrivalItemsSchema.optional() })
    .superRefine(validateQCIncomingRequest);
// RECEIVE corrections change the supplier coverage, so they carry the PO version. A DECISION correction changes none.
const CorrectOtherIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, expected_po_version: true, idempotency_key: true, source_event_slug: true, reason: true })
    .required({ expected_version: true, source_event_slug: true, reason: true })
    .extend({ correction_kind: QCIncomingCorrectionKindEnumSchema.exclude(["COUNT"]) })
    .superRefine((value, ctx) => {
        if (value.correction_kind !== "DECISION" && value.expected_po_version === undefined) {
            ctx.addIssue({ code: "custom", path: ["expected_po_version"], message: "Versi PO wajib untuk koreksi penerimaan" });
        }
    });
// Only a COUNT correction takes a replacement count, with the entry of a count request (lot-inspection BR14).
const CorrectIncomingSchema = z.discriminatedUnion("correction_kind", [RequestQCIncomingCountCorrectionSchema, CorrectOtherIncomingSchema]);
const CancelIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ expected_version: true, reason: true });

// S06 (QA Q6): the largest body of these writes is smaller than a decision body (incoming.decision.route.ts), so the
// 2 MiB limit keeps a margin. A larger body is refused with 413 before it is parsed.
const INCOMING_MAX_BODY_BYTES = 2 * 1024 * 1024;
const incomingBodyLimit = bodyLimit({
    maxSize: INCOMING_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 2 MB"); },
});

incomingRoute.get("/", requirePerm(PERMISSIONS.qc.incomingRead), validate("query", QueryQCIncomingSchema), listHandler);
incomingRoute.post("/", requirePerm(PERMISSIONS.qc.incomingCreate), incomingBodyLimit, validate("json", CreateIncomingSchema), createHandler);
// FS01-B1: static path, registered before `/:slug`. Guard is the receive key only (BR14, S01).
incomingRoute.get("/destination-warehouses", requirePerm(PERMISSIONS.qc.incomingReceive), listDestinationWarehousesHandler);
incomingRoute.get("/:slug", requirePerm(PERMISSIONS.qc.incomingRead), validate("param", ParamQCIncomingSchema), detailHandler);
incomingRoute.patch(
    "/:slug",
    requirePerm(PERMISSIONS.qc.incomingCreate),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", UpdateIncomingSchema),
    updateHandler,
);
incomingRoute.post(
    "/:slug/cancel",
    requirePerm(PERMISSIONS.qc.incomingCancel),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", CancelIncomingSchema),
    cancelHandler,
);

// T26: the receive is multipart (api.md → Receive request). The body is bounded before it is parsed (S06, S22).
incomingRoute.post(
    "/:slug/receive",
    requirePerm(PERMISSIONS.qc.incomingReceive),
    validate("param", ParamQCIncomingSchema),
    multipartFilesBodyLimit(),
    receiveHandler,
);

incomingRoute.post(
    "/:slug/counts",
    requirePerm(PERMISSIONS.qc.incomingCount),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", RequestQCIncomingCountSchema),
    countHandler,
);
incomingRoute.post(
    "/:slug/corrections",
    // BR15: the gate is the union; the service checks the key of the correction kind before any write.
    requireAnyPerm(PERMISSIONS.qc.incomingCorrect, PERMISSIONS.qc.incomingCount),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", CorrectIncomingSchema),
    correctionHandler,
);

// The decision part has its own route file: the plans of a chosen version and the quality decisions.
incomingRoute.route("/", incomingDecisionRoute);

export default incomingRoute;
