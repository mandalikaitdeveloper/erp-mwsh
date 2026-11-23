/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { wireIncoming } from "@/test/qc/qc.fixtures";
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

const lot = (slug: string, counted: boolean) => ({
  slug, lot_code: slug.toUpperCase(), version: 2, supplier_batch: null, receipt_item_slug: `receipt-${slug}`,
  received_qty: 98, accepted_qty: 98, counted_at: counted ? "2026-10-17T11:00:00.000Z" : null,
  good_qty: 0, hold_qty: 0, reject_qty: 0, allocated_good_qty: 0, free_good_qty: 0,
  permanent_issue_qty: 0, outstanding_loan_qty: 0, handed_over_qty: 0, counts: [], decisions: [], corrections: [],
});

const item = (slug: string, lots: ReturnType<typeof lot>[], sjQty = 100) => ({
  slug, po_item_slug: `po-${slug}`, rm: { slug: `rm-${slug}`, code: slug, name: `Bahan ${slug}`, uom: "KG" },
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
});
