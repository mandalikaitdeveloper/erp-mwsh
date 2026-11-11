// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserverMock;
HTMLElement.prototype.scrollIntoView = vi.fn();

const createMock = vi.fn();
// FQ03: mock the feature hook module, not the service below it.
vi.mock("@/features/master/charge-category/use.charge-category", () => ({
    useChargeCategory: () => ({ chargeCategory: undefined }),
    useFormChargeCategory: () => ({ create: { mutateAsync: createMock, isPending: false }, update: { mutateAsync: vi.fn(), isPending: false } }),
}));

import { ChargeCategoryFormDialog } from "@/features/master/charge-category/components/charge-category-form-dialog";

beforeEach(() => createMock.mockReset().mockResolvedValue({}));

// po-discount AC16, ui.md: with the treatment "Diskon", "Ditagih oleh" is fixed to Supplier and cannot change.
describe("ChargeCategoryFormDialog, treatment Diskon", () => {
    test("offers Diskon with its help text, and locks Ditagih oleh to Supplier", async () => {
        render(<ChargeCategoryFormDialog id={null} open onOpenChange={vi.fn()} />);
        const billedBy = screen.getByRole("combobox", { name: /Ditagih oleh/ });
        expect(billedBy.textContent).toContain("Pihak ketiga");
        expect(billedBy.hasAttribute("disabled")).toBe(false);

        fireEvent.click(screen.getByRole("combobox", { name: /Perlakuan/ }));
        expect(await screen.findByText("Mengurangi nilai barang dan tagihan supplier")).toBeDefined();
        fireEvent.click(screen.getByText("Diskon"));

        await waitFor(() => expect(screen.getByRole("combobox", { name: /Ditagih oleh/ }).textContent).toContain("Supplier"));
        expect(screen.getByRole("combobox", { name: /Ditagih oleh/ }).hasAttribute("disabled")).toBe(true);
        expect(screen.getByText("Diskon selalu ditagih oleh Supplier (terkunci).")).toBeDefined();
    });

    test("submits the treatment DISCOUNT with billed_by SUPPLIER", async () => {
        render(<ChargeCategoryFormDialog id={null} open onOpenChange={vi.fn()} />);
        fireEvent.change(screen.getByLabelText(/Nama jenis biaya/), { target: { value: "Diskon" } });
        fireEvent.click(screen.getByRole("combobox", { name: /Perlakuan/ }));
        fireEvent.click(await screen.findByText("Diskon", { selector: "[role='option'] *, [role='option']" }));
        fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
        await waitFor(() => expect(createMock).toHaveBeenCalled());
        expect(createMock.mock.calls).toEqual([[{ name: "Diskon", treatment: "DISCOUNT", billed_by: "SUPPLIER", is_active: true, default_charge_type: null, default_percent_value: null }]]);
    });
});
