import { describe, expect, it } from "vitest";
import { ResponseStockTransferPrintDataSchema } from "@erp/shared/warehouse/transfer/transfer.schema";
import { buildTransferPrintDocument, renderTransferPrintHtml } from "@/features/warehouse/transfer/transfer-print";

const transfer = {
  slug: "trf-a", document_number: "TRF-001", entity_type: "FG", status: "COMPLETED", version: 2,
  source_warehouse: { slug: "warehouse-a", name: "Gudang <Asal>" }, destination_warehouse: { slug: "warehouse-b", name: "Gudang Tujuan" },
  notes: "Catatan & bukti", send_approval_required: false, sent_by: { id: "user-a", email: "a@example.test", name: "Petugas <A>" }, sent_at: new Date("2026-01-02T00:00:00Z"), send_posting_group_id: null,
  cancel_reason: null, cancelled_by: null, cancelled_at: null, created_by: "admin", created_at: new Date("2026-01-01T00:00:00Z"), updated_at: new Date("2026-01-02T00:00:00Z"),
  summary: { line_count: 1, total_requested: 40, total_prepared: 35, total_sent: 35, total_open: 5 },
  items: [{ id: "00000000-0000-4000-8000-000000000001", item: { slug: "barang-a", code: "FG-1", name: "Karton <Kuat>" }, stock_condition: "GOOD", requested_qty: 40, prepared_qty: 35, sent_qty: 35, received_qty: 30, returned_qty: 0, lost_qty: 0, pending_qty: 0, free_qty: 5 }],
  receipts: [], resolutions: [], timeline: [],
};
const base = { transfer, generated_at: new Date("2026-01-03T00:00:00Z") };
const actor = { id: "user-a", email: "a@example.test", name: "Petugas" };

describe("renderTransferPrintHtml", () => {
  it.each(["PACKING_LIST", "DELIVERY_NOTE"] as const)("prints item SKU and name for %s", (kind) => { const itemTransfer = { ...transfer, stock_domain: "ITEM", items: [{ ...transfer.items[0], item: { id: "00000000-0000-4000-8000-000000000002", sku: "SKU-123", name: "Barang Item", type: "FG" } }] }; const data = ResponseStockTransferPrintDataSchema.parse({ ...base, transfer: itemTransfer, kind }); expect(renderTransferPrintHtml(data)).toContain("SKU-123 Barang Item"); });
  it("uses Detail Barang labels for every printout column", () => {
    const packing = ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "PACKING_LIST" });
    const delivery = ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "DELIVERY_NOTE" });
    const difference = ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "DIFFERENCE_REPORT", resolutions: [] });
    const receipt = ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "RECEIPT_PROOF", receipt: {
      id: "00000000-0000-4000-8000-000000000002", sequence: 1, status: "ACCEPTED", approval_required: false,
      checked_by: actor, decided_by: actor, decided_at: new Date("2026-01-03T00:00:00Z"), reject_reason: null,
      posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z"),
      items: [{ line_id: "00000000-0000-4000-8000-000000000001", qty: 30 }],
    } });
    expect(buildTransferPrintDocument(packing).columns.map((column) => column.label)).toEqual(["Barang", "Kondisi", "Diminta", "Disiapkan"]);
    expect(buildTransferPrintDocument(delivery).columns.map((column) => column.label)).toEqual(["Barang", "Kondisi", "Dikirim"]);
    expect(buildTransferPrintDocument(receipt).columns.map((column) => column.label)).toEqual(["Barang", "Kondisi", "Dikirim", "Diterima", "Selisih"]);
    expect(buildTransferPrintDocument(difference).columns.map((column) => column.label)).toEqual(["Barang", "Dikirim", "Diterima", "Kembali", "Hilang", "Selisih", "Jenis", "Jumlah", "Alasan", "Status"]);
  });
  it("escapes packing list and prints requested and prepared columns", () => {
    const html = renderTransferPrintHtml(ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "PACKING_LIST" }));
    expect(html).toContain("Gudang &lt;Asal&gt;");
    expect(html).toContain("Karton &lt;Kuat&gt;");
    expect(html).toContain("Diminta");
    expect(html).toContain("Disiapkan");
    expect(html).toContain('<td class="num">40</td>');
    expect(html).toContain('<td class="num">35</td>');
    expect(html).toContain("Packing List");
    expect(html).toContain("Catatan &amp; bukti");
    expect(html).not.toContain("Catatan & bukti");
    expect(html).not.toContain("Gudang <Asal>");
  });
  it("escapes delivery note values and prints sent column", () => {
    const html = renderTransferPrintHtml(ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "DELIVERY_NOTE" }));
    expect(html).toContain("Dikirim");
    expect(html).toContain("Surat Jalan Transfer");
    expect(html).toContain("35");
    expect(html).toContain("Catatan &amp; bukti");
    expect(html).toContain("Petugas &lt;A&gt;");
    expect(html).not.toContain("Petugas <A>");
  });
  it("escapes receipt proof values and prints sent, received, and remaining quantities", () => {
    const checkedBy = { ...actor, name: "Penerima <B>" };
    const receipt = ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "RECEIPT_PROOF", receipt: { id: "00000000-0000-4000-8000-000000000002", sequence: 1, status: "ACCEPTED", approval_required: false, checked_by: checkedBy, decided_by: actor, decided_at: new Date("2026-01-03T00:00:00Z"), reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z"), items: [{ line_id: "00000000-0000-4000-8000-000000000001", qty: 30 }] } });
    const html = renderTransferPrintHtml(receipt);
    expect(html).toContain("Dikirim");
    expect(html).toContain("Diterima");
    expect(html).toContain("Bukti Penerimaan");
    expect(html).toContain('<td class="num">35</td>');
    expect(html).toContain('<td class="num">30</td>');
    expect(html).toContain('<td class="num">5</td>');
    expect(html).toContain("Selisih");
    expect(html).toContain("Penerima &lt;B&gt;");
    expect(html).not.toContain("Penerima <B>");
  });
  it("escapes difference reasons and prints outcomes plus open difference rows", () => {
    const difference = ResponseStockTransferPrintDataSchema.parse({ ...base, kind: "DIFFERENCE_REPORT", resolutions: [
      { id: "00000000-0000-4000-8000-000000000003", line_id: "00000000-0000-4000-8000-000000000001", kind: "LOSS", qty: 1, reason: "Rusak <saat kirim>", status: "PENDING", recorded_by: actor, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z") },
      { id: "00000000-0000-4000-8000-000000000004", line_id: "00000000-0000-4000-8000-000000000001", kind: "RETURN", qty: 2, reason: "Retur &amp; bukti", status: "DONE", recorded_by: actor, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z") },
    ] });
    const html = renderTransferPrintHtml(difference);
    expect(html).toContain("Jenis");
    expect(html).toContain("Jumlah");
    expect(html).toContain("Alasan");
    expect(html).toContain("Status");
    expect(html).toContain("Rusak &lt;saat kirim&gt;");
    expect(html).toContain("Retur &amp;amp; bukti");
    expect(html).toContain("Kehilangan");
    expect(html).toContain("Menunggu Tindakan");
    expect(html).toContain("Selesai");
    expect(html).toContain("Berita Acara Selisih");
    expect(html).toContain("Belum ditindaklanjuti");
    expect(html).not.toContain("Rusak <saat kirim>");
  });
  it("prints pending receipt 5 separately from free difference", () => {
    const difference = ResponseStockTransferPrintDataSchema.parse({ ...base, transfer: {
      ...transfer,
      items: [{ ...transfer.items[0], pending_qty: 5, free_qty: 0 }],
      receipts: [
        { id: "00000000-0000-4000-8000-000000000010", sequence: 1, status: "ACCEPTED", approval_required: false, checked_by: actor, decided_by: actor, decided_at: new Date("2026-01-03T00:00:00Z"), reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z"), items: [{ line_id: "00000000-0000-4000-8000-000000000001", qty: 30 }] },
        { id: "00000000-0000-4000-8000-000000000011", sequence: 2, status: "PENDING_APPROVAL", approval_required: true, checked_by: actor, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-04T00:00:00Z"), items: [{ line_id: "00000000-0000-4000-8000-000000000001", qty: 5 }] },
      ],
    }, kind: "DIFFERENCE_REPORT", resolutions: [] });
    const html = renderTransferPrintHtml(difference);
    expect(html).toContain("Dikirim");
    expect(html).toContain("Diterima");
    expect(html).toContain("Kembali");
    expect(html).toContain("Hilang");
    expect(html).toContain("Selisih");
    expect(html).toContain('<td class="num">35</td>');
    expect(html).toContain('<td class="num">30</td>');
    expect(html).toContain('<td class="num">0</td>');
    expect(html).toContain('<td class="num">5</td>');
    expect(html).toContain("Menunggu persetujuan penerimaan");
    expect(html.match(/Menunggu persetujuan penerimaan/g)).toHaveLength(1);
    expect(html).not.toContain("Belum ditindaklanjuti");
    expect(html).not.toContain("Belum ada data");
  });
  it("does not count a pending loss as an unhandled difference twice", () => {
    const difference = ResponseStockTransferPrintDataSchema.parse({ ...base, transfer: {
      ...transfer,
      items: [{ ...transfer.items[0], pending_qty: 5, free_qty: 0 }],
    }, kind: "DIFFERENCE_REPORT", resolutions: [
      { id: "00000000-0000-4000-8000-000000000003", line_id: "00000000-0000-4000-8000-000000000001", kind: "LOSS", qty: 5, reason: "Rusak", status: "PENDING", recorded_by: actor, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z") },
    ] });
    const html = renderTransferPrintHtml(difference);
    expect(html).toContain("Kehilangan");
    expect(html).not.toContain("Belum ditindaklanjuti");
  });
  it("rounds derived differences and suppresses float-noise rows", () => {
    const closed = ResponseStockTransferPrintDataSchema.parse({ ...base, transfer: {
      ...transfer,
      items: [{ ...transfer.items[0], sent_qty: 1.3, received_qty: 0.1, returned_qty: 0.2, lost_qty: 1, pending_qty: 0, free_qty: 0 }],
    }, kind: "DIFFERENCE_REPORT", resolutions: [] });
    expect(renderTransferPrintHtml(closed)).not.toContain("Belum ditindaklanjuti");

    const open = ResponseStockTransferPrintDataSchema.parse({ ...base, transfer: {
      ...transfer,
      items: [{ ...transfer.items[0], sent_qty: 0.3, received_qty: 0.1, returned_qty: 0, lost_qty: 0, pending_qty: 0, free_qty: 0.2 }],
    }, kind: "DIFFERENCE_REPORT", resolutions: [] });
    const openHtml = renderTransferPrintHtml(open);
    expect(openHtml).toContain('<td class="num">0.2</td>');
    expect(openHtml).not.toContain("0.199999999");
  });

  it("rounds pending receipt difference after pending resolutions", () => {
    const pending = ResponseStockTransferPrintDataSchema.parse({ ...base, transfer: {
      ...transfer,
      items: [{ ...transfer.items[0], sent_qty: 0.3, received_qty: 0, returned_qty: 0, lost_qty: 0, pending_qty: 0.3, free_qty: 0 }],
    }, kind: "DIFFERENCE_REPORT", resolutions: [
      { id: "00000000-0000-4000-8000-000000000003", line_id: "00000000-0000-4000-8000-000000000001", kind: "LOSS", qty: 0.1, reason: "Rusak", status: "PENDING", recorded_by: actor, decided_by: null, decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z") },
    ] });
    const html = renderTransferPrintHtml(pending);
    expect(html).toContain("Menunggu persetujuan penerimaan");
    expect(html).toContain('<td class="num">0.2</td>');
    expect(html).not.toContain("0.199999999");
  });

  it("omits pending receipt row when pending resolutions cover fractional receipt total", () => {
    const resolutions = [0.1, 0.2, 1].map((qty, index) => ({
      id: `00000000-0000-4000-8000-${String(index + 3).padStart(12, "0")}`,
      line_id: "00000000-0000-4000-8000-000000000001", kind: "LOSS" as const, qty,
      reason: "Rusak", status: "PENDING" as const, recorded_by: actor, decided_by: null,
      decided_at: null, reject_reason: null, posting_group_id: null, created_at: new Date("2026-01-03T00:00:00Z"),
    }));
    const pending = ResponseStockTransferPrintDataSchema.parse({ ...base, transfer: {
      ...transfer,
      items: [{ ...transfer.items[0], pending_qty: 1.3, free_qty: 0 }],
    }, kind: "DIFFERENCE_REPORT", resolutions });
    expect(renderTransferPrintHtml(pending)).not.toContain("Menunggu persetujuan penerimaan");
  });
});
