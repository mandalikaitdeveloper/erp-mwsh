/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TransferPrepare } from "@/features/warehouse/transfer/components/transfer-prepare";

const requestSend = vi.fn();
const prepare = vi.fn();
const navigate = vi.fn();
const permissions = vi.hoisted(() => new Set<string>());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: (key: string) => permissions.has(key), hasAny: () => false, hasAll: () => false }) }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => ({ data: { slug: "trf-a", document_number: "TRF-001", version: 4, entity_type: "FG", status: "PACKING_LIST", source_warehouse: { name: "Gudang A" }, destination_warehouse: { name: "Gudang B" }, items: [{ id: "line-a", item: { name: "Barang A" }, stock_condition: "GOOD", requested_qty: 5, prepared_qty: 3 }], timeline: [] } }),
  useTransferPrepare: () => ({ mutateAsync: prepare, isPending: false }),
  useTransferRequestSend: () => ({ mutateAsync: requestSend, isPending: false }),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); permissions.clear(); });

describe("TransferPrepare", () => {
  it("Simpan dan Ajukan sends prepared quantities in one request-send action", async () => {
    permissions.add("warehouse:transfer:prepare");
    requestSend.mockResolvedValue({ slug: "trf-a" });
    render(<TransferPrepare slug="trf-a" />);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(requestSend).toHaveBeenCalledWith({ items: [{ line_id: "line-a", prepared_qty: 4 }], expected_version: 4 }));
    expect(requestSend).toHaveBeenCalledTimes(1);
    expect(prepare).not.toHaveBeenCalled();
  });

  it("hides preparation actions without prepare permission", () => {
    render(<TransferPrepare slug="trf-a" />);
    expect(screen.queryByRole("button", { name: "Simpan Persiapan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan dan Ajukan" })).toBeNull();
  });
});
