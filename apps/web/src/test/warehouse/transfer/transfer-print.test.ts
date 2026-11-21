import { describe, expect, it } from "vitest";
import { ResponseStockTransferPrintDataSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import { renderTransferPrintHtml } from "@/features/warehouse/transfer/transfer-print";

const transfer = {
  slug: "trf-a", document_number: "TRF-001", entity_type: "FG", status: "COMPLETED", version: 2,
  source_warehouse: { slug: "warehouse-a", name: "Gudang <Asal>" }, destination_warehouse: { slug: "warehouse-b", name: "Gudang Tujuan" },
  notes: "Catatan & bukti", send_approval_required: false, sent_by: { id: "user-a", email: "a@example.test", name: "Petugas <A>" }, sent_at: new Date("2026-01-02T00:00:00Z"), send_posting_group_id: null,
  cancel_reason: null, cancelled_by: null, cancelled_at: null, created_by: "admin", created_at: new Date("2026-01-01T00:00:00Z"), updated_at: new Date("2026-01-02T00:00:00Z"),
  summary: { line_count: 1, total_requested: 3, total_prepared: 3, total_sent: 3, total_open: 0 },
  items: [{ id: "00000000-0000-4000-8000-000000000001", item: { slug: "barang-a", code: "FG-1", name: "Karton <Kuat>" }, stock_condition: "GOOD", requested_qty: 3, prepared_qty: 3, sent_qty: 3, received_qty: 3, returned_qty: 0, lost_qty: 0, pending_qty: 0, free_qty: 0 }],
  receipts: [], resolutions: [], timeline: [],
};
const base = { transfer, generated_at: new Date("2026-01-03T00:00:00Z") };
const actor = { id: "user-a", email: "a@example.test", name: "Petugas" };

describe("renderTransferPrintHtml", () => {
  it("escapes packing list and prints requested and prepared columns", () => {
    const html = renderTransferPrintHtml(ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "PACKING_LIST" }));
    expect(html).toContain("Gudang &lt;Asal&gt;");
    expect(html).toContain("Karton &lt;Kuat&gt;");
    expect(html).toContain("Diminta");
    expect(html).toContain("Disiapkan");
    expect(html).not.toContain("Gudang <Asal>");
  });
  it("escapes delivery note values and prints sent column", () => {
    const html = renderTransferPrintHtml(ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "DELIVERY_NOTE" }));
    expect(html).toContain("Dikirim");
    expect(html).toContain("Petugas &lt;A&gt;");
    expect(html).not.toContain("Petugas <A>");
  });
  it("escapes receipt proof values and prints sent, received, and remaining quantities", () => {
    const checkedBy = { ...actor, name: "Penerima <B>" };
    const receipt = ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "RECEIPT_PROOF", receipt: { id: "00000000-0000-4000-8000-000000000002", sequence: 1, status: "ACCEPTED", approval_required: false, checked_by: checkedBy, decided_by: actor, decided_at: new Date("2026-01-03T00:00:00Z"), reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z"), items: [{ line_id: "00000000-0000-4000-8000-000000000001", qty: 3 }] } });
    const html = renderTransferPrintHtml(receipt);
    expect(html).toContain("Dikirim");
    expect(html).toContain("Jumlah diterima");
    expect(html).toContain("Sisa");
    expect(html).toContain("Penerima &lt;B&gt;");
    expect(html).not.toContain("Penerima <B>");
  });
  it("escapes difference reasons and prints all outcome columns", () => {
    const difference = ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "DIFFERENCE_REPORT", resolutions: [{ id: "00000000-0000-4000-8000-000000000003", line_id: "00000000-0000-4000-8000-000000000001", kind: "LOSS", qty: 1, reason: "Rusak <saat kirim>", status: "PENDING", recorded_by: actor, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z") }] });
    const html = renderTransferPrintHtml(difference);
    expect(html).toContain("Penyelesaian");
    expect(html).toContain("Jumlah");
    expect(html).toContain("Alasan");
    expect(html).toContain("Status");
    expect(html).toContain("Rusak &lt;saat kirim&gt;");
    expect(html).not.toContain("Rusak <saat kirim>");
  });
});
