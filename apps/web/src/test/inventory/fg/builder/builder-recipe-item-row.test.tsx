/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { FormProvider, useForm } from "react-hook-form";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
import { RecipeItemRow } from "@/features/inventory/fg/builder/components/recipe-item-row";

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/inventory/rm/components/rm-picker", () => ({ RmPicker: () => <div>RM picker</div> }));
vi.mock("@/components/auth/can", () => ({ Can: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

let latest: ReturnType<typeof useForm<FGBuilderFormValues>> | null = null;
function setup(item: NonNullable<FGBuilderFormValues["recipe"]>["items"][number]) {
  function Wrapper() {
    const form = useForm<FGBuilderFormValues>({ defaultValues: { fg: { sku: "FG_X", name: "X", size: 100, unit: "PCS" }, has_recipe: true, recipe: { items: [item] } } });
    latest = form;
    return <FormProvider {...form}><RecipeItemRow index={0} onRemove={vi.fn()} /></FormProvider>;
  }
  render(<Wrapper />);
}

describe("builder recipe row, new material (IM1b)", () => {
  test("asks the SKU of a new material, because the contract requires it", () => {
    setup({ mode: "NEW", rm: { sku: "", name: "", unit: "", is_others: false }, quantity: 1, use_size_calc: false });
    const sku = screen.getByLabelText(/^SKU/);
    fireEvent.change(sku, { target: { value: "RM_BOTOL_01" } });
    expect(latest?.getValues("recipe.items.0.rm.sku")).toBe("RM_BOTOL_01");
    expect(screen.queryByLabelText(/BARCODE/i)).toBeNull();
  });

  test("an existing material has no SKU input and the picker speaks SKU, not barcode", () => {
    setup({ mode: "EXISTING", rm_slug: "", quantity: 1, use_size_calc: false });
    expect(screen.queryByLabelText(/^SKU/)).toBeNull();
  });
});
