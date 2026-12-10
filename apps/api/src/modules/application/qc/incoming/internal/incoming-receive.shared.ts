import { z } from "zod";
import { QCIncomingItemInputSchema, RequestQCIncomingSchema, validateQCIncomingRequest } from "../incoming.schema.js";

// Receive payload (multipart part `payload`). The route requires the SJ number and the SJ date (BR4). The service
// keeps the stored values when a caller omits them (N2).
const ReceiveItemSchema = QCIncomingItemInputSchema
    .pick({ po_item_slug: true, received_qty: true, over_receipt_reason: true, supplier_batch: true, destination_warehouse_slug: true })
    .required({ received_qty: true });

export const ReceiveIncomingPayloadSchema = RequestQCIncomingSchema
    .pick({
        expected_version: true, expected_po_version: true, idempotency_key: true, received_on: true, notes: true,
        sj_number: true, sj_date: true,
    })
    .required({ expected_version: true, expected_po_version: true, received_on: true, sj_number: true, sj_date: true })
    .extend({ items: z.array(ReceiveItemSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item") })
    .superRefine(validateQCIncomingRequest);
