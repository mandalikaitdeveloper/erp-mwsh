/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ApiClientError } from "@/lib/api";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { wireIncoming, wireItemFields } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

const { countMock } = vi.hoisted(() => ({ countMock: vi.fn() }));
vi.mock("@/features/qc/incoming/use.incoming", () => ({
  useIncomingCount: () => ({ mutateAsync: countMock, isPending: false }),
  useIncomingMutationSession: () => "dialog-session",
}));

import { IncomingCountDialog } from "@/features/qc/incoming/components/incoming-count-dialog";

type TestCorrection = {
  slug: string;
  kind: "RECEIVE";
  source_event_slug: string;
  reason: string;
  occurred_on: string;
  created_by: string;
  created_at: Date;
};

const lot = (slug: string, counted: boolean, corrections: TestCorrection[] = []) => ({
  ...wireItemFields({ sku: "one-lot", name: "Bahan one-lot", unit: "KG" }), item_unit_qty: 98,
  slug, lot_code: slug.toUpperCase(), version: 2, supplier_batch: null, receipt_item_slug: `receipt-${slug}`,
  received_qty: 98, accepted_qty: 98, counted_at: counted ? "2026-10-17T11:00:00.000Z" : null,
  good_qty: 0, hold_qty: 0, reject_qty: 0, allocated_good_qty: 0, free_good_qty: 0,
  permanent_issue_qty: 0, outstanding_loan_qty: 0, counts: [], decisions: [], corrections,
});

const receiveCorrectedLot = (slug: string) => lot(slug, false, [{
    slug: `correction-${slug}`,
    kind: "RECEIVE",
    source_event_slug: slug,
    reason: "Koreksi penerimaan",
    occurred_on: "2026-10-17",
    created_by: "qc@example.com",
    created_at: new Date("2026-10-17T11:00:00.000Z"),
  }]);

const item = (slug: string, lots: ReturnType<typeof lot>[], sjQty = 100) => ({
  slug, po_item_slug: `po-${slug}`, ...wireItemFields({ sku: slug, name: `Bahan ${slug}`, unit: "KG" }), item_unit_qty: 98,
  sj_qty: sjQty, allocated_qty: 100, received_qty: 98, accepted_qty: 98, difference_qty: 0, lots,
});

const incoming = (lots: ReturnType<typeof lot>[]): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming,
  items: [item("one-lot", lots)],
  timeline: [], attachments: [],
});

afterEach(() => vi.clearAllMocks());

describe("IncomingCountDialog", () => {
  it("shows only uncounted lots with no choice selected and sends the selected count", async () => {
    const { wrapper } = setupQueryClient();
    countMock.mockResolvedValueOnce(incoming([lot("uncounted", true)]));
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("counted", true), lot("uncounted", false)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));

    expect(dialog.getByRole("group", { name: /Bahan one-lot/ })).toBeDefined();
    expect(dialog.getByText((_, node) => node?.textContent?.replace(/\s+/g, " ").trim() === "Diterima 98 KG")).toBeDefined();
    expect(dialog.queryByText("COUNTED")).toBeNull();
    expect(dialog.getByText("UNCOUNTED")).toBeDefined();
    const option = dialog.getByRole("radio", { name: "Sesuai Diterima" });
    expect(option.getAttribute("aria-checked")).toBe("false");
    expect(dialog.getByRole("button", { name: "Simpan Hitung" }).className).toContain("bg-success");
    fireEvent.click(option);
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));

    await waitFor(() => expect(countMock).toHaveBeenCalledWith(expect.objectContaining({
      count_items: [{ lot_slug: "uncounted", expected_lot_version: 2, matches_sj: false, actual_qty: 98 }],
    })));
  });

  it("shows the no eligible lots state and disables save", () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("counted", true)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Semua lot sudah dihitung. Gunakan Koreksi pada riwayat lot untuk mengubah hasil hitung.")).toBeDefined();
    expect(dialog.getByRole("button", { name: "Simpan Hitung" }).hasAttribute("disabled")).toBe(true);
  });

  it("does not list a lot whose receipt was corrected", () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([receiveCorrectedLot("corrected")])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.queryByText("CORRECTED")).toBeNull();
    expect(dialog.getByText("Semua lot sudah dihitung. Gunakan Koreksi pada riwayat lot untuk mengubah hasil hitung.")).toBeDefined();
  });

  it("shows the final quantity and over-receipt reason for a difference above the accepted quantity", () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("lot-1", false)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("radio", { name: "Sesuai SJ" }));
    expect(dialog.getByText((_, node) => node?.tagName === "SPAN" && node.textContent?.trim() === "Jumlah akhir 100 KG")).toBeDefined();
    expect(dialog.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeDefined();
    fireEvent.click(dialog.getByRole("radio", { name: "Ada Selisih" }));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Hasil hitung fisik" }), { target: { value: "103" } });
    expect(dialog.getByText((_, node) => node?.textContent?.replace(/\s+/g, " ").trim() === "Jumlah akhir 103 KG")).toBeDefined();
    expect(dialog.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ }).hasAttribute("required")).toBe(true);
  });

  it("shows and sends the over-receipt reason only on the excess lot of a multi-lot item", async () => {
    const { wrapper } = setupQueryClient();
    const first = { ...lot("b1", false), received_qty: 30, accepted_qty: 30 };
    const second = { ...lot("b2", false), received_qty: 20, accepted_qty: 20 };
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([first, second])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    const b1 = within(dialog.getByRole("group", { name: /Bahan one-lot RM · B1/ }));
    const b2 = within(dialog.getByRole("group", { name: /Bahan one-lot RM · B2/ }));

    fireEvent.click(b1.getByRole("radio", { name: "Sesuai Diterima" }));
    fireEvent.click(b2.getByRole("radio", { name: "Ada Selisih" }));
    fireEvent.change(b2.getByRole("spinbutton", { name: "Hasil hitung fisik" }), { target: { value: "22" } });
    fireEvent.change(b2.getByRole("textbox", { name: "Alasan selisih" }), { target: { value: "Hitung ulang" } });
    fireEvent.change(b2.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ }), { target: { value: "Sisa PO disetujui" } });

    expect(b1.queryByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeNull();
    expect(b2.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeDefined();
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));

    await waitFor(() => expect(countMock).toHaveBeenCalledTimes(1));
    expect(countMock.mock.calls[0]![0].count_items).toEqual([
      { lot_slug: "b1", expected_lot_version: 2, matches_sj: false, actual_qty: 30 },
      { lot_slug: "b2", expected_lot_version: 2, matches_sj: false, actual_qty: 22, reason: "Hitung ulang", over_receipt_reason: "Sisa PO disetujui" },
    ]);
  });

  it("shows the root message and sends no request when no lot has a choice", async () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("lot-1", false)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));
    expect(await dialog.findByText("Pilih Sesuai atau Ada Selisih pada minimal satu lot")).toBeDefined();
    expect(countMock).not.toHaveBeenCalled();
  });

  it("shows the API row error at the root when the selected choice has no difference field", async () => {
    const { wrapper } = setupQueryClient();
    countMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { details: [{ path: ["count_items", "0", "actual_qty"], message: "Jumlah tidak valid" }] }));
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("lot-1", false)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("radio", { name: "Sesuai SJ" }));
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));
    expect(await dialog.findByText("Jumlah tidak valid")).toBeDefined();
  });

  it("maps a 422 over-receipt detail to Alasan kelebihan terhadap sisa PO", async () => {
    const { wrapper } = setupQueryClient();
    countMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
      details: [{ path: "count_items.0.over_receipt_reason", message: "Alasan kelebihan terhadap sisa PO wajib diisi" }],
    }));
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("lot-1", false)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("radio", { name: "Sesuai SJ" }));
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));
    expect(await dialog.findByText("Alasan kelebihan terhadap sisa PO wajib diisi")).toBeDefined();
    expect(dialog.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeDefined();
  });

  it("reveals the last lot's over-receipt field from a 422 and sends its value on retry", async () => {
    const { wrapper } = setupQueryClient();
    countMock.mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", {
      details: [{ path: "count_items.1.over_receipt_reason", message: "Alasan kelebihan terhadap sisa PO wajib diisi" }],
    }));
    countMock.mockResolvedValueOnce({});
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("lot-1", false), lot("lot-2", false)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(within(dialog.getByRole("group", { name: /RM · LOT-1/ })).getByRole("radio", { name: "Sesuai Diterima" }));
    fireEvent.click(within(dialog.getByRole("group", { name: /RM · LOT-2/ })).getByRole("radio", { name: "Sesuai Diterima" }));
    expect(dialog.queryByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));
    expect(await dialog.findByText("Alasan kelebihan terhadap sisa PO wajib diisi")).toBeDefined();
    const lastLot = within(dialog.getByRole("group", { name: /RM · LOT-2/ }));
    expect(lastLot.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ })).toBeDefined();
    fireEvent.change(lastLot.getByRole("textbox", { name: /Alasan kelebihan terhadap sisa PO/ }), { target: { value: "Sisa PO disetujui" } });
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Hitung" }));
    await waitFor(() => expect(countMock.mock.calls).toHaveLength(2));
    expect(countMock.mock.calls[1]![0].count_items[0]).not.toHaveProperty("over_receipt_reason");
    expect(countMock.mock.calls[1]![0]).toMatchObject({
      count_items: [
        { lot_slug: "lot-1", actual_qty: 98 },
        { lot_slug: "lot-2", actual_qty: 98, over_receipt_reason: "Sisa PO disetujui" },
      ],
    });
  });

  it("shows both SJ and received references for a one-lot item", () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("lot-1", false)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText((_, node) => node?.textContent?.replace(/\s+/g, " ").trim() === "SJ 100 KG · Diterima 98 KG")).toBeDefined();
  });

  it("derives signed differences from the physical count above and below the reference", () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("lot-1", false)])} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("radio", { name: "Ada Selisih" }));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Hasil hitung fisik" }), { target: { value: "95" } });
    expect(dialog.getByText((_, node) => node?.textContent?.replace(/\s+/g, " ").trim() === "Jumlah akhir 95 KG")).toBeDefined();
    expect(dialog.getByText("Selisih -5 KG")).toBeDefined();
    fireEvent.change(dialog.getByRole("spinbutton", { name: "Hasil hitung fisik" }), { target: { value: "102" } });
    expect(dialog.getByText("Selisih +2 KG")).toBeDefined();
  });
  it("requires a physical count for a discrepancy, while accepting a counted zero", async () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingCountDialog open onOpenChange={vi.fn()} incoming={incoming([lot("lot-1", false)])} />, { wrapper });
    fireEvent.click(screen.getByRole("radio", { name: "Ada Selisih" }));
    fireEvent.change(screen.getByLabelText("Alasan selisih"), { target: { value: "Barang tidak ditemukan" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Hitung" }));
    expect(await screen.findByText(/Jumlah aktual wajib diisi/)).toBeDefined();
    expect(countMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Hasil hitung fisik"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan Hitung" }));
    await waitFor(() => expect(countMock).toHaveBeenCalledWith(expect.objectContaining({
      count_items: [expect.objectContaining({ actual_qty: 0, reason: "Barang tidak ditemukan" })],
    })));
  });

});
