/** @vitest-environment jsdom */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ResponseStockTransferDTO } from "@erp/shared/warehouse/transfer/transfer.schema";
import { TransferDetailSections } from "@/features/warehouse/transfer/components/transfer-detail-sections";

vi.mock("@/features/warehouse/transfer/use.transfer", () => {
  const idle = () => ({ mutateAsync: vi.fn(), isPending: false });
  return {
    useActionTransferApproveReceipt: idle, useActionTransferRejectReceipt: idle, useActionTransferApproveLoss: idle,
    useActionTransferRejectLoss: idle, useActionTransferConfirmReturn: idle, useActionTransferCancelResolution: idle,
  };
});

afterEach(() => cleanup());

const line = (id: string, condition: "GOOD" | "REJECT" | "RETURN", reserved: number): NonNullable<ResponseStockTransferDTO["items"]>[number] => ({
  id, item: { name: "GORGEOUS 30ML", sku: "GOR-30" }, stock_condition: condition,
  requested_qty: 5, reserved_qty: reserved, prepared_qty: 0, sent_qty: 0, received_qty: 0, returned_qty: 0, lost_qty: 0, pending_qty: 0, free_qty: 0,
});

function renderSections(items: NonNullable<ResponseStockTransferDTO["items"]>) {
  const transfer = { slug: "trf-1", document_number: "TRF-001", status: "DRAFT", version: 1, items, receipts: [], resolutions: [], timeline: [], source_warehouse: { slug: "a", name: "A" }, destination_warehouse: { slug: "b", name: "B" } } as unknown as ResponseStockTransferDTO;
  return render(<Provider store={createStore()}><TransferDetailSections transfer={transfer} sourceInScope destinationInScope frozenSides={[]} onResolve={vi.fn()} onPrintReceipt={vi.fn()} /></Provider>);
}

describe("TransferDetailSections section Barang (AC137)", () => {
  it("shows Good, Reject, and Return in the condition column and Dipesan per line", () => {
    renderSections([
      line("00000000-0000-4000-8000-000000000011", "GOOD", 5),
      line("00000000-0000-4000-8000-000000000012", "REJECT", 3),
      line("00000000-0000-4000-8000-000000000013", "RETURN", 2),
    ]);
    expect(screen.getByRole("columnheader", { name: "Kondisi" })).toBeDefined();
    expect(screen.getByRole("columnheader", { name: "Dipesan" })).toBeDefined();
    const rows = screen.getAllByRole("row").filter((row) => /GORGEOUS/.test(row.textContent ?? ""));
    expect(rows).toHaveLength(3);
    const cells = rows.map((row) => within(row).getAllByRole("cell"));
    expect(cells.map((row) => row[1]?.textContent)).toEqual(["Good", "Reject", "Return"]);
    expect(cells.map((row) => row[3]?.textContent)).toEqual(["5", "3", "2"]);
  });
});
