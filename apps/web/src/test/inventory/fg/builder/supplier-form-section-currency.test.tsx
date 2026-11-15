/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { Provider, createStore } from "jotai";
import { useForm, FormProvider } from "react-hook-form";
import { currentUserAtom } from "@/features/auth/auth.store";
import { SupplierFormSection } from "@/features/inventory/fg/builder/components/supplier-form-section";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";

global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};
window.HTMLElement.prototype.scrollIntoView = vi.fn();

vi.mock("@/features/suppliers/use.supplier-options", () => ({
  useReadableSupplierOptions: () => ({
    suppliers: [
      { slug: "pt-aroma", name: "PT Aroma", currency: "USD", country: "Indonesia" },
      { slug: "cv-wangi", name: "CV Wangi", currency: "IDR", country: "Indonesia" },
    ],
    isLoading: false,
    isError: false,
  }),
}));

let latestForm: ReturnType<typeof useForm<FGBuilderFormValues>> | null = null;

function setup(perms: string[]) {
  const store = createStore();
  store.set(currentUserAtom, { id: "staff", email: "staff@example.test", status: "ACTIVE", role: "staff", is_system: false, permissions: perms, profile: { first_name: "Staff", last_name: null, photo: null } });
  function Wrapper() {
    const form = useForm<FGBuilderFormValues>({ defaultValues: { fg: { sku: "FG_X", name: "X", size: 100, unit: "PCS" }, has_recipe: true, recipe: { items: [{ mode: "NEW", rm: { sku: "RM_X", name: "RM X", unit: "PCS", suppliers: [] }, quantity: 1, use_size_calc: false }] } } });
    latestForm = form;
    return <FormProvider {...form}><SupplierFormSection name="recipe.items.0.rm.suppliers" label="Suppliers" /></FormProvider>;
  }
  render(<Provider store={store}><Wrapper /></Provider>);
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => { latestForm = null; });

describe("builder supplier row currency (BR11)", () => {
  test("picking an existing supplier sets the row currency to the supplier default, and the user can change it", async () => {
    setup(["supplier:read"]);
    fireEvent.click(screen.getByRole("button", { name: "Supplier tersedia" }));
    expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.currency")).toBeUndefined();

    fireEvent.click(screen.getByLabelText(/SUPPLIER TERSEDIA/));
    fireEvent.click(await screen.findByText("PT Aroma (Indonesia)"));
    await waitFor(() => expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.currency")).toBe("USD"));
    expect(screen.getByLabelText(/MATA UANG HARGA/).textContent).toContain("USD");

    fireEvent.click(screen.getByLabelText(/MATA UANG HARGA/));
    fireEvent.click(await screen.findByText("IDR"));
    await waitFor(() => expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.currency")).toBe("IDR"));
    expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.supplier_slug")).toBe("pt-aroma");
  });

  test("picking the same existing supplier again keeps the row currency (F1)", async () => {
    setup(["supplier:read"]);
    fireEvent.click(screen.getByRole("button", { name: "Supplier tersedia" }));
    fireEvent.click(screen.getByLabelText(/SUPPLIER TERSEDIA/));
    fireEvent.click(await screen.findByText("PT Aroma (Indonesia)"));
    await waitFor(() => expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.currency")).toBe("USD"));

    fireEvent.click(screen.getByLabelText(/MATA UANG HARGA/));
    fireEvent.click(await screen.findByText("IDR"));
    await waitFor(() => expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.currency")).toBe("IDR"));

    fireEvent.click(screen.getByLabelText(/SUPPLIER TERSEDIA/));
    const options = await screen.findAllByText("PT Aroma (Indonesia)");
    fireEvent.click(options[options.length - 1]!);
    await waitFor(() => expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.supplier_slug")).toBe("pt-aroma"));
    expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.currency")).toBe("IDR");
  });

  test("a new inline supplier row starts in IDR and follows the currency of the new supplier", async () => {
    setup(["supplier:create"]);
    fireEvent.click(screen.getByRole("button", { name: "Supplier baru" }));
    expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.currency")).toBe("IDR");
    expect(screen.getByLabelText(/MATA UANG HARGA/).textContent).toContain("IDR");

    fireEvent.click(screen.getByLabelText("MATA UANG"));
    fireEvent.click(await screen.findByText("EUR"));
    await waitFor(() => expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.currency")).toBe("EUR"));
    expect(latestForm?.getValues("recipe.items.0.rm.suppliers.0.supplier.currency")).toBe("EUR");
  });
});
