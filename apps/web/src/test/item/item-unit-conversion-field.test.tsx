/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FormProvider, useForm } from "react-hook-form";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { ItemUnitConversionField } from "@/features/item/components/item-unit-conversion-field";
const state = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn() }));
vi.mock("@/features/item/item-unit-conversion.service", () => ({ list: state.list, detail: state.detail }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ data: { items: [{ id: 1, name: "KG" }, { id: 2, name: "PCS" }] }, isLoading: false }) }));
Element.prototype.scrollIntoView = vi.fn();
function Example() {
  const form = useForm({ defaultValues: { unit: "KG", unit_conversion_id: 3 as number | null } });
  return <FormProvider {...form}><ItemUnitConversionField /><button type="button" onClick={() => form.setValue("unit", "PCS")}>Ganti satuan</button><output>{String(form.watch("unit_conversion_id"))}</output></FormProvider>;
}
it("filters by base, shows exact values, and clears a conversion when the unit changes", async () => {
  state.list.mockResolvedValue({ items: [{ id: 3, name: "Absorb" }], total: 1 });
  state.detail.mockResolvedValue({ id: 3, name: "Absorb", base_unit: { id: 1, name: "KG" }, units: [{ unit: { id: 4, name: "PCS KTP" }, value_in_base: "0.001437" }] });
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example /></QueryClientProvider>);
  expect(await screen.findByText("1 PCS KTP = 0,001437 KG")).toBeTruthy();
  expect(state.list).toHaveBeenCalledWith(expect.objectContaining({ base_unit_id: 1 }));
  fireEvent.click(screen.getByText("Ganti satuan"));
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
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Konversi" }), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: "Konversi PCS" }));
  fireEvent.click(screen.getByRole("button", { name: "Simpan" }));
  await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({ unit: "PCS", unit_conversion_id: 5 })));
});
