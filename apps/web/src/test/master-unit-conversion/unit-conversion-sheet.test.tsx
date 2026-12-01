/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { errorAtom } from "@/shared/store";
import { createStore, Provider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UnitConversionSheet } from "@/features/master/unit-conversion/components/unit-conversion-sheet";
import { createUnitConversionFormSchema, toCreateUnitConversion } from "@/features/master/unit-conversion/unit-conversion-form.schema";

Element.prototype.scrollIntoView = vi.fn();
const state = vi.hoisted(() => ({ editable: false, create: vi.fn(), update: vi.fn(), convertError: null as Error | null, value: "0.001437", params: vi.fn() }));
const detail = vi.hoisted(() => ({ id: 1, name: "Absorb", base_unit: { id: 1, name: "KG" }, levels: [{ parent_unit: { id: 1, name: "KG" }, parent_quantity: 5000, child_unit: { id: 2, name: "PACK" }, child_quantity: 150 }, { parent_unit: { id: 2, name: "PACK" }, parent_quantity: 1, child_unit: { id: 3, name: "PCS" }, child_quantity: 100 }], units: [{ unit: { id: 3, name: "PCS" }, value_in_base: "0.001437" }], item_count: 4, version: 1 }));
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => state.editable }) }));
vi.mock("@/features/master/unit/use.unit", () => ({ useInventoryUnit: () => ({ units: { items: [{ id: 1, name: "KG" }, { id: 2, name: "PACK" }, { id: 3, name: "PCS" }] } }) }));
vi.mock("@/features/master/unit-conversion/use.unit-conversion", () => ({
    useUnitConversionDetail: () => ({ data: detail, isLoading: false }),
    useUnitConversionConvert: (_id: number, params: unknown) => (state.params(params), { data: state.convertError ? undefined : { value: state.value, to_unit: { name: "KG" } }, isError: !!state.convertError, error: state.convertError }),
    useFormUnitConversion: () => ({ create: { mutateAsync: state.create }, update: { mutateAsync: state.update } }),
}));

it("validates duplicate units and quantity limits and converts a branch", () => {
    const values = { name: "Absorb", base_unit_id: 1, version: 1, levels: [{ parent_unit_id: 1, parent_quantity: 5000, child_unit_id: 2, child_quantity: 150 }, { parent_unit_id: 1, parent_quantity: 1, child_unit_id: 3, child_quantity: 1 }] };
    expect(toCreateUnitConversion(createUnitConversionFormSchema.parse(values))).toEqual({ name: values.name, base_unit_id: values.base_unit_id, levels: values.levels });
    expect(createUnitConversionFormSchema.safeParse({ ...values, levels: [...values.levels, { ...values.levels[0], parent_quantity: 0 }] }).success).toBe(false);
    expect(createUnitConversionFormSchema.safeParse({ ...values, levels: [{ ...values.levels[0], parent_quantity: 0.0000001 }] }).success).toBe(false);
    expect(createUnitConversionFormSchema.safeParse({ ...values, levels: [{ ...values.levels[0], parent_quantity: -1 }] }).success).toBe(false);
    expect(createUnitConversionFormSchema.safeParse({ ...values, levels: [{ ...values.levels[0], parent_quantity: 1_000_000_001 }] }).success).toBe(false);
    expect(createUnitConversionFormSchema.safeParse({ ...values, levels: [{ ...values.levels[0], child_unit_id: 1 }] }).success).toBe(false);
    expect(createUnitConversionFormSchema.safeParse({ ...values, levels: Array.from({ length: 20 }, (_, index) => ({ ...values.levels[0], child_unit_id: index + 2 })) }).success).toBe(false);
});

it("shows a saved conversion read-only and keeps Cek hitung", () => {
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    expect(screen.getByRole("button", { name: "Cek hitung" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simpan" })).toBeNull();
});


it("protects parent rows and warns before discarding changes", () => {
    state.editable = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    expect(screen.getByRole("button", { name: "Hapus tingkat 1" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("Hapus tingkat anak terlebih dahulu.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Berubah" } });
    expect(screen.getByText("Simpan dulu untuk cek hitung dengan data baru")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    expect(screen.getByText("Buang perubahan?")).toBeTruthy();
    state.editable = false;
});

it("shows the stored calculation with Indonesian decimal separators", () => {
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    expect(screen.getByText("Hasil: 0,001437 KG")).toBeTruthy();
});

it("validates Cek hitung before requesting a conversion", () => {
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    expect(screen.getByText("Angka harus lebih dari 0")).toBeTruthy();
    expect(screen.queryByText("Hasil: 0,001437 KG")).toBeNull();
});


it("maps server field errors to the conversion form", async () => {
    state.editable = true;
    const { ApiClientError } = await import("@/lib/api");
    state.update.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { details: [{ path: ["levels", 0, "parent_quantity"], message: "Angka tidak valid" }] }));
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByText("Angka tidak valid")).toBeTruthy());
    state.editable = false;
});

it("maps a duplicate name conflict to the name field", async () => {
    state.editable = true;
    const { ApiClientError } = await import("@/lib/api");
    state.update.mockRejectedValueOnce(new ApiClientError(409, "Duplikat", { details: [{ path: "name", message: "Nama sudah ada" }] }));
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(screen.getByText("Nama sudah ada")).toBeTruthy());
    state.editable = false;
});


it("shows a calculation server error at its field", async () => {
    const { ApiClientError } = await import("@/lib/api");
    state.convertError = new ApiClientError(422, "Invalid", { details: [{ path: "from_unit_id", message: "Satuan tidak ada di konversi ini" }] });
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    expect(screen.getByText("Satuan tidak ada di konversi ini")).toBeTruthy();
    state.convertError = null;
});


it("creates a conversion from the panel", async () => {
    state.editable = true;
    state.create.mockResolvedValueOnce({});
    const onOpenChange = vi.fn();
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={null} onOpenChange={onOpenChange} /></QueryClientProvider></Provider>);
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Absorb" } });
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Satuan dasar" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "KG" }));
    fireEvent.click(screen.getByRole("button", { name: "Tambah tingkat" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Satuan anak 1" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "PACK" }));
    fireEvent.click(screen.getByRole("button", { name: "Tambah tingkat" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Satuan anak 2" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "PCS" }));
    fireEvent.click(screen.getByRole("button", { name: "Tambah" }));
    await waitFor(() => expect(state.create).toHaveBeenCalledWith({ name: "Absorb", base_unit_id: 1, levels: [{ parent_unit_id: 1, parent_quantity: 1, child_unit_id: 2, child_quantity: 1 }, { parent_unit_id: 1, parent_quantity: 1, child_unit_id: 3, child_quantity: 1 }] }));
    state.editable = false;
});


it("offers the base unit as source and target for the stored conversion", async () => {
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Dari" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "KG" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Ke" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "KG" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Dari" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "PCS" }));
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    expect(state.params).toHaveBeenLastCalledWith({ quantity: 1, from_unit_id: 3, to_unit_id: 1 });
    expect(screen.getByText("Hasil: 0,001437 KG")).toBeTruthy();
});

it("formats a large decimal without losing digits", () => {
    state.value = "10000000000000001.5";
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    expect(screen.getByText("Hasil: 10.000.000.000.000.001,5 KG")).toBeTruthy();
    state.value = "0.001437";
});

it("shows the number of items using a saved conversion", () => {
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    expect(screen.getByText("Dipakai 4 item")).toBeTruthy();
});

it("shows a generic error for an unknown save failure", async () => {
    state.editable = true;
    state.update.mockRejectedValueOnce(new Error("internal detail"));
    const store = createStore();
    render(<Provider store={store}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Terjadi kesalahan. Coba lagi."));
    state.editable = false;
});
