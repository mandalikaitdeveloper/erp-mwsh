import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamQCIncomingSchema,
    QCIncomingItemInputSchema,
    QueryQCIncomingSamplingPlansSchema,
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
    samplingPlansHandler,
    updateHandler,
} from "./incoming.controller.js";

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
    .pick({ expected_version: true, expected_po_version: true, idempotency_key: true, correction_kind: true, source_event_slug: true, reason: true, count_items: true })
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

// S06 (QA Q6): the largest decision body is about 1.7 MB: 100 decision lots, each with a slug of 255, a reason of 500,
// and its own note of 2,000 characters, every character an escaped control character (6 bytes). The other writes are
// smaller. The 2 MiB limit keeps a margin above that. A larger body is refused with 413 before it is parsed.
const INCOMING_MAX_BODY_BYTES = 2 * 1024 * 1024;
const incomingBodyLimit = bodyLimit({
    maxSize: INCOMING_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 2 MB"); },
});

incomingRoute.get("/", requirePerm(PERMISSIONS.qc.incomingRead), validate("query", QueryQCIncomingSchema), listHandler);
incomingRoute.post("/", requirePerm(PERMISSIONS.qc.incomingCreate), incomingBodyLimit, validate("json", CreateIncomingSchema), createHandler);
incomingRoute.get("/:slug", requirePerm(PERMISSIONS.qc.incomingRead), validate("param", ParamQCIncomingSchema), detailHandler);
// sampling-standard-simplify api.md: the choose key and the read key; the service checks the PO category grant (S05).
incomingRoute.get(
    "/:slug/sampling-plans",
    requirePerm(PERMISSIONS.qc.incomingRead),
    requirePerm(PERMISSIONS.qc.incomingSamplingChoose),
    validate("param", ParamQCIncomingSchema),
    validate("query", QueryQCIncomingSamplingPlansSchema),
    samplingPlansHandler,
);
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

incomingRoute.post(
    "/:slug/receive",
    requirePerm(PERMISSIONS.qc.incomingReceive),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", ReceiveIncomingSchema),
    receiveHandler,
);

incomingRoute.post(
    "/:slug/counts",
    requirePerm(PERMISSIONS.qc.incomingCount),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", CountIncomingSchema),
    countHandler,
);
incomingRoute.post(
    "/:slug/decisions",
    requirePerm(PERMISSIONS.qc.incomingDecide),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", DecideIncomingSchema),
    decisionHandler,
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

export default incomingRoute;
