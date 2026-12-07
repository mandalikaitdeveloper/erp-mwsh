/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { errorAtom } from "@/shared/store";
import { createStore, Provider } from "jotai";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UnitConversionSheet } from "@/features/master/unit-conversion/components/unit-conversion-sheet";
import { createUnitConversionFormSchema, toCreateUnitConversion } from "@/features/master/unit-conversion/unit-conversion-form.schema";

Element.prototype.scrollIntoView = vi.fn();
const state = vi.hoisted(() => ({ editable: false, create: vi.fn(), update: vi.fn(), convertError: null as Error | null, value: "0.001437", params: vi.fn(), detailError: false, detailLoading: false, lookupError: false, lookupLoading: false, refetch: vi.fn(), lookupRefetch: vi.fn(), fetching: false, convertRefetch: vi.fn() }));
const detail = vi.hoisted(() => ({ id: 1, name: "Absorb", base_unit: { id: 1, name: "KG" }, levels: [{ parent_unit: { id: 1, name: "KG" }, parent_quantity: 5000, child_unit: { id: 2, name: "PACK" }, child_quantity: 150 }, { parent_unit: { id: 2, name: "PACK" }, parent_quantity: 1, child_unit: { id: 3, name: "PCS" }, child_quantity: 100 }], units: [{ unit: { id: 3, name: "PCS" }, value_in_base: "0.001437" }], item_count: 4, version: 1 }));
const navigation = vi.hoisted(() => ({ options: null as null | { shouldBlockFn: () => boolean; enableBeforeUnload: () => boolean }, blocked: false, proceed: vi.fn(), reset: vi.fn() }));
vi.mock("@tanstack/react-router", async (original) => ({ ...(await original<typeof import("@tanstack/react-router")>()), useBlocker: (options: typeof navigation.options) => { navigation.options = options; return { status: navigation.blocked ? "blocked" : "idle", proceed: navigation.proceed, reset: navigation.reset }; } }));
const secondDetail = { ...detail, id: 2, name: "Second", version: 2 };
vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => state.editable }) }));
vi.mock("@/features/master/unit/use.unit", () => ({ useInventoryUnit: () => ({ units: state.lookupLoading ? undefined : { items: [{ id: 1, name: "KG" }, { id: 2, name: "PACK" }, { id: 3, name: "PCS" }, { id: 4, name: "LEMBAR" }] }, isLoading: state.lookupLoading, isError: state.lookupError, refetch: state.lookupRefetch }) }));
vi.mock("@/features/master/unit-conversion/use.unit-conversion", () => ({
    useUnitConversionDetail: (id: number | null) => ({ data: id === 2 ? secondDetail : detail, isLoading: state.detailLoading, isError: state.detailError, refetch: state.refetch }),
    useUnitConversionConvert: (_id: number, params: unknown) => (state.params(params), { data: state.convertError ? undefined : { value: state.value, to_unit: { name: "KG" } }, isError: !!state.convertError, isFetching: state.fetching, error: state.convertError, refetch: state.convertRefetch }),
    useFormUnitConversion: () => ({ create: { mutateAsync: state.create }, update: { mutateAsync: state.update } }),
}));

afterEach(() => { vi.clearAllMocks(); state.editable = false; state.value = "0.001437"; state.convertError = null; state.detailError = false; state.detailLoading = false; state.lookupError = false; state.lookupLoading = false; state.fetching = false; navigation.blocked = false; navigation.options = null; });

it("preserves the base and first parent when the unit lookup resolves after detail", async () => {
    state.editable = true;
    state.lookupLoading = true;
    state.update.mockResolvedValueOnce({});
    const store = createStore();
    const client = new QueryClient();
    const tree = () => <Provider store={store}><QueryClientProvider client={client}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>;
    const view = render(tree());
    const nativeBase = document.querySelector("select");
    expect(nativeBase).not.toBeNull();
    fireEvent.change(nativeBase!, { target: { value: "" } });
    state.lookupLoading = false;
    view.rerender(tree());
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Satuan dasar" }).textContent).toContain("KG"));
    expect(screen.getByRole("combobox", { name: "Satuan induk 1" }).textContent).toContain("KG");
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(state.update).toHaveBeenCalledWith({ id: 1, body: { name: "Absorb", base_unit_id: 1, version: 1, levels: [{ parent_unit_id: 1, parent_quantity: 5000, child_unit_id: 2, child_quantity: 150 }, { parent_unit_id: 2, parent_quantity: 1, child_unit_id: 3, child_quantity: 100 }] } }));
});

it("validates quantity limits and converts a branch", () => {
    const values = { name: "Absorb", base_unit_id: 1, levels: [{ parent_unit_id: 1, parent_quantity: 5000, child_unit_id: 2, child_quantity: 150 }, { parent_unit_id: 1, parent_quantity: 1, child_unit_id: 3, child_quantity: 1 }] };
    expect(createUnitConversionFormSchema.safeParse({ ...values, version: 1 }).success).toBe(false);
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

it("runs Cek hitung on Enter without submitting the sheet", () => {
    state.editable = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    fireEvent(screen.getByLabelText("Jumlah"), event);
    expect(event.defaultPrevented).toBe(true);
    expect(state.update).not.toHaveBeenCalled();
    expect(state.create).not.toHaveBeenCalled();
    expect(state.params).toHaveBeenLastCalledWith({ quantity: 1, from_unit_id: 1, to_unit_id: 1 });
    state.editable = false;
});

it("clears an invalid parent when the base changes", async () => {
    state.editable = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Satuan dasar" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "PCS" }));
    expect(screen.getByRole("combobox", { name: "Satuan induk 1" }).textContent).toContain("Pilih satuan");
    state.editable = false;
});

it("hides a previous calculation when its quantity changes", () => {
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    expect(screen.getByText("Hasil: 0,001437 KG")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "2" } });
    expect(screen.queryByText("Hasil: 0,001437 KG")).toBeNull();
});

it("rejects duplicate children and a child equal to the base", () => {
    const row = { parent_unit_id: 1, parent_quantity: 1, child_unit_id: 2, child_quantity: 1 };
    const duplicate = createUnitConversionFormSchema.safeParse({ name: "X", base_unit_id: 1, levels: [row, row] });
    const base = createUnitConversionFormSchema.safeParse({ name: "X", base_unit_id: 1, levels: [{ ...row, parent_unit_id: 2, child_unit_id: 1 }] });
    expect(duplicate.success).toBe(false);
    expect(base.success).toBe(false);
    if (!duplicate.success) expect(duplicate.error.issues[0].path).toEqual(["levels", 1, "child_unit_id"]);
    if (!base.success) expect(base.error.issues[0].path).toEqual(["levels", 0, "child_unit_id"]);
});

it("discards changes only after Buang", () => {
    state.editable = true;
    const close = vi.fn();
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={close} /></QueryClientProvider></Provider>);
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Changed" } });
    fireEvent.click(screen.getByRole("button", { name: "Batal" }));
    fireEvent.click(screen.getByRole("button", { name: "Buang" }));
    expect(close).toHaveBeenCalledWith(false);
});

it("shows a 409 UNIT_IN_RECIPE_LINE message through errorAtom and keeps the sheet open with the edits (BR46, AC103)", async () => {
    state.editable = true;
    const { ApiClientError } = await import("@/lib/api");
    const message = "Satuan PCS KTP masih dipakai di resep: KTP-GOR. Ubah baris resep itu dulu.";
    state.update.mockRejectedValueOnce(new ApiClientError(409, message, {
        code: "UNIT_IN_RECIPE_LINE",
        details: { units: [{ unit_id: 4, name: "PCS KTP", recipes: ["KTP-GOR"], recipes_total: 1 }] },
    }));
    const store = createStore();
    const close = vi.fn();
    render(<Provider store={store}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={close} /></QueryClientProvider></Provider>);
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Absorb baru" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(store.get(errorAtom).message).toBe(message));
    expect(close).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Nama") as HTMLInputElement).value).toBe("Absorb baru");
});

it("maps a base-unit conflict and displays another conflict", async () => {
    state.editable = true;
    const { ApiClientError } = await import("@/lib/api");
    state.update.mockRejectedValueOnce(new ApiClientError(409, "Terkunci", { details: [{ path: "base_unit_id", message: "Satuan terkunci" }] })).mockRejectedValueOnce(new ApiClientError(409, "Konversi dipakai"));
    const store = createStore();
    render(<Provider store={store}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Satuan terkunci")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Konversi dipakai"));
});

it("removes a leaf and limits the form to 19 levels", () => {
    state.editable = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Hapus tingkat 2" }));
    expect(screen.queryByText("Tingkat 2")).toBeNull();
    for (let i = 0; i < 18; i++) fireEvent.click(screen.getByRole("button", { name: "Tambah tingkat" }));
    expect(screen.getByRole("button", { name: "Tambah tingkat" }).hasAttribute("disabled")).toBe(true);
});

it("retries a failed detail", () => {
    state.detailError = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("text-destructive");
    expect(alert.querySelector('[data-slot="alert-description"]')?.textContent).toContain("Konversi tidak dapat dimuat.");
    expect(alert.querySelector('[data-slot="alert-description"] button')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(state.refetch).toHaveBeenCalled();
});

it("clears a later parent when its earlier child changes", async () => {
    state.editable = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Satuan anak 1" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "LEMBAR" }));
    expect(screen.getByRole("combobox", { name: "Satuan induk 2" }).textContent).toContain("Pilih satuan");
});

it("shows a skeleton, lookup error retry, and a calculation spinner", () => {
    state.detailLoading = true;
    const view = render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    expect(screen.getByRole("status", { name: "Memuat konversi" })).toBeTruthy();
    view.unmount();
    state.detailLoading = false;
    state.lookupError = true;
    state.fetching = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    const alert = screen.getByRole("alert");
    expect(alert.className).toContain("text-destructive");
    expect(alert.querySelector('[data-slot="alert-description"]')?.textContent).toContain("Satuan tidak dapat dimuat.");
    expect(alert.querySelector('[data-slot="alert-description"] button')).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(state.lookupRefetch).toHaveBeenCalled();
    expect(screen.getByText("Memuat hasil...")).toBeTruthy();
});

it("hides a previous calculation when source or target changes", async () => {
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Dari" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "PCS" }));
    expect(screen.queryByText("Hasil: 0,001437 KG")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Ke" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "PCS" }));
    expect(screen.queryByText("Hasil: 0,001437 KG")).toBeNull();
});

it("announces unit lookup loading", () => {
    state.lookupLoading = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    expect(screen.getByText("Memuat satuan...")).toBeTruthy();
});

it("shows field errors when an edit form is invalid", async () => {
    state.editable = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Nama konversi wajib diisi")).toBeTruthy();
    expect(state.update).not.toHaveBeenCalled();
});

it("clears a child when it becomes the base unit", async () => {
    state.editable = true;
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Satuan dasar" }), { key: "ArrowDown" });
    fireEvent.click(await screen.findByRole("option", { name: "PCS" }));
    expect(screen.getByRole("combobox", { name: "Satuan anak 2" }).textContent).toContain("Pilih satuan");
});


it("resets dirty drafts when reopened and when switching records", async () => {
    state.editable = true;
    const wrap = (open: boolean, id: number | null) => <Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open={open} id={id} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>;
    const view = render(wrap(true, null));
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Draft" } });
    view.rerender(wrap(false, null));
    view.rerender(wrap(true, 1));
    expect((screen.getByLabelText("Nama") as HTMLInputElement).value).toBe("Absorb");
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Changed" } });
    view.rerender(wrap(true, 2));
    expect((screen.getByLabelText("Nama") as HTMLInputElement).value).toBe("Second");
    state.update.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(state.update).toHaveBeenCalledWith({ id: 2, body: { name: "Second", base_unit_id: 1, version: 2, levels: [{ parent_unit_id: 1, parent_quantity: 5000, child_unit_id: 2, child_quantity: 150 }, { parent_unit_id: 2, parent_quantity: 1, child_unit_id: 3, child_quantity: 100 }] } }));
});

it("shows a levels validation error", async () => {
    state.editable = true;
    const { ApiClientError } = await import("@/lib/api");
    state.update.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { details: [{ path: ["levels"], message: "Satuan sudah dihapus" }] }));
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Satuan sudah dihapus")).toBeTruthy();
});

it("retries the same failed calculation", () => {
    state.convertError = new Error("failure");
    render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    fireEvent.click(screen.getByRole("button", { name: "Cek hitung" }));
    expect(state.convertRefetch).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Terjadi kesalahan. Coba lagi.")).toBeTruthy();
});

it("blocks navigation and unload until the user discards changes", () => {
    state.editable = true;
    const view = render(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.change(screen.getByLabelText("Nama"), { target: { value: "Changed" } });
    expect(navigation.options?.shouldBlockFn()).toBe(true);
    expect(navigation.options?.enableBeforeUnload()).toBe(true);
    navigation.blocked = true;
    view.rerender(<Provider store={createStore()}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Buang" }));
    expect(navigation.proceed).toHaveBeenCalledTimes(1);
    expect(navigation.options?.shouldBlockFn()).toBe(false);
});

it("reports an unrendered version validation error", async () => {
    state.editable = true;
    const { ApiClientError } = await import("@/lib/api");
    state.update.mockRejectedValueOnce(new ApiClientError(422, "Invalid", { details: [{ path: ["version"], message: "Versi tidak valid" }] }));
    const store = createStore();
    render(<Provider store={store}><QueryClientProvider client={new QueryClient()}><UnitConversionSheet open id={1} onOpenChange={vi.fn()} /></QueryClientProvider></Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => expect(store.get(errorAtom).message).toBe("Versi tidak valid"));
});
