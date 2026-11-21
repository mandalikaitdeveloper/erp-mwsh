/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "jotai";
import { createStore } from "jotai/vanilla";
import { afterEach, describe, expect, it, vi } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import { PERMISSIONS } from "@/shared/permissions";
import { TransferPrepare } from "@/features/warehouse/transfer/components/transfer-prepare";

const requestSend = vi.fn();
const prepare = vi.fn();
const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/features/warehouse/transfer/use.transfer", () => ({
  useTransferDetail: () => ({ data: { slug: "trf-a", document_number: "TRF-001", version: 4, entity_type: "FG", status: "PACKING_LIST", source_warehouse: { name: "Gudang A" }, destination_warehouse: { name: "Gudang B" }, items: [{ id: "00000000-0000-4000-8000-000000000001", item: { name: "Barang A" }, stock_condition: "GOOD", requested_qty: 5, prepared_qty: 3 }], timeline: [] } }),
  useActionTransferPrepare: () => ({ mutateAsync: prepare, isPending: false }),
  useActionTransferRequestSend: () => ({ mutateAsync: requestSend, isPending: false }),
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

function renderPrepare(allowed: boolean) {
  const store = createStore();
  store.set(currentUserAtom, { id: "u1", email: "staff@example.test", status: "ACTIVE", role: "staff", permissions: allowed ? [PERMISSIONS.warehouse.transferPrepare] : [], profile: { first_name: "Staff", last_name: null, photo: null } });
  return render(<Provider store={store}><TransferPrepare slug="trf-a" /></Provider>);
}

describe("TransferPrepare", () => {
  it("Simpan dan Ajukan sends prepared quantities in one request-send action", async () => {
    requestSend.mockResolvedValue({ slug: "trf-a" });
    renderPrepare(true);
    fireEvent.change(screen.getByRole("spinbutton", { name: "Jumlah disiapkan Barang A" }), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan dan Ajukan" }));
    await waitFor(() => expect(requestSend).toHaveBeenCalledWith({ items: [{ line_id: "00000000-0000-4000-8000-000000000001", prepared_qty: 4 }], expected_version: 4 }));
    expect(requestSend).toHaveBeenCalledTimes(1);
    expect(prepare).not.toHaveBeenCalled();
  });

  it("hides preparation actions without prepare permission", () => {
    renderPrepare(false);
    expect(screen.queryByRole("button", { name: "Simpan Persiapan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Simpan dan Ajukan" })).toBeNull();
  });
});
