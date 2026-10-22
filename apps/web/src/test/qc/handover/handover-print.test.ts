import { afterEach, describe, expect, test, vi } from "vitest";
import { ResponseQCHandoverPrintDataSchema, type ResponseQCHandoverPrintDataDTO } from "@erp/shared/qc/handover/handover.schema";
import { buildHandoverPrintDocument, printHandover, renderHandoverPrintHtml } from "@/features/qc/handover/components/handover-print";
import { wireHandover, wireHandoverPrintData } from "../qc.fixtures";

// Server print data as the service returns it (parsed by the shared schema).
const printData = (overrides: Record<string, unknown> = {}, handover: Record<string, unknown> = {}): ResponseQCHandoverPrintDataDTO =>
  ResponseQCHandoverPrintDataSchema.parse({ ...wireHandoverPrintData, ...overrides, handover: { ...wireHandover, ...handover } });

const signed = (position: string, name: string, email: string, at: string) => ({ position, name, email, signed_at: at });
const empty = (position: string) => ({ position, name: null, email: null, signed_at: null });

describe("buildHandoverPrintDocument", () => {
  test("prints the number, revision, status, and every reference", () => {
    const doc = buildHandoverPrintDocument(printData());
    expect(doc.documentNumber).toBe("QCH-2026-0001");
    expect(doc.revision).toBe(2);
    expect(doc.status).toBe("Menunggu Kepala QC");
    const fields = Object.fromEntries(doc.fields.map((field) => [field.label, field.value]));
    expect(fields["Supplier"]).toBe("PT Pemasok (SUP01)");
    expect(fields["PO / Incoming / SJ"]).toBe("PO-2026-0001 / QCI-2026-0001 / SJ-001");
    expect(fields["Gudang asal → tujuan"]).toBe("Gudang QC → Gudang RM");
    expect(doc.rows).toEqual([
      { no: 1, rm: "RM01 · Alkohol", lot: "LOT-0001", batch: "—", incoming: "QCI-2026-0001", uom: "KG", qty: 40 },
    ]);
  });

  test("README handover-to-fg AC9: an FG handover prints the FG destination and the FG next to the lot", () => {
    const base = printData();
    const items = (base.handover.items ?? []).map((item) => ({ ...item, fg: { code: "KTL-GOR", name: "Kertas Tester Landscape Gorgeous" } }));
    const doc = buildHandoverPrintDocument(printData({}, { destination_kind: "FG", items }));
    expect(doc.title).toBe("Dokumen Penyerahan QC ke Gudang FG");
    const fields = Object.fromEntries(doc.fields.map((field) => [field.label, field.value]));
    expect(fields["Gudang asal → tujuan (FG)"]).toBe("Gudang QC → Gudang RM");
    expect(doc.rows[0]?.rm).toBe("RM01 · Alkohol → FG KTL-GOR · Kertas Tester Landscape Gorgeous");
  });

  test("keeps the five signature positions in server order, three then two", () => {
    const doc = buildHandoverPrintDocument(printData());
    expect(doc.signatures.map((signature) => signature.role)).toEqual([
      "Petugas QC",
      "Kepala QC",
      "Kepala Gudang RM",
      "Petugas penyerah",
      "Petugas gudang RM",
    ]);
    // No automatic signature image: unsigned positions print an empty name line.
    expect(doc.signatures.every((signature) => signature.name === null)).toBe(true);
  });

  test("marks a print before APPROVED as BELUM DISETUJUI and maps every server watermark", () => {
    expect(buildHandoverPrintDocument(printData()).watermark).toBe("BELUM DISETUJUI");
    expect(buildHandoverPrintDocument(printData({ watermark: "REJECTED" })).watermark).toBe("DITOLAK");
    expect(buildHandoverPrintDocument(printData({ watermark: "CANCELLED" })).watermark).toBe("DIBATALKAN");
    expect(buildHandoverPrintDocument(printData({ watermark: "REVERSED" })).watermark).toBe("REVERSED");
    expect(buildHandoverPrintDocument(printData({ watermark: null }, { status: "APPROVED", pending_stage: null })).watermark).toBeNull();
  });

  test("after RECEIVED prints the receiver and the receive time from the server", () => {
    const doc = buildHandoverPrintDocument(printData({
      watermark: null,
      signatures: [
        signed("CREATED_BY", "Ani", "ani@example.com", "2026-10-18T03:00:00.000Z"),
        signed("QC_APPROVER", "Budi", "budi@example.com", "2026-10-18T04:00:00.000Z"),
        signed("RM_APPROVER", "Citra", "citra@example.com", "2026-10-18T05:00:00.000Z"),
        signed("SURRENDERED_BY", "Dodi", "dodi@example.com", "2026-10-18T06:00:00.000Z"),
        signed("RECEIVED_BY", "Eka", "eka@example.com", "2026-10-18T07:30:00.000Z"),
      ],
    }, { status: "RECEIVED", pending_stage: null }));
    const receiver = doc.signatures[4];
    expect(receiver?.name).toBe("Eka");
    // 07:30 UTC is 14:30 in Asia/Jakarta.
    expect(receiver?.detail).toContain("eka@example.com");
    expect(receiver?.detail).toContain("14.30");
    expect(doc.status).toBe("Diterima RM");
  });

  test("leaves a missing signer empty instead of guessing a name", () => {
    const doc = buildHandoverPrintDocument(printData({
      signatures: [signed("CREATED_BY", "Ani", "ani@example.com", "2026-10-18T03:00:00.000Z"), ...["QC_APPROVER", "RM_APPROVER", "SURRENDERED_BY", "RECEIVED_BY"].map(empty)],
    }));
    expect(doc.signatures[0]?.name).toBe("Ani");
    expect(doc.signatures.slice(1).map((signature) => signature.detail)).toEqual([null, null, null, null]);
  });
});

describe("renderHandoverPrintHtml", () => {
  test("escapes free text from the server, such as notes and supplier names", () => {
    const html = renderHandoverPrintHtml(printData(
      { suppliers: [{ slug: "s", code: "S1", name: "<script>alert(1)</script>" }] },
      { notes: '<img src=x onerror="x()">' },
    ));
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).toContain("BELUM DISETUJUI");
    expect(html.match(/class="sig-box"/g)).toHaveLength(5);
  });
});

describe("printHandover", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // A fake popup records whether it still had a link to the app window when the HTML was written.
  const fakePopup = () => {
    const written: Array<{ html: string; opener: unknown }> = [];
    const popup = {
      opener: {} as unknown,
      document: {
        open: vi.fn(),
        write: vi.fn((html: string) => written.push({ html, opener: popup.opener })),
        close: vi.fn(),
      },
    };
    return { popup, written };
  };

  test("cuts the link to the app window before it writes the escaped print HTML", () => {
    const { popup, written } = fakePopup();
    vi.stubGlobal("window", { open: vi.fn(() => popup) });
    const data = printData({ suppliers: [{ slug: "s", code: "S1", name: "<script>alert(1)</script>" }] });

    expect(printHandover(data)).toBe(true);

    expect(written).toEqual([{ html: renderHandoverPrintHtml(data), opener: null }]);
    expect(written[0]?.html).not.toContain("<script>alert(1)</script>");
    expect(popup.document.close).toHaveBeenCalledTimes(1);
  });

  test("returns false when a popup blocker stops the window", () => {
    vi.stubGlobal("window", { open: vi.fn(() => null) });
    expect(printHandover(printData())).toBe(false);
  });
});
