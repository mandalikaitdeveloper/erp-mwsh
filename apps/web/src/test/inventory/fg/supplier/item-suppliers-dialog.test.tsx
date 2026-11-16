/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiClientError } from "@/lib/api";
import type { ResponseSupplierMaterialDTO } from "@erp/shared/inventory/rm/rm.schema";

vi.mock("@/features/suppliers/use.supplier-options", () => ({ useReadableSupplierOptions: () => ({ suppliers: [] }) }));
vi.mock("@/features/master/exchange-rate/use.exchange-rate", () => ({ useConvertToIdr: () => ({ idr: null, rate: null, stale: false }) }));

import { ItemSuppliersDialog } from "@/features/inventory/fg/supplier/components/item-suppliers-dialog";

const linked: ResponseSupplierMaterialDTO = {
    supplier_slug: "sup-a", supplier_name: "Supplier A", supplier_country: "ID", supplier_source: "LOCAL",
    supplier_currency: "IDR", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: null, is_preferred: true,
};

function renderDialog(overrides: Partial<React.ComponentProps<typeof ItemSuppliersDialog>> = {}) {
    const props = {
        open: true, onOpenChange: vi.fn(), itemLabel: "GEN-1 — Kertas A4", suppliers: [linked],
        onSave: vi.fn(async () => undefined), isPending: false, ...overrides,
    };
    render(<ItemSuppliersDialog {...props} />);
    return props;
}

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
});
afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("ItemSuppliersDialog (IM26)", () => {
    it("names the item, shows a busy state while loading, and offers no save yet", () => {
        renderDialog({ suppliers: undefined });
        expect(screen.getByText(/Supplier & Harga — GEN-1 — Kertas A4/)).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
    });

    it("saves the loaded rows unchanged and closes after success", async () => {
        const props = renderDialog();

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(props.onOpenChange).toHaveBeenCalledWith(false));
        expect(vi.mocked(props.onSave).mock.calls).toEqual([[{
            suppliers: [{ supplier_slug: "sup-a", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: null, is_preferred: true }],
        }]]);
    });

    it("shows a 403 once above the table and stays open", async () => {
        const props = renderDialog({ onSave: vi.fn(async () => { throw new ApiClientError(403, "Anda tidak punya akses ke supplier fragrance", null); }) });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("Anda tidak punya akses ke supplier fragrance")).toBeTruthy();
        expect(props.onOpenChange).not.toHaveBeenCalled();
    });

    it("maps a 422 detail onto its row field", async () => {
        renderDialog({
            onSave: vi.fn(async () => {
                throw new ApiClientError(422, "invalid", { details: [{ path: ["suppliers", 0, "unit_price"], message: "Harga tidak valid" }] });
            }),
        });

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText(/Masukkan harga dari 0 hingga/)).toBeTruthy();
    });

    it("disables save and labels it while pending", () => {
        renderDialog({ isPending: true });
        const button = screen.getByRole("button", { name: "Menyimpan..." });
        expect((button as HTMLButtonElement).disabled).toBe(true);
    });
});
