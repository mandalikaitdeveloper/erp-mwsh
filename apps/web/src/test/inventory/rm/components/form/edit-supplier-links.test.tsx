// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

global.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
};
window.HTMLElement.prototype.scrollIntoView = vi.fn();
window.HTMLElement.prototype.hasPointerCapture = vi.fn();
window.HTMLElement.prototype.releasePointerCapture = vi.fn();

const updateMock = vi.fn();
const detailMock = vi.fn();
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({
    has: () => true,
    hasAny: () => true,
    hasAll: () => true,
}) }));
vi.mock("@/features/inventory/rm/rm.service", () => ({
    update: (...args: unknown[]) => updateMock(...args),
    detail: (...args: unknown[]) => detailMock(...args),
}));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [{ value: "Meter", label: "Meter" }], isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock("@/features/master/rm-category/use.rm-category", () => ({ useRMCategorySelector: () => ({ options: [], isLoading: false, isError: false, refetch: vi.fn() }) }));
vi.mock("@/features/suppliers/use.supplier-options", () => ({
    useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false }),
}));
vi.mock("@/features/master/exchange-rate/use.exchange-rate", () => ({
    useConvertToIdr: () => ({ idr: null, rate: null, fetched_at: null, stale: false }),
}));

import { EditRMBody } from "@/features/inventory/rm/components/form/edit";

const link = {
    supplier_slug: "pt-aroma", supplier_name: "PT Aroma", supplier_country: "Indonesia", supplier_source: "LOCAL",
    supplier_currency: "IDR", currency: "IDR", unit_price: 1000, min_buy: null, lead_time: null, is_preferred: true,
};

function renderDialog() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <EditRMBody slug="kain-katun" />
        </QueryClientProvider>,
    );
}

describe("EditRMBody — supplier rows with empty optional fields", () => {
    beforeEach(() => {
        updateMock.mockReset();
        detailMock.mockReset();
        updateMock.mockResolvedValue({ slug: "kain-katun" });
        detailMock.mockResolvedValue({
            name: "Kain Katun", slug: "kain-katun", sku: "RM-001", roles: ["RM"], status: "ACTIVE", min_stock: null, unit: "Meter", raw_mat_category: null,
            suppliers: [link], is_others: true, z_value: 1.8,
        });
    });

    test("an unchanged edit with empty lead time and MoQ sends null for both", async () => {
        renderDialog();
        await screen.findByDisplayValue("Kain Katun");
        await screen.findByLabelText("Lead time supplier 1");
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(updateMock).toHaveBeenCalled());
        const body = updateMock.mock.calls[0][1] as { suppliers: Array<{ min_buy: number | null; lead_time: number | null }> };
        expect(body.suppliers.map(({ min_buy, lead_time }) => ({ min_buy, lead_time }))).toEqual([{ min_buy: null, lead_time: null }]);
    });

    test("a real invalid lead time still blocks the request and shows its error in the table", async () => {
        renderDialog();
        await screen.findByDisplayValue("Kain Katun");
        fireEvent.change(await screen.findByLabelText("Lead time supplier 1"), { target: { value: "0" } });
        // jsdom blocks a click on submit when the native min=1 fails; submit the form so the schema decides.
        fireEvent.submit(screen.getByLabelText("Lead time supplier 1").closest("form")!);

        expect((await screen.findAllByRole("alert")).length).toBeGreaterThan(0);
        expect(screen.getByLabelText("Lead time supplier 1").getAttribute("aria-invalid")).toBe("true");
        expect(updateMock).not.toHaveBeenCalled();
    });
});
