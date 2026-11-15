/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, test, expect, vi, beforeEach } from "vitest";
import { Provider, createStore } from "jotai";
import { useForm, FormProvider } from "react-hook-form";
import type { ReactNode } from "react";
import { currentUserAtom } from "@/features/auth/auth.store";
import { SupplierFormSection } from "@/features/inventory/fg/builder/components/supplier-form-section";
import { StepProduct } from "@/features/inventory/fg/builder/components/step-product";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
import { useReadableSupplierOptions } from "@/features/suppliers/use.supplier-options";

vi.mock("@/features/suppliers/use.supplier-options", () => ({ useReadableSupplierOptions: vi.fn(() => ({ suppliers: [], isLoading: false, isError: false })) }));
vi.mock("@/features/master/size/use.size-picker", () => ({ useSizeSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/master/fg-category/use.fg-category-picker", () => ({ useFGCategorySelector: () => ({ options: [] }) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.HTMLElement.prototype.scrollIntoView = vi.fn();

beforeEach(() => vi.clearAllMocks());
function setup(perms: string[], children: ReactNode, defaults?: Partial<FGBuilderFormValues>) {
  const store = createStore();
  store.set(currentUserAtom, { id: "staff", email: "staff@example.test", status: "ACTIVE", role: "staff", is_system: false, permissions: perms, profile: { first_name: "Staff", last_name: null, photo: null } });
  function Wrapper() {
    const form = useForm<FGBuilderFormValues>({ defaultValues: { fg: { sku: "FG_X", name: "X", size: 100, unit: "PCS" }, has_recipe: true, recipe: { items: [{ mode: "NEW", rm: { sku: "RM_X", name: "RM X", unit: "PCS", suppliers: [] }, quantity: 1, use_size_calc: false }] }, ...defaults } });
    return <FormProvider {...form}>{children}</FormProvider>;
  }
  render(<Provider store={store}><Wrapper /></Provider>);
}

describe("builder permissions and suppliers", () => {
  test("FG writer cannot enable recipe without the recipe permission", () => {
    setup(["inventory:fg:write"], <StepProduct />);
    expect(screen.queryByLabelText("Punya resep")).toBeNull();
    expect(screen.queryByLabelText("Buat RM pasangan")).toBeNull();
  });
  test("recipe write shows the recipe switch and never a pairing option (IM19)", () => {
    setup(["inventory:fg:write", "forecast:recipe:write", "inventory:rm:write"], <StepProduct />);
    expect(screen.getByLabelText("Punya resep")).toBeTruthy();
    expect(screen.queryByLabelText("Buat RM pasangan")).toBeNull();
    expect(screen.queryByText("RM Pasangan")).toBeNull();
    expect(screen.queryByText("Rekomendasi RM")).toBeNull();
  });
  test("the product step labels the identity field SKU and the statuses Aktif, New Launching, Discontinue", () => {
    setup(["inventory:fg:write"], <StepProduct />);
    expect(screen.getByLabelText(/^SKU/)).toBeTruthy();
    expect(screen.queryByLabelText(/KODE PRODUK/)).toBeNull();
    fireEvent.click(screen.getByLabelText("STATUS"));
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["Aktif", "New Launching", "Discontinue"]);
  });
  test("without supplier read, mounting an empty supplier section makes no query", () => {
    setup(["inventory:fg:write"], <SupplierFormSection name="recipe.items.0.rm.suppliers" label="Suppliers" />);
    expect(useReadableSupplierOptions).not.toHaveBeenCalled();
  });
  test("read-only supplier users can select existing suppliers but cannot create inline", () => {
    setup(["supplier:read"], <SupplierFormSection name="recipe.items.0.rm.suppliers" label="Suppliers" />);
    expect(screen.queryByRole("button", { name: "Supplier baru" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Supplier tersedia" }));
    expect(useReadableSupplierOptions).toHaveBeenCalled();
    expect(screen.queryByLabelText(/NAMA SUPPLIER BARU/)).toBeNull();
  });
  test("supplier creators can create inline without issuing a supplier read query", () => {
    setup(["supplier:create"], <SupplierFormSection name="recipe.items.0.rm.suppliers" label="Suppliers" />);
    fireEvent.click(screen.getByRole("button", { name: "Supplier baru" }));
    expect(screen.getByLabelText(/NAMA SUPPLIER BARU/)).toBeTruthy();
    expect(useReadableSupplierOptions).not.toHaveBeenCalled();
  });
  test("preferred supplier is selected exclusively using radios", async () => {
    setup(["supplier:create"], <SupplierFormSection name="recipe.items.0.rm.suppliers" label="Suppliers" />);
    fireEvent.click(screen.getByRole("button", { name: "Supplier baru" }));
    fireEvent.click(screen.getByRole("button", { name: "Supplier baru" }));
    const radios = screen.getAllByRole<HTMLInputElement>("radio");
    fireEvent.click(radios[1]);
    await waitFor(() => expect(radios[1].checked).toBe(true));
    expect(radios[0].checked).toBe(false);
  });
});
