/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ResponseDiscontinueFgDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { ALKOHOL_ITEM_ID, FG_ITEM_ID, fgRow } from "./discontinue.fixtures";

// cmdk (the combobox list) reads ResizeObserver and scrollIntoView, which jsdom lacks.
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
vi.stubGlobal("ResizeObserver", ResizeObserverMock);
Element.prototype.scrollIntoView = vi.fn();

const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn() }));
vi.mock("@/features/forecast/discontinue/use.discontinue", () => ({
    useFormDiscontinueAnchor: () => ({ save: { mutateAsync: mocks.mutateAsync, isPending: false } }),
}));

import { AnchorDialog } from "@/features/forecast/discontinue/components/anchor-dialog";

const period = { month: 11, year: 2026 };
const withAnchor: ResponseDiscontinueFgDTO = fgRow({
    anchor: { item_id: ALKOHOL_ITEM_ID, sku: "RM-1", name: "Alkohol", uom: "KG", quantity: 12.5, equivalent_fg: 6.25, valid: true },
});

function renderDialog(row: ResponseDiscontinueFgDTO = withAnchor, onClose = vi.fn()) {
    const store = createStore();
    render(
        <JotaiProvider store={store}>
            <AnchorDialog row={row} period={period} onClose={onClose} />
        </JotaiProvider>,
    );
    return { store, onClose };
}

const quantityInput = (): HTMLInputElement => {
    const input = screen.getByLabelText("Kuantitas material yang dihabiskan");
    if (!(input instanceof HTMLInputElement)) throw new Error("The quantity field is not an input");
    return input;
};

afterEach(() => vi.resetAllMocks());

describe("AnchorDialog", () => {
    it("starts from the saved anchor and sends fg_item_id, anchor_item_id, quantity, month, and year on submit", async () => {
        mocks.mutateAsync.mockResolvedValueOnce(withAnchor);
        const { onClose } = renderDialog();

        expect(quantityInput().value).toBe("12.5");
        fireEvent.change(quantityInput(), { target: { value: "20,25" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mocks.mutateAsync.mock.calls).toEqual([[{ fg_item_id: FG_ITEM_ID, month: 11, year: 2026, anchor_item_id: ALKOHOL_ITEM_ID, quantity: 20.25 }]]);
    });

    it("lists each recipe material by SKU, name, and unit in the combobox", async () => {
        renderDialog(fgRow({ anchor: null }));

        fireEvent.click(screen.getByRole("combobox"));

        expect(await screen.findByText("RM-1 · Alkohol (KG)")).toBeTruthy();
        expect(screen.getByText("RM-2 · Botol (PCS)")).toBeTruthy();
        expect(screen.getByText("Kuantitas resep 2 KG")).toBeTruthy();
    });

    it("shows the stock unit of the anchor material as the quantity suffix", () => {
        renderDialog();

        expect(screen.getByText("KG")).toBeTruthy();
    });

    it("shows a validation message and does not call the server for an empty or zero quantity", async () => {
        renderDialog();

        fireEvent.change(quantityInput(), { target: { value: "" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Kuantitas wajib diisi")).toBeTruthy();

        fireEvent.change(quantityInput(), { target: { value: "0" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Kuantitas harus lebih dari 0")).toBeTruthy();
        expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });

    it("maps a server 400 detail onto the quantity field and keeps the dialog open", async () => {
        mocks.mutateAsync.mockRejectedValueOnce(new ApiClientError(400, "Validasi gagal", { details: [{ path: ["quantity"], message: "Kuantitas maksimal 999.999.999.999" }] }));
        const { onClose } = renderDialog();

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        expect(await screen.findByText("Kuantitas maksimal 999.999.999.999")).toBeTruthy();
        expect(onClose).not.toHaveBeenCalled();
    });

    it("shows another server error, such as a material that left the recipe, in the error toast", async () => {
        mocks.mutateAsync.mockRejectedValueOnce(new ApiClientError(400, "Material bukan bagian dari resep FG ini"));
        const { store, onClose } = renderDialog();

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("Material bukan bagian dari resep FG ini"));
        expect(onClose).not.toHaveBeenCalled();
    });

    it("warns about an invalid anchor and asks for a new material", () => {
        renderDialog({ ...withAnchor, anchor: { item_id: "3e8c9da1-4f50-4162-9d2e-3f4a5b6c7d8e", sku: "RM-9", name: "RM Lama", uom: "KG", quantity: 5, equivalent_fg: 0, valid: false } });

        expect(screen.getByRole("alert").textContent).toContain("Anchor tidak valid");
        expect(screen.getByRole("alert").textContent).toContain("RM Lama");
    });

    it("closes without a request on cancel", () => {
        const { onClose } = renderDialog();

        fireEvent.click(screen.getByRole("button", { name: "Batal" }));

        expect(onClose).toHaveBeenCalled();
        expect(mocks.mutateAsync).not.toHaveBeenCalled();
    });
});
