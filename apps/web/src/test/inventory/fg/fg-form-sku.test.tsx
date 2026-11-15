/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Provider, createStore } from "jotai";
import { useFormContext } from "react-hook-form";
import { currentUserAtom } from "@/features/auth/auth.store";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import type { RequestFGDTO, ResponseFGDTO } from "@erp/shared/inventory/fg/fg.schema";

const state = vi.hoisted(() => ({ createFG: vi.fn(), updateFG: vi.fn() }));
const fg: ResponseFGDTO = {
    slug: "fg-a", sku: "FG_A", name: "Product", gender: "UNISEX", status: "ACTIVE", size: 100,
    category: "EDP", unit: "PCS", forecast_param: null, roles: ["FG", "RM"], forecast_group: null,
    description: null, is_others: false, updated_by: null, created_at: new Date(), updated_at: new Date(), deleted_at: null,
};

vi.mock("@/features/inventory/fg/use.fg", () => ({
    useFormInventoryFG: () => ({ create: { isPending: false, mutateAsync: state.createFG }, update: { isPending: false, mutateAsync: state.updateFG } }),
    useInventoryFG: () => ({ fg, isLoading: false, refetch: async () => fg }),
}));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));
vi.mock("@/components/ui/form/createable.combobox", () => ({
    EnhancedCreatableCombobox: ({ name }: { name: string }) => {
        const form = useFormContext<RequestFGDTO>();
        return name === "size" ? <input aria-label="Ukuran fixture" {...form.register("size", { valueAsNumber: true })} /> : null;
    },
}));

import { CreateFGBody } from "@/features/inventory/fg/components/form/create";
import { EditFGBody } from "@/features/inventory/fg/components/form/edit";

function mount(mode: "create" | "edit") {
    const store = createStore();
    store.set(currentUserAtom, { id: "staff", email: "staff@example.test", status: "ACTIVE", role: "staff", is_system: false, permissions: ["inventory:fg:write"], profile: { first_name: "Staff", last_name: null, photo: null } });
    render(<Provider store={store}>{mode === "create" ? <CreateFGBody /> : <EditFGBody slug="fg-a" />}</Provider>);
    return { store };
}

function fillCreate() {
    fireEvent.change(screen.getByLabelText(/^SKU/), { target: { value: "FG_NEW" } });
    fireEvent.change(screen.getByLabelText(/NAMA PRODUK/), { target: { value: "Produk Baru" } });
    fireEvent.change(screen.getByLabelText("Ukuran fixture"), { target: { value: "100" } });
}

beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    HTMLElement.prototype.scrollIntoView = vi.fn();
    HTMLElement.prototype.hasPointerCapture = () => false;
    HTMLElement.prototype.releasePointerCapture = vi.fn();
    state.createFG.mockResolvedValue(fg);
    state.updateFG.mockResolvedValue(fg);
});
afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
});

describe("Tambah Produk (IM1b, IM2, ui.md Create dialog)", () => {
    test("labels the identity field SKU and shows no pair or RM planning section", () => {
        mount("create");
        expect(screen.getByLabelText(/^SKU/)).toBeTruthy();
        expect(screen.queryByLabelText(/KODE PRODUK/)).toBeNull();
        expect(screen.queryByText("RM Pasangan")).toBeNull();
        expect(screen.queryByText("Rekomendasi RM")).toBeNull();
        expect(screen.queryByText(/Buat RM pasangan/i)).toBeNull();
    });

    test("status choices read Aktif, New Launching, Discontinue", () => {
        mount("create");
        fireEvent.click(screen.getByLabelText("STATUS"));
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Aktif", "New Launching", "Discontinue"]);
    });

    test("sends sku and no pair field", async () => {
        mount("create");
        fillCreate();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Produk" }));

        await waitFor(() => expect(state.createFG).toHaveBeenCalledTimes(1));
        const body = state.createFG.mock.calls[0][0];
        expect(body.sku).toBe("FG_NEW");
        expect(body).not.toHaveProperty("code");
        expect(body).not.toHaveProperty("paired_rm");
        expect(body).not.toHaveProperty("count_fg_stock_in_rm_planning");
    });

    test("a taken SKU (409 ITEM_SKU_TAKEN) shows at the sku field", async () => {
        state.createFG.mockRejectedValueOnce(new ApiClientError(409, "SKU taken", { code: "ITEM_SKU_TAKEN" }));
        mount("create");
        fillCreate();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Produk" }));

        expect(await screen.findByText("SKU sudah dipakai barang lain.")).toBeTruthy();
    });

    test("any other failure goes to the error toast", async () => {
        state.createFG.mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        const { store } = mount("create");
        fillCreate();
        fireEvent.click(screen.getByRole("button", { name: "Simpan Produk" }));

        await waitFor(() => expect(store.get(errorAtom)).toMatchObject({ message: "Gagal" }));
    });
});

describe("Ubah Produk of a dual-role item (IM1a, IM19)", () => {
    test("shows the SKU read-only and no pair section", () => {
        mount("edit");
        const sku = screen.getByLabelText(/^SKU/);
        expect(sku.getAttribute("value")).toBe("FG_A");
        expect(sku.hasAttribute("readonly")).toBe(true);
        expect(screen.getByText("SKU tidak dapat diubah.")).toBeTruthy();
        expect(screen.queryByText("RM Pasangan")).toBeNull();
        expect(screen.queryByText("Rekomendasi RM")).toBeNull();
    });

    test("update body omits sku and pair fields", async () => {
        mount("edit");
        fireEvent.click(await screen.findByRole("button", { name: "Update Produk" }));

        await waitFor(() => expect(state.updateFG).toHaveBeenCalledTimes(1));
        const { slug, body } = state.updateFG.mock.calls[0][0];
        expect(slug).toBe("fg-a");
        expect(body).not.toHaveProperty("sku");
        expect(body).not.toHaveProperty("code");
        expect(body).not.toHaveProperty("paired_rm");
        expect(body).not.toHaveProperty("count_fg_stock_in_rm_planning");
    });
});
