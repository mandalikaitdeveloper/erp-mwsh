import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { PERMISSIONS, type PermissionKey } from "@erp/shared/rbac/permissions";
import { PayloadTooLargeError } from "../../../../lib/errors.js";
import { validate } from "../../../../lib/validator.js";
import { forbidActAs } from "../../../../middleware/act-as.js";
import { requireAnyPerm, requirePerm } from "../../../../middleware/permission.js";
import type { RequestUser } from "../../../../types/index.js";
import {
    ParamStockTransferReceiptSchema, ParamStockTransferResolutionSchema, ParamStockTransferSchema,
    QueryStockTransferItemOptionSchema, QueryStockTransferOutletItemOptionSchema, QueryStockTransferOutletWarehouseOptionSchema,
    QueryStockTransferPrintSchema, QueryStockTransferSchema, QueryStockTransferWarehouseOptionSchema,
    RequestStockTransferActionSchema, RequestStockTransferPrepareSchema, RequestStockTransferReceiptSchema,
    RequestStockTransferOutletReceiptSchema, RequestStockTransferReservationReductionSchema, RequestStockTransferResolutionSchema, RequestStockTransferSchema,
    validateStockTransferEnds, validateStockTransferLines,
} from "./transfer.schema.js";
import {
    approveLossHandler, approveReceiptHandler, approveSendHandler, cancelHandler, cancelResolutionHandler, confirmReturnHandler,
    createHandler, detailHandler, editHandler, itemOptionsHandler, listHandler, prepareHandler, printHandler,
    outletItemOptionsHandler, outletReceiptHandler, outletWarehouseOptionsHandler, recordResolutionHandler, reduceReservationHandler, rejectLossHandler, rejectReceiptHandler, rejectSendHandler, requestSendHandler, saveReceiptHandler,
    sendHandler, submitHandler, warehouseOptionsHandler,
} from "./transfer.controller.js";
import policyRoute from "./policy/policy.route.js";
import { ANY_TRANSFER_KEYS } from "./internal/transfer.shared.js";

const P = PERMISSIONS.warehouse;
// BR85: the outlet key acts on the outlet steps. A route that serves both a Kiriman (Warehouse key) and a Retur (outlet key) accepts either; the
// service reads the transfer and decides (ADR 0028 D6): the outlet key never acts on a Warehouse step.
const O = PERMISSIONS.outlet.itemStockTransfer;
// Any of the eight transfer keys: a screen that an action key opens can then read what it shows (api.md).
const ANY_TRANSFER_KEY: PermissionKey[] = [...ANY_TRANSFER_KEYS];
// BR85: the outlet read key opens the list and the detail of the transfers with an outlet end; the service limits an outlet-only actor to those.
const O_READ = PERMISSIONS.outlet.itemStockRead;

// One schema per operation (H02, D12): the shared base schemas keep the optional keys so each route narrows them.
// A write on an existing transfer needs expected_version; a plain action takes no reason; a reason action needs one.
// S7f: each end is a Warehouse slug or an outlet slug, exactly one per side (`validateStockTransferEnds`, L397).
const CreateTransferSchema = RequestStockTransferSchema
    .pick({
        entity_type: true, source_warehouse_slug: true, destination_warehouse_slug: true, source_outlet_slug: true, destination_outlet_slug: true,
        notes: true, items: true, idempotency_key: true,
    })
    .required({ entity_type: true, items: true })
    .superRefine(validateStockTransferEnds)
    .superRefine(validateStockTransferLines);
const EditTransferSchema = RequestStockTransferSchema.required({ expected_version: true }).superRefine(validateStockTransferEnds).superRefine(validateStockTransferLines);
const PrepareTransferSchema = RequestStockTransferPrepareSchema.required({ items: true, expected_version: true }).superRefine(validateStockTransferLines);
const RequestSendSchema = RequestStockTransferPrepareSchema.required({ expected_version: true }).superRefine(validateStockTransferLines);
const PlainActionSchema = RequestStockTransferActionSchema.pick({ expected_version: true, idempotency_key: true }).required({ expected_version: true });
const ReasonActionSchema = RequestStockTransferActionSchema.required({ expected_version: true, reason: true });

// S06, S22 (T14 F3): the largest valid body is about 25 KB (100 lines, notes of 2,000 characters with escapes). A larger body
// is refused before it is parsed. It comes after `forbidActAs` and before `validate`.
const TRANSFER_MAX_BODY_BYTES = 64 * 1024;
const transferBodyLimit = bodyLimit({
    maxSize: TRANSFER_MAX_BODY_BYTES,
    onError: () => { throw new PayloadTooLargeError("Body permintaan melebihi 64 KB"); },
});

const transferRoute = new Hono<{ Variables: { user: RequestUser } }>();

// Every write route refuses an act-as session (act-as BR7, F1 of the security review): the actor rules read the account id.
// Static paths first: they must match before /:slug.
transferRoute.route("/settings", policyRoute);
transferRoute.get("/warehouse-options", requireAnyPerm(...ANY_TRANSFER_KEY), validate("query", QueryStockTransferWarehouseOptionSchema), warehouseOptionsHandler);
transferRoute.get("/item-options", requirePerm(P.transferWrite), validate("query", QueryStockTransferItemOptionSchema), itemOptionsHandler);
// BR78: the pickers of a Retur. The outlet key opens them (the form is the outlet's); the Warehouses that supply an outlet and the RETURN Sisa of its items.
transferRoute.get("/outlet-warehouse-options", requirePerm(O), validate("query", QueryStockTransferOutletWarehouseOptionSchema), outletWarehouseOptionsHandler);
transferRoute.get("/outlet-item-options", requirePerm(O), validate("query", QueryStockTransferOutletItemOptionSchema), outletItemOptionsHandler);

transferRoute.get("/", requireAnyPerm(P.transferRead, O_READ), validate("query", QueryStockTransferSchema), listHandler);
transferRoute.post("/", requireAnyPerm(P.transferWrite, O), forbidActAs, transferBodyLimit, validate("json", CreateTransferSchema), createHandler);

transferRoute.get("/:slug", requireAnyPerm(...ANY_TRANSFER_KEY, O_READ), validate("param", ParamStockTransferSchema), detailHandler);
transferRoute.get("/:slug/print", requirePerm(P.transferRead), validate("param", ParamStockTransferSchema), validate("query", QueryStockTransferPrintSchema), printHandler);
transferRoute.put("/:slug", requireAnyPerm(P.transferWrite, O), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", EditTransferSchema), editHandler);

transferRoute.post("/:slug/submit", requirePerm(P.transferWrite), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", PlainActionSchema), submitHandler);
transferRoute.post("/:slug/cancel", requireAnyPerm(P.transferWrite, O), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", ReasonActionSchema), cancelHandler);
// BR54: "Kurangi reservasi" uses the cancel key (`warehouse:transfer:write`) and the source Warehouse scope (checked in the service).
transferRoute.post("/:slug/reservation-reductions", requireAnyPerm(P.transferWrite, O), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", RequestStockTransferReservationReductionSchema), reduceReservationHandler);
transferRoute.post("/:slug/prepare", requirePerm(P.transferPrepare), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", PrepareTransferSchema), prepareHandler);
transferRoute.post("/:slug/request-send", requirePerm(P.transferPrepare), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", RequestSendSchema), requestSendHandler);
transferRoute.post("/:slug/approve", requirePerm(P.transferApproveSend), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", PlainActionSchema), approveSendHandler);
transferRoute.post("/:slug/reject", requirePerm(P.transferApproveSend), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", ReasonActionSchema), rejectSendHandler);
transferRoute.post("/:slug/send", requireAnyPerm(P.transferSend, O), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", PlainActionSchema), sendHandler);

transferRoute.post("/:slug/receipts", requirePerm(P.transferReceive), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", RequestStockTransferReceiptSchema.superRefine(validateStockTransferLines)), saveReceiptHandler);
// BR77: the outlet receives a Kiriman in one step with its own key and no approval.
transferRoute.post("/:slug/outlet-receipt", requirePerm(O), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", RequestStockTransferOutletReceiptSchema), outletReceiptHandler);
transferRoute.post("/:slug/receipts/:receipt/approve", requirePerm(P.transferApproveReceive), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferReceiptSchema), validate("json", PlainActionSchema), approveReceiptHandler);
transferRoute.post("/:slug/receipts/:receipt/reject", requirePerm(P.transferApproveReceive), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferReceiptSchema), validate("json", ReasonActionSchema), rejectReceiptHandler);

transferRoute.post("/:slug/resolutions", requirePerm(P.transferReceive), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferSchema), validate("json", RequestStockTransferResolutionSchema), recordResolutionHandler);
transferRoute.post("/:slug/resolutions/:id/confirm", requireAnyPerm(P.transferSend, O), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferResolutionSchema), validate("json", PlainActionSchema), confirmReturnHandler);
transferRoute.post("/:slug/resolutions/:id/approve", requirePerm(P.transferApproveLoss), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferResolutionSchema), validate("json", PlainActionSchema), approveLossHandler);
transferRoute.post("/:slug/resolutions/:id/reject", requirePerm(P.transferApproveLoss), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferResolutionSchema), validate("json", ReasonActionSchema), rejectLossHandler);
transferRoute.post("/:slug/resolutions/:id/cancel", requirePerm(P.transferReceive), forbidActAs, transferBodyLimit, validate("param", ParamStockTransferResolutionSchema), validate("json", PlainActionSchema), cancelResolutionHandler);

export default transferRoute;
