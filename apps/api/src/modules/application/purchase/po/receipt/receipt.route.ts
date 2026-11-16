import { Hono } from "hono";
import { validate } from "../../../../../lib/validator.js";
import type { RequestUser } from "../../../../../types/index.js";
import { ParamPurchaseOrderSchema } from "../po.schema.js";
import {
  ParamPurchaseReceiptSchema,
  RequestPurchaseReceiptSchema,
} from "./receipt.schema.js";
import {
  RequestGeneralReceiptSchema,
  RequestReverseGeneralReceiptSchema,
} from "@erp/shared/purchase/receipt/general-receipt.schema";
import {
  createGeneralReceiptHandler,
  createReceiptHandler,
  reverseGeneralReceiptHandler,
  reverseReceiptHandler,
} from "./receipt.controller.js";
import { requireAnyPerm } from "../../../../../middleware/permission.js";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";

const receiptRoute = new Hono<{ Variables: { user: RequestUser } }>();

const CreateReceiptSchema = RequestPurchaseReceiptSchema.pick({
  expected_version: true,
  idempotency_key: true,
  receipt_date: true,
  items: true,
  notes: true,
}).required({
  expected_version: true,
  idempotency_key: true,
  receipt_date: true,
  items: true,
}).superRefine((value, ctx) => {
  const seen = new Set<string>();
  value.items.forEach((item, index) => {
    if (seen.has(item.po_item_slug)) {
      ctx.addIssue({
        code: "custom",
        path: ["items", index, "po_item_slug"],
        message: "PO item tidak boleh duplikat",
      });
    }
    seen.add(item.po_item_slug);
  });
});

const ReverseReceiptSchema = RequestPurchaseReceiptSchema.pick({
  expected_version: true,
  idempotency_key: true,
  receipt_item_slug: true,
  reason: true,
}).required({
  expected_version: true,
  idempotency_key: true,
  receipt_item_slug: true,
  reason: true,
}).strict();

receiptRoute.post(
  "/:slug/receipts",
  requireAnyPerm(PERMISSIONS.purchase.fragranceReceive, PERMISSIONS.purchase.importReceive, PERMISSIONS.purchase.localReceive),
  validate(
    "param",
    ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true }),
    400,
  ),
  validate("json", CreateReceiptSchema, 400),
  createReceiptHandler,
);

receiptRoute.post(
  "/receipts/:receipt_slug/reverse",
  requireAnyPerm(PERMISSIONS.purchase.fragranceReverse, PERMISSIONS.purchase.importReverse, PERMISSIONS.purchase.localReverse),
  validate(
    "param",
    ParamPurchaseReceiptSchema.pick({ receipt_slug: true }).required({
      receipt_slug: true,
    }),
    400,
  ),
  validate("json", ReverseReceiptSchema, 400),
  reverseReceiptHandler,
);

// General receipt (IM25): a PO line of a general item, no QC Incoming, no stock. The category key is
// checked again in the service against the supplier of the PO (the same rule as the receipts above).
receiptRoute.post(
  "/:slug/general-receipts",
  requireAnyPerm(PERMISSIONS.purchase.fragranceReceive, PERMISSIONS.purchase.importReceive, PERMISSIONS.purchase.localReceive),
  validate("param", ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true }), 400),
  validate("json", RequestGeneralReceiptSchema, 400),
  createGeneralReceiptHandler,
);

receiptRoute.post(
  "/:slug/general-receipts/:receipt_slug/reverse",
  requireAnyPerm(PERMISSIONS.purchase.fragranceReverse, PERMISSIONS.purchase.importReverse, PERMISSIONS.purchase.localReverse),
  validate(
    "param",
    ParamPurchaseOrderSchema.pick({ slug: true }).required({ slug: true })
      .extend(ParamPurchaseReceiptSchema.pick({ receipt_slug: true }).shape),
    400,
  ),
  validate("json", RequestReverseGeneralReceiptSchema, 400),
  reverseGeneralReceiptHandler,
);

export default receiptRoute;
