/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { ItemUnitConversionField, ItemUnitField } from "@/features/item/components/item-unit-conversion-field";
const state = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/item/item-unit-conversion.service", () => ({ list: state.list, detail: state.detail }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ data: { items: [{ id: 1, name: "KG" }, { id: 2, name: "PCS" }] }, isLoading: false }) }));
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = () => false;
Element.prototype.releasePointerCapture = () => undefined;
vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
function Example() {
  const form = useForm({ defaultValues: { unit: "KG", unit_conversion_id: 3 as number | null } });
  return <FormProvider {...form}><ItemUnitField name="unit" label="Satuan" options={[{ value: "KG", label: "KG" }, { value: "PCS", label: "PCS" }]} /><ItemUnitConversionField /><button type="button" onClick={() => form.reset({ unit: "PCS", unit_conversion_id: 3 })}>Muat ulang</button><output>{String(form.watch("unit_conversion_id"))}</output></FormProvider>;
}
it("filters by base, shows exact values, and clears a conversion when the unit changes", async () => {
  state.list.mockResolvedValue({ items: [{ id: 3, name: "Absorb" }], total: 1 });
  state.detail.mockResolvedValue({ id: 3, name: "Absorb", base_unit: { id: 1, name: "KG" }, units: [{ unit: { id: 4, name: "PCS KTP" }, value_in_base: "0.001437" }] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example /></QueryClientProvider>);
  expect(await screen.findByText("1 PCS KTP = 0,001437 KG")).toBeTruthy();
  expect(state.list).toHaveBeenCalledWith(expect.objectContaining({ base_unit_id: 1 }));
  fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
  fireEvent.click(await screen.findByRole("option", { name: "PCS" }));
  await waitFor(() => expect(screen.getByText("null")).toBeTruthy());
});

function EmptyExample() {
  const form = useForm({ defaultValues: { unit: "KG", unit_conversion_id: null as number | null } });
  return <FormProvider {...form}><ItemUnitConversionField /></FormProvider>;
}
it("shows Tanpa konversi and the empty lookup hint", async () => {
  state.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 100 });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><EmptyExample /></QueryClientProvider>);
  expect(screen.getByText("Tanpa konversi")).toBeTruthy();
  expect(await screen.findByText("Belum ada konversi dengan satuan dasar KG")).toBeTruthy();
});

it("shows the saved conversion name when its list page is not loaded", async () => {
  state.list.mockResolvedValue({ items: [], total: 150, page: 1, take: 100 });
  state.detail.mockResolvedValue({ id: 3, name: "Absorb", base_unit: { id: 1, name: "KG" }, units: [] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example /></QueryClientProvider>);
  await waitFor(() => expect(screen.getByRole("combobox", { name: "Konversi" }).textContent).toContain("Absorb"));
});

it("sends the selected conversion in an FG builder request", async () => {
  const { toFgBuilderRequest } = await import("@/features/item/fg/builder/builder.utils");
  const submit = vi.fn();
  state.list.mockResolvedValue({ items: [{ id: 5, name: "Konversi PCS" }], total: 1, page: 1, take: 100 });
  state.detail.mockResolvedValue({ id: 5, name: "Konversi PCS", base_unit: { id: 2, name: "PCS" }, units: [] });
  function FgExample() {
    const form = useForm({ defaultValues: { sku: "FG", name: "Produk", category: "Umum", unit: "PCS", size: "30", gender: "WOMEN" as const, unit_conversion_id: null as number | null } });
    return <FormProvider {...form}><form onSubmit={form.handleSubmit((values) => submit(toFgBuilderRequest(values, true)))}><ItemUnitConversionField /><button type="submit">Simpan</button></form></FormProvider>;
  }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><FgExample /></QueryClientProvider>);
  await waitFor(() => expect(state.list).toHaveBeenCalledWith(expect.objectContaining({ base_unit_id: 2 })));
  fireEvent.click(screen.getByRole("combobox", { name: "Konversi" }));
  fireEvent.click(await screen.findByRole("option", { name: "Konversi PCS" }));
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ unit: "PCS", unit_conversion_id: 5 })));
});

it("keeps a conversion when reset changes its unit and id together", async () => {
  state.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 100 });
  state.detail.mockResolvedValue({ id: 3, name: "Absorb", base_unit: { id: 2, name: "PCS" }, units: [] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: "Muat ulang" }));
  await waitFor(() => expect(screen.getByText("3")).toBeTruthy());
});

it("loads page 2 when Muat lagi is pressed", async () => {
  state.list.mockImplementation(async ({ page }: { page: number }) => ({ items: [{ id: page, name: `Konversi ${page}` }], total: 101, page, take: 100 }));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><EmptyExample /></QueryClientProvider>);
  fireEvent.click(await screen.findByRole("button", { name: "Muat lagi" }));
  await waitFor(() => expect(state.list).toHaveBeenCalledWith(expect.objectContaining({ base_unit_id: 1, page: 2, take: 100 })));
});

it("shows the list and detail loading errors", async () => {
  state.list.mockRejectedValue(new Error("list failed"));
  state.detail.mockRejectedValue(new Error("detail failed"));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example /></QueryClientProvider>);
  await waitFor(() => expect(screen.getAllByText("Konversi tidak dapat dimuat.")).toHaveLength(2));
});

it("keeps the conversion when the chosen unit matches its base", async () => {
  state.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 100 });
  state.detail.mockResolvedValue({ id: 3, name: "Absorb", base_unit: { id: 1, name: "KG" }, units: [] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example /></QueryClientProvider>);
  await screen.findAllByText("Absorb");
  fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
  fireEvent.click(await screen.findByRole("option", { name: "KG" }));
  expect(screen.getByText("3")).toBeTruthy();
});

it("maps the Tanpa konversi option to null", async () => {
  state.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 100 });
  state.detail.mockResolvedValue({ id: 3, name: "Absorb", base_unit: { id: 1, name: "KG" }, units: [] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example /></QueryClientProvider>);
  await screen.findAllByText("Absorb");
  fireEvent.click(screen.getByRole("combobox", { name: "Konversi" }));
  fireEvent.click(await screen.findByRole("option", { name: "Tanpa konversi" }));
  expect(screen.getByText("null")).toBeTruthy();
});

it("clears the conversion when its base is unknown", async () => {
  state.list.mockResolvedValue({ items: [], total: 0, page: 1, take: 100 });
  state.detail.mockImplementation(() => new Promise(() => {}));
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("combobox", { name: "Satuan" }));
  fireEvent.click(await screen.findByRole("option", { name: "PCS" }));
  expect(screen.getByText("null")).toBeTruthy();
});

it("clears a server field error and preserves number or null through resolver validation", async () => {
  const { zodResolver } = await import("@hookform/resolvers/zod");
  const { RmItemFormSchema } = await import("@/features/item/rm/rm-item-form.schema");
  const submit = vi.fn();
  state.list.mockResolvedValue({ items: [{ id: 5, name: "Konversi KG" }], total: 1, page: 1, take: 100 });
  state.detail.mockResolvedValue({ id: 5, name: "Konversi KG", base_unit: { id: 1, name: "KG" }, units: [] });
  function ResolverExample() {
    const form = useForm({ resolver: zodResolver(RmItemFormSchema), defaultValues: { sku: "A10", name: "Item", category: "Umum", unit: " kg ", status: "ACTIVE" as const, description: "", min_stock: "", is_others: false, suppliers: [], unit_conversion_id: 5 as number | null } });
    return <FormProvider {...form}><form onSubmit={form.handleSubmit((values) => { submit(values); form.setError("unit_conversion_id", { type: "server", message: "Konversi ditolak" }); })}><ItemUnitConversionField /><button type="submit">Simpan</button><output>{JSON.stringify(form.watch("unit_conversion_id"))}</output></form></FormProvider>;
  }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ResolverExample /></QueryClientProvider>);
  await waitFor(() => expect(state.list).toHaveBeenCalledWith(expect.objectContaining({ base_unit_id: 1 })));
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  expect(await screen.findByText("Konversi ditolak")).toBeTruthy();
  const invalid = screen.getByRole("combobox", { name: "Konversi" });
  expect(invalid.getAttribute("aria-invalid")).toBe("true");
  expect(invalid.parentElement?.className).toContain("border-destructive");
  fireEvent.click(screen.getByRole("combobox", { name: "Konversi" }));
  fireEvent.click(await screen.findByRole("option", { name: "Tanpa konversi" }));
  await waitFor(() => expect(screen.queryByText("Konversi ditolak")).toBeNull());
  expect(screen.getByText("null")).toBeTruthy();
  fireEvent.click(screen.getByRole("combobox", { name: "Konversi" }));
  fireEvent.click(await screen.findByRole("option", { name: "Konversi KG" }));
  expect(screen.getByText("5")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await waitFor(() => expect(submit).toHaveBeenLastCalledWith(expect.objectContaining({ unit_conversion_id: 5 })));
});

it("accepts an undefined unit before form defaults load", () => {
  function PendingExample() {
    const form = useForm<{ unit?: string; unit_conversion_id: number | null }>({ defaultValues: { unit_conversion_id: null } });
    return <FormProvider {...form}><ItemUnitConversionField /></FormProvider>;
  }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><PendingExample /></QueryClientProvider>);
  expect(screen.getByText("Tanpa konversi")).toBeTruthy();
});
