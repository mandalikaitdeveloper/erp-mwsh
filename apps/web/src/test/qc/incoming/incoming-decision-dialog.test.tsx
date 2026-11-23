/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ResponseQCIncomingSchema } from "@erp/shared/qc/incoming/incoming.schema";
import { wireIncoming } from "@/test/qc/qc.fixtures";
import { setupQueryClient } from "@/test/qc/qc.render";

const { decideMock } = vi.hoisted(() => ({ decideMock: vi.fn() }));
vi.mock("@/features/qc/incoming/use.incoming", () => ({
  useIncomingDecide: () => ({ mutateAsync: decideMock, isPending: false }),
  useIncomingMutationSession: () => "dialog-session",
}));

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

import { IncomingDecisionDialog } from "@/features/qc/incoming/components/incoming-decision-dialog";

const incoming = (): ResponseQCIncomingDTO => ResponseQCIncomingSchema.parse({
  ...wireIncoming,
  items: [{
    slug: "item-1", po_item_slug: "po-item-1", rm: { slug: "rm-1", code: "RM1", name: "Bahan A", uom: "KG" },
    sj_qty: 10, allocated_qty: 10, received_qty: 10, accepted_qty: 10, difference_qty: 0,
    lots: [{
      slug: "lot-1", lot_code: "LOT-001", version: 2, supplier_batch: null, receipt_item_slug: "receipt-1", received_qty: 10,
      accepted_qty: 10, counted_at: "2026-10-17T11:00:00.000Z", good_qty: 0, hold_qty: 10, reject_qty: 0,
      allocated_good_qty: 0, free_good_qty: 0, permanent_issue_qty: 0, outstanding_loan_qty: 0, handed_over_qty: 0,
      counts: [], decisions: [], corrections: [],
    }],
  }],
  timeline: [], attachments: [],
});

afterEach(() => vi.clearAllMocks());

describe("IncomingDecisionDialog", () => {
  it("keeps each lot off until selected and submits only selected rows", async () => {
    const { wrapper } = setupQueryClient();
    decideMock.mockResolvedValueOnce(incoming());
    render(<IncomingDecisionDialog open onOpenChange={vi.fn()} incoming={incoming()} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Simpan Keputusan" }).className).toContain("bg-success");
    expect(dialog.queryByRole("spinbutton", { name: "GOOD" })).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Keputusan" }));
    expect(await dialog.findByText("Centang minimal satu lot yang diputuskan")).toBeDefined();

    fireEvent.click(dialog.getByRole("checkbox", { name: "Putuskan lot ini" }));
    expect((dialog.getByRole("spinbutton", { name: "GOOD" }) as HTMLInputElement).value).toBe("10");
    fireEvent.change(dialog.getByRole("spinbutton", { name: "REJECT" }), { target: { value: "3" } });
    expect((dialog.getByRole("spinbutton", { name: "GOOD" }) as HTMLInputElement).value).toBe("7");
    fireEvent.change(dialog.getByRole("spinbutton", { name: "GOOD" }), { target: { value: "4" } });
    fireEvent.change(dialog.getByRole("spinbutton", { name: "REJECT" }), { target: { value: "2" } });
    expect((dialog.getByRole("spinbutton", { name: "GOOD" }) as HTMLInputElement).value).toBe("4");
    fireEvent.change(dialog.getByRole("textbox", { name: "Alasan reject" }), { target: { value: "Rusak" } });
    fireEvent.click(dialog.getByRole("button", { name: "Simpan Keputusan" }));

    await waitFor(() => expect(decideMock).toHaveBeenCalledWith(expect.objectContaining({
      decision_items: [{ lot_slug: "lot-1", expected_lot_version: 2, good_qty: 4, reject_qty: 2, reason: "Rusak" }],
    })));
  });

  it("marks a negative remaining HOLD with destructive text", () => {
    const { wrapper } = setupQueryClient();
    render(<IncomingDecisionDialog open onOpenChange={vi.fn()} incoming={incoming()} />, { wrapper });
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("checkbox", { name: "Putuskan lot ini" }));
    fireEvent.change(dialog.getByRole("spinbutton", { name: "GOOD" }), { target: { value: "11" } });
    const remaining = dialog.getByText(/Sisa HOLD sesudah keputusan/).querySelector("span");
    expect(remaining?.className).toContain("text-destructive");
  });
});
