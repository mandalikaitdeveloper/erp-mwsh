/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ReactNode } from "react";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom } from "@/shared/store";
import { WarehouseMainDialog } from "@/features/warehouse/components/warehouse-main-dialog";

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const hooks = vi.hoisted(() => ({
    mutateAsync: vi.fn(),
    isPending: false,
    options: { items: [] as unknown[] },
}));
vi.mock("@/features/warehouse/use.warehouse", () => ({
    useActionSetWarehouseMain: () => ({ mutateAsync: hooks.mutateAsync, isPending: hooks.isPending }),
    useWarehouseSupplyOptions: () => ({ data: hooks.options, isLoading: false, isError: false }),
}));

const warehouse = (overrides: Partial<ResponseWarehouseDTO>): ResponseWarehouseDTO => ({
    slug: "gudang-a",
    name: "Gudang A",
    type: ["RAW_MATERIAL"],
    stock_role: "STANDARD",
    opname_tolerance_pct: 0,
    address: null,
    latitude: null,
    longitude: null,
    updated_by: null,
    created_at: new Date("2026-01-01"),
    updated_at: new Date("2026-01-02"),
    deleted_at: null,
    main_kind: null,
    ...overrides,
});

const TARGET = warehouse({});
const BOTH_TYPES = warehouse({ slug: "gudang-h", name: "Gudang H", type: ["RAW_MATERIAL", "FINISH_GOODS"] });
const HOLDER_RM = warehouse({ slug: "gudang-pusat-rm", name: "Gudang Pusat RM", main_kind: "RAW_MATERIAL" });

function renderDialog(target: ResponseWarehouseDTO, onOpenChange = vi.fn()) {
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>;
    render(<WarehouseMainDialog open warehouse={target} onOpenChange={onOpenChange} />, { wrapper });
    return { store, onOpenChange };
}

beforeEach(() => {
    hooks.mutateAsync.mockReset();
    hooks.isPending = false;
    hooks.options = { items: [HOLDER_RM] };
});
afterEach(() => cleanup());

describe("WarehouseMainDialog (supply ui.md → main mark)", () => {
    it("AC17: the field Tipe gudang utama offers only the types of the Warehouse", () => {
        renderDialog(TARGET);
        expect(screen.getByRole("heading", { name: "Jadikan Gudang Utama" })).toBeDefined();
        expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["RM"]);
    });

    it("AC17: a Warehouse of both types offers RM and FG", () => {
        renderDialog(BOTH_TYPES);
        expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["RM", "FG"]);
    });

    it("AC16: the dialog names the current holder of the chosen mark and says the mark moves", () => {
        renderDialog(TARGET);
        expect(screen.getByText("Gudang Utama RM sekarang: Gudang Pusat RM. Tanda pindah ke gudang ini.")).toBeDefined();
    });

    it("AC16: without a holder the dialog says no Warehouse holds the mark", () => {
        hooks.options = { items: [] };
        renderDialog(TARGET);
        expect(screen.getByText("Belum ada Gudang Utama RM. Gudang ini menjadi gudang utama pertama.")).toBeDefined();
    });

    it("AC16: Simpan posts the chosen type and closes the dialog", async () => {
        hooks.mutateAsync.mockResolvedValue(TARGET);
        const { onOpenChange } = renderDialog(TARGET);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(hooks.mutateAsync).toHaveBeenCalledWith({ slug: "gudang-a", body: { main_kind: "RAW_MATERIAL" } }));
        await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    });

    it("AC17: a Warehouse of two types needs a choice before Simpan sends anything", async () => {
        renderDialog(BOTH_TYPES);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText("Pilih tipe gudang utama")).toBeDefined();
        expect(hooks.mutateAsync).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("radio", { name: "FG" }));
        hooks.mutateAsync.mockResolvedValue(BOTH_TYPES);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(hooks.mutateAsync).toHaveBeenCalledWith({ slug: "gudang-h", body: { main_kind: "FINISH_GOODS" } }));
    });

    it("AC17: 422 WAREHOUSE_MAIN_INVALID shows on the field and keeps the dialog open", async () => {
        const message = "Gudang ini tidak dapat menjadi gudang utama untuk tipe ini";
        hooks.mutateAsync.mockRejectedValue(new ApiClientError(422, message, { code: "WAREHOUSE_MAIN_INVALID", message }));
        const { onOpenChange } = renderDialog(TARGET);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        expect(await screen.findByText(message)).toBeDefined();
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("AC21: 409 WAREHOUSE_HAS_SUPPLY shows the supplier names in the dialog", async () => {
        const message = "Gudang masih dipasok oleh Gudang C. Hapus relasi pasokan dulu.";
        hooks.mutateAsync.mockRejectedValue(new ApiClientError(409, message, { code: "WAREHOUSE_HAS_SUPPLY", message }));
        const { onOpenChange } = renderDialog(TARGET);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("Gudang C");
        expect(onOpenChange).not.toHaveBeenCalled();
    });

    it("409 CONFLICT shows the error toast Gudang utama sedang berubah, coba lagi", async () => {
        hooks.mutateAsync.mockRejectedValue(new ApiClientError(409, "Conflict", { code: "CONFLICT", message: "Conflict" }));
        const { store, onOpenChange } = renderDialog(TARGET);
        fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
        await waitFor(() => expect(store.get(errorAtom)).toEqual({ message: "Gudang utama sedang berubah, coba lagi" }));
        expect(onOpenChange).not.toHaveBeenCalled();
    });
});
