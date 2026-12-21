import {
  QueryQCPenyerahanLotSchema, QueryQCPenyerahanSchema, ResponseQCPenyerahanLotListSchema, ResponseQCPenyerahanListSchema, ResponseQCPenyerahanSchema,
} from "@erp/shared/qc/penyerahan/penyerahan.schema";
import { wireItemFields } from "../qc.fixtures";

// Wire rows of "Siap Diserahkan" and of a document. Dates stay ISO strings, as apiFetch returns them.
type Wire = Record<string, unknown>;
export const RM_WAREHOUSE = { slug: "wh-rm", name: "Kandangan", kind: "RM" };
export const FG_WAREHOUSE = { slug: "wh-fg", name: "Gudang FG", kind: "FG" };

/** The lot of AC11: 1.000 counted, REJECT 3, samples 15, and 982 left. */
export const wireReadyLot = (fields: Wire = {}): Wire => ({
  slug: "lot-0012", lot_code: "LOT-0012", version: 4, supplier_batch: "B-77", incoming: { slug: "inc-1", incoming_number: "QCI-2026-0001" },
  po: { slug: "po-1", po_number: "PO-0012" }, supplier: { slug: "sup-1", name: "PT Pemasok" },
  ...wireItemFields({ sku: "RM01", name: "BOX PARFUM", unit: "Pcs" }), item_unit_qty: 982, destination_warehouse: RM_WAREHOUSE, status: "RELEASE", accepted_qty: 1000, reject_qty: 3, issued_qty: 15, sent_qty: 0, handed_over_qty: 0,
  available_qty: 982, holds: [], ...fields,
});
export const wireHoldLot = (ba_file_count = 0, fields: Wire = {}): Wire => wireReadyLot({
  slug: "lot-0013", lot_code: "LOT-0013", version: 2, ...wireItemFields({ sku: "RM02", name: "TUTUP BOTOL", unit: "Pcs" }), item_unit_qty: 1000, status: "WAITING", accepted_qty: 1000,
  reject_qty: 0, issued_qty: 0, available_qty: 0, holds: [{ owner: "DECISION", slug: "qcd-hold", ba_number: "BAH-202612-00001", held_qty: 1000, ba_file_count }], ...fields,
});
export const wireDocument = (fields: Wire = {}): Wire => ({
  slug: "qch-1", handover_number: "QCH-202612-00001", version: 1, status: "RECEIVED", occurred_on: "2026-12-16", source_warehouse: { slug: "wh-qc", name: "Gudang QC" },
  destination_warehouse: RM_WAREHOUSE, lot_count: 1, handed_over_by: "sari@example.com", received_by: "gudang@example.com",
  received_at: "2026-12-16T04:00:00.000Z", difference_reason: null, reversed_by: null, reversed_at: null, reverse_reason: null,
  created_at: "2026-12-16T03:00:00.000Z", ...fields,
});
export const wireLine = (fields: Wire = {}): Wire => ({
  slug: "qchi-1", lot: { slug: "lot-0012", lot_code: "LOT-0012", supplier_batch: "B-77" }, incoming_slug: "inc-1", po: { slug: "po-1", po_number: "PO-0012" },
  ...wireItemFields({ sku: "RM01", name: "BOX PARFUM", unit: "Pcs" }), item_unit_qty: 982, qty: 982, received_qty: 982, ...fields,
});
/** A document that waits for its warehouse (final-decision BR37). */
export const wireSent = (fields: Wire = {}): Wire => wireDocument({ status: "SENT", received_by: null, received_at: null, can_receive: false, items: [wireLine({ received_qty: null })], ...fields });
export const wireReversed = (fields: Wire = {}): Wire => wireDocument({
  status: "REVERSED", version: 2, reversed_by: "kepala@example.com", reversed_at: "2026-12-16T05:00:00.000Z", reverse_reason: "Salah gudang", ...fields,
});

export const wireLots = (items: Wire[], total = items.length): Wire => ({ items, total, page: 1, take: 25, query: QueryQCPenyerahanLotSchema.parse({}) });
export const wireDocuments = (items: Wire[], total = items.length): Wire => ({ items, total, page: 1, take: 25, query: QueryQCPenyerahanSchema.parse({}) });
export const lotPage = (...args: Parameters<typeof wireLots>) => ResponseQCPenyerahanLotListSchema.parse(wireLots(...args));
export const documentPage = (...args: Parameters<typeof wireDocuments>) => ResponseQCPenyerahanListSchema.parse(wireDocuments(...args));
export const documentOf = (fields: Wire = {}) => ResponseQCPenyerahanSchema.parse(wireDocument({ items: [wireLine()], ...fields }));
