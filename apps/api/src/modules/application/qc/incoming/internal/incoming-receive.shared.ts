import { z } from "zod";
import { QCIncomingItemInputSchema, RequestQCIncomingSchema, validateQCIncomingRequest } from "../incoming.schema.js";

// Receive payload (multipart part `payload`). The SJ number and the SJ date are optional (final-decision BR24). The service keeps
// the stored values when a caller omits them (N2). `delivery_note_number_absent` is "Tidak ada nomor SJ" (BR63–BR66); the shared rule refuses it
// with an SJ field or without the internal number (AB32).
const ReceiveItemSchema = QCIncomingItemInputSchema
    .pick({
        po_item_slug: true, received_qty: true, over_receipt_reason: true, confirm_over_tolerance: true, supplier_batch: true,
        supplier_batch_absent: true, destination_warehouse_slug: true, packing_lines: true,
    })
    .required({ received_qty: true });

/** 100 items with 20 box lines each are about 100 KB of JSON (S22). */
export const RECEIVE_MAX_PAYLOAD_BYTES = 128 * 1024;

export const ReceiveIncomingPayloadSchema = RequestQCIncomingSchema
    .pick({
        expected_version: true, expected_po_version: true, idempotency_key: true, received_on: true, notes: true,
        delivery_note_number: true, delivery_note_date: true, delivery_note_number_absent: true, internal_batch_number: true,
    })
    .required({ expected_version: true, expected_po_version: true, received_on: true })
    .extend({ items: z.array(ReceiveItemSchema).min(1, "Minimal 1 item").max(100, "Maksimal 100 item") })
    .superRefine(validateQCIncomingRequest);
