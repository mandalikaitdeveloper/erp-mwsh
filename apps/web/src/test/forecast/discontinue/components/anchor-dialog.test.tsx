/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ResponseDiscontinueFgDTO } from "@erp/shared/forecast/discontinue/discontinue.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";

const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn() }));
vi.mock("@/features/forecast/discontinue/use.discontinue", () => ({
    useFormDiscontinueAnchor: () => ({ save: { mutateAsync: mocks.mutateAsync, isPending: false } }),
}));

import { AnchorDialog } from "@/features/forecast/discontinue/components/anchor-dialog";

const period = { month: 11, year: 2026 };
const recipeRms = [
    { rm_slug: "rm-alkohol", rm_code: "RM-1", rm_name: "Alkohol", uom: "KG", effective_quantity: 2 },
    { rm_slug: "rm-botol", rm_code: "RM-2", rm_name: "Botol", uom: "PCS", effective_quantity: 1 },
];
const withAnchor: ResponseDiscontinueFgDTO = {
    fg_slug: "fg-aurora",
    fg_code: "FG-1",
    fg_name: "Aurora",
    anchor: { rm_slug: "rm-alkohol", rm_name: "Alkohol", quantity: 12.5, equivalent_fg: 6.25, valid: true },
    recipe_rms: recipeRms,
};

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
    const input = screen.getByLabelText("Kuantitas RM yang dihabiskan");
    if (!(input instanceof HTMLInputElement)) throw new Error("The quantity field is not an input");
    return input;
};

afterEach(() => vi.resetAllMocks());

describe("AnchorDialog", () => {
    it("starts from the saved anchor and sends the converted request on submit", async () => {
        mocks.mutateAsync.mockResolvedValueOnce(withAnchor);
        const { onClose } = renderDialog();

        expect(quantityInput().value).toBe("12.5");
        fireEvent.change(quantityInput(), { target: { value: "20,25" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(mocks.mutateAsync.mock.calls).toEqual([[{ fg_slug: "fg-aurora", month: 11, year: 2026, anchor_rm_slug: "rm-alkohol", quantity: 20.25 }]]);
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

    it("shows another server error, such as an RM that left the recipe, in the error toast", async () => {
        mocks.mutateAsync.mockRejectedValueOnce(new ApiClientError(400, "RM bukan bagian dari resep FG ini"));
        const { store, onClose } = renderDialog();

        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));

        await waitFor(() => expect(store.get(errorAtom).message).toBe("RM bukan bagian dari resep FG ini"));
        expect(onClose).not.toHaveBeenCalled();
    });

    it("warns about an invalid anchor and asks for a new RM", () => {
        renderDialog({ ...withAnchor, anchor: { rm_slug: "rm-lama", rm_name: "RM Lama", quantity: 5, equivalent_fg: 0, valid: false } });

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
