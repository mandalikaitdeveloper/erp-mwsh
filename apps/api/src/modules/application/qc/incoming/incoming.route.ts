import { Hono } from "hono";
import { z } from "zod";
import { QCIncomingCorrectionKindEnumSchema } from "@erp/shared/enums";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import { validate } from "../../../../lib/validator.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import { incomingBodyLimit, multipartFilesBodyLimit } from "./internal/incoming-multipart.shared.js";
import {
    ParamQCCountHoldActionSchema,
    ParamQCDecisionHoldActionSchema,
    ParamQCIncomingSchema,
    QCIncomingItemInputSchema,
    QCInternalBatchSuggestionQuerySchema,
    QueryQCIncomingSchema,
    RequestQCHoldActionSchema,
    RequestQCIncomingCountCorrectionSchema,
    RequestQCIncomingCountSchema,
    RequestQCIncomingFullInspectionSchema,
    RequestQCIncomingSchema,
    RequestQCIncomingSupplierBatchSchema,
    validateQCIncomingRequest,
    validateQCSupplierBatchRequest,
} from "./incoming.schema.js";
import {
    cancelHandler,
    correctionHandler,
    countHandler,
    countHoldActionHandler,
    createHandler,
    decisionHoldActionHandler,
    detailHandler,
    fullInspectionHandler,
    internalBatchSuggestionHandler,
    listDestinationWarehousesHandler,
    listHandler,
    receiveHandler,
    supplierBatchHandler,
    updateHandler,
} from "./incoming.controller.js";
import incomingDecisionRoute from "./incoming.decision.route.js";

const incomingRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Routes pick and require the fields of one operation from the shared base, then apply the cross-field helper.
const ArrivalItemSchema = QCIncomingItemInputSchema.pick({ po_item_slug: true, delivery_note_qty: true }).required({ delivery_note_qty: true });
const ArrivalItemsSchema = z.array(ArrivalItemSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item");
const CreateIncomingSchema = RequestQCIncomingSchema
    .pick({
        po_slug: true, expected_po_version: true, idempotency_key: true, delivery_note_number: true, delivery_note_date: true,
        qc_warehouse_slug: true, destination_warehouse_slug: true, notes: true,
    })
    .required({ po_slug: true, expected_po_version: true, delivery_note_number: true, delivery_note_date: true, qc_warehouse_slug: true })
    .extend({ items: ArrivalItemsSchema })
    .superRefine(validateQCIncomingRequest);
const UpdateIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, idempotency_key: true, delivery_note_number: true, delivery_note_date: true, qc_warehouse_slug: true, notes: true })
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
// Ubah Terima Fisik: the internal batch number needs a marked line (BR61). The web form omits the key, so the rule lives here.
const ChangeSupplierBatchSchema = RequestQCIncomingSupplierBatchSchema.superRefine(validateQCSupplierBatchRequest);
const CancelIncomingSchema = RequestQCIncomingSchema
    .pick({ expected_version: true, idempotency_key: true, reason: true })
    .required({ expected_version: true, reason: true });

incomingRoute.get("/", requirePerm(PERMISSIONS.qc.incomingRead), validate("query", QueryQCIncomingSchema), listHandler);
incomingRoute.post("/", requirePerm(PERMISSIONS.qc.incomingCreate), incomingBodyLimit, validate("json", CreateIncomingSchema), createHandler);
// FS01-B1: static path, registered before `/:slug`. Terima Fisik (BR14) and Keputusan Akhir (final-decision BR26) read it (S01).
incomingRoute.get("/destination-warehouses", requireAnyPerm(PERMISSIONS.qc.incomingReceive, PERMISSIONS.qc.incomingDecide), listDestinationWarehousesHandler);
incomingRoute.get("/:slug", requirePerm(PERMISSIONS.qc.incomingRead), validate("param", ParamQCIncomingSchema), detailHandler);
// The internal batch number suggestion (BR58, AB30): the key of Terima Fisik; the service checks the PO category read and receive keys.
incomingRoute.get(
    "/:slug/internal-batch-suggestion",
    requirePerm(PERMISSIONS.qc.incomingReceive),
    validate("param", ParamQCIncomingSchema),
    validate("query", QCInternalBatchSuggestionQuerySchema),
    internalBatchSuggestionHandler,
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

// T26: the receive is multipart (api.md → Receive request). The body is bounded before it is parsed (S06, S22).
incomingRoute.post(
    "/:slug/receive",
    requirePerm(PERMISSIONS.qc.incomingReceive),
    validate("param", ParamQCIncomingSchema),
    multipartFilesBodyLimit(),
    receiveHandler,
);

// Ubah Terima Fisik (final-decision BR41-BR47): the keys of Terima Fisik; the service checks the PO category read and receive keys
// (BR46). The same keys replace the internal SJ number with the strict object `sj` (BR68, BR71, AB36). The strict body refuses
// every other receive field (AB16); the body is bounded before it is parsed (S06, AB22).
incomingRoute.patch(
    "/:slug/supplier-batches",
    requirePerm(PERMISSIONS.qc.incomingReceive),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", ChangeSupplierBatchSchema),
    supplierBatchHandler,
);

incomingRoute.post(
    "/:slug/counts",
    requirePerm(PERMISSIONS.qc.incomingCount),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", RequestQCIncomingCountSchema),
    countHandler,
);
// full-inspection BR13, AB5: only Kepala QC, or another holder of the release key, moves a HOLD. The service checks the PO category read
// key and never asks for receive (AC16). The strict body refuses every value that the server computes (S10).
incomingRoute.post(
    "/:slug/full-inspections",
    requirePerm(PERMISSIONS.qc.incomingRelease),
    validate("param", ParamQCIncomingSchema),
    incomingBodyLimit,
    validate("json", RequestQCIncomingFullInspectionSchema),
    fullInspectionHandler,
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

// The texts of a HOLD (form-templates BR9): the keys of the signed BA upload. The service checks the PO category keys, read for a
// quality HOLD and read and receive for a quantity HOLD, and that the HOLD is of this Incoming (S05, AB4).
incomingRoute.patch(
    "/:slug/decisions/:decisionSlug/hold-action",
    requirePerm(PERMISSIONS.qc.incomingDecide),
    validate("param", ParamQCDecisionHoldActionSchema),
    incomingBodyLimit,
    validate("json", RequestQCHoldActionSchema),
    decisionHoldActionHandler,
);
incomingRoute.patch(
    "/:slug/counts/:countSlug/hold-action",
    requirePerm(PERMISSIONS.qc.incomingCount),
    validate("param", ParamQCCountHoldActionSchema),
    incomingBodyLimit,
    validate("json", RequestQCHoldActionSchema),
    countHoldActionHandler,
);

// The decision part has its own route file: the plans of a chosen version and the quality decisions.
incomingRoute.route("/", incomingDecisionRoute);

export default incomingRoute;
