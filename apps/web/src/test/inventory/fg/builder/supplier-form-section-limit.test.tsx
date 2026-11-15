/** @vitest-environment jsdom */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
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
  useReadableSupplierOptions: () => ({ suppliers: [], isLoading: false, isError: false }),
}));

const rows = (count: number) => Array.from({ length: count }, (_, index) => ({
  supplier_slug: `supplier-${index}`, unit_price: 1, currency: "IDR" as const, is_preferred: index === 0,
}));

function setup(rowCount: number) {
  const store = createStore();
  store.set(currentUserAtom, { id: "staff", email: "staff@example.test", status: "ACTIVE", role: "staff", is_system: false, permissions: ["supplier:read", "supplier:create"], profile: { first_name: "Staff", last_name: null, photo: null } });
  function Wrapper() {
    const form = useForm<FGBuilderFormValues>({ defaultValues: { fg: { sku: "FG_X", name: "X", size: 100, unit: "PCS" }, has_recipe: true, recipe: { items: [{ mode: "NEW", rm: { sku: "RM_X", name: "RM X", unit: "PCS", suppliers: rows(rowCount) }, quantity: 1, use_size_calc: false }] } } });
    return <FormProvider {...form}><SupplierFormSection name="recipe.items.0.rm.suppliers" label="Suppliers" /></FormProvider>;
  }
  render(<Provider store={store}><Wrapper /></Provider>);
}
const existingButton = () => screen.getByRole("button", { name: "Supplier tersedia" }) as HTMLButtonElement;
const inlineButton = () => screen.getByRole("button", { name: "Supplier baru" }) as HTMLButtonElement;

beforeEach(() => vi.clearAllMocks());

// rm-supplier-limit README BR6, AC8: the two add-row buttons stop at 5 rows.
describe("builder supplier section row limit (BR6)", () => {
  test("both add-row buttons are enabled below 5 rows, and the limit text shows", () => {
    setup(4);

    expect(screen.getByText("Maksimal 5 supplier per bahan baku.")).toBeTruthy();
    expect(existingButton().disabled).toBe(false);
    expect(inlineButton().disabled).toBe(false);
  });

  test("AC8: the fifth row disables both add-row buttons", async () => {
    setup(4);

    fireEvent.click(inlineButton());

    await waitFor(() => expect(inlineButton().disabled).toBe(true));
    expect(existingButton().disabled).toBe(true);
  });

  test("a removed row enables both add-row buttons again", async () => {
    setup(5);
    expect(existingButton().disabled).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: "Hapus supplier 1" }));

    await waitFor(() => expect(existingButton().disabled).toBe(false));
    expect(inlineButton().disabled).toBe(false);
  });
});
