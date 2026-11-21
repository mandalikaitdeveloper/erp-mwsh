import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    QC_INCOMING_CREATE_MAX_TOTAL_BYTES,
    ParamQCIncomingSchema,
    QCIncomingItemInputSchema,
    QueryQCIncomingSchema,
    RequestQCIncomingSchema,
    validateQCIncomingRequest,
} from "./incoming.schema.js";
import {
    cancelHandler,
    correctionHandler,
    countHandler,
    createHandler,
    decisionHandler,
    detailHandler,
    listHandler,
    receiveHandler,
    updateHandler,
} from "./incoming.controller.js";

const incomingRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Routes pick and require the fields of one operation from the shared base, then apply the cross-field helper.
const ArrivalItemSchema = QCIncomingItemInputSchema.pick({ po_item_slug: true, sj_qty: true }).required({ sj_qty: true });
const ArrivalItemsSchema = z.array(ArrivalItemSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item");
// The create is multipart: the controller parses `payload` with RequestQCIncomingCreatePayloadSchema and hands the files to the service.
// The route limits the body before it is parsed: every file at its limit, 100 MiB in total, plus 1 MiB of multipart overhead (S06, S22).
const MAX_CREATE_BODY_BYTES = QC_INCOMING_CREATE_MAX_TOTAL_BYTES + 1024 * 1024;
const UpdateIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, idempotency_key: true, sj_number: true, sj_date: true, qc_warehouse_slug: true, notes: true })
    .required({ expected_version: true })
    .extend({ items: ArrivalItemsSchema.optional() })
    .superRefine(validateQCIncomingRequest);
// Receive: every row has a positive received_qty; rows of one PO item differ by supplier batch.
const ReceiveItemSchema = QCIncomingItemInputSchema
    .pick({ po_item_slug: true, received_qty: true, over_receipt_reason: true, supplier_batch: true })
    .required({ received_qty: true });
const ReceiveIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, expected_po_version: true, idempotency_key: true, received_on: true, notes: true })
    .required({ expected_version: true, expected_po_version: true, received_on: true })
    .extend({ items: z.array(ReceiveItemSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item") })
    .superRefine(validateQCIncomingRequest);
const CountIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, expected_po_version: true, idempotency_key: true, count_items: true })
    .required({ expected_version: true, expected_po_version: true, count_items: true })
    .superRefine(validateQCIncomingRequest);
const DecideIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, idempotency_key: true, decision_items: true })
    .required({ expected_version: true, decision_items: true })
    .superRefine(validateQCIncomingRequest);
// RECEIVE and COUNT corrections change the supplier coverage, so they carry the PO version.
const CorrectIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, expected_po_version: true, idempotency_key: true, correction_kind: true, source_event_slug: true, reason: true })
    .required({ expected_version: true, correction_kind: true, source_event_slug: true, reason: true })
    .superRefine((value, ctx) => {
        validateQCIncomingRequest(value, ctx);
        if (value.correction_kind !== "DECISION" && value.expected_po_version === undefined) {
            ctx.addIssue({ code: "custom", path: ["expected_po_version"], message: "Versi PO wajib untuk koreksi penerimaan atau hitung" });
        }
    });
const CancelIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ expected_version: true, reason: true });

incomingRoute.get("/", requirePerm(PERMISSIONS.qc.incomingRead), validate("query", QueryQCIncomingSchema), listHandler);
incomingRoute.post(
    "/",
    requirePerm(PERMISSIONS.qc.incomingCreate),
    bodyLimit({ maxSize: MAX_CREATE_BODY_BYTES, onError: () => { throw new PayloadTooLargeError("Total ukuran file maksimal 100 MB", "DOCUMENT_FILE_TOO_LARGE"); } }),
    createHandler,
);
incomingRoute.get("/:slug", requirePerm(PERMISSIONS.qc.incomingRead), validate("param", ParamQCIncomingSchema), detailHandler);
incomingRoute.patch(
    "/:slug",
    requirePerm(PERMISSIONS.qc.incomingCreate),
    validate("param", ParamQCIncomingSchema),
    validate("json", UpdateIncomingSchema),
    updateHandler,
);
incomingRoute.post(
    "/:slug/cancel",
    requirePerm(PERMISSIONS.qc.incomingCancel),
    validate("param", ParamQCIncomingSchema),
    validate("json", CancelIncomingSchema),
    cancelHandler,
);

incomingRoute.post(
    "/:slug/receive",
    requirePerm(PERMISSIONS.qc.incomingReceive),
    validate("param", ParamQCIncomingSchema),
    validate("json", ReceiveIncomingSchema),
    receiveHandler,
);

incomingRoute.post(
    "/:slug/counts",
    requirePerm(PERMISSIONS.qc.incomingCount),
    validate("param", ParamQCIncomingSchema),
    validate("json", CountIncomingSchema),
    countHandler,
);
incomingRoute.post(
    "/:slug/decisions",
    requirePerm(PERMISSIONS.qc.incomingDecide),
    validate("param", ParamQCIncomingSchema),
    validate("json", DecideIncomingSchema),
    decisionHandler,
);
incomingRoute.post(
    "/:slug/corrections",
    requirePerm(PERMISSIONS.qc.incomingCorrect),
    validate("param", ParamQCIncomingSchema),
    validate("json", CorrectIncomingSchema),
    correctionHandler,
);

export default incomingRoute;
