/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { FormProvider, useForm } from "react-hook-form";
import type { ReactNode } from "react";
import type { FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
import { fgBuilderResolver } from "@/features/inventory/fg/builder/builder.utils";
import { StepRecipe } from "@/features/inventory/fg/builder/components/step-recipe";
import { StepReview } from "@/features/inventory/fg/builder/components/step-review";

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/inventory/rm/components/rm-picker", () => ({ RmPicker: () => <div>RM picker</div> }));
vi.mock("@/features/inventory/fg/components/form/forecast-group-fields", () => ({ ForecastGroupSummary: () => null }));

const fg = { sku: "FG_REVIEW", name: "Produk Review", size: 100, unit: "LITER" };
function setup(values: FGBuilderFormValues, children: ReactNode) {
  function Wrapper() {
    const form = useForm<FGBuilderFormValues>({ resolver: fgBuilderResolver, defaultValues: values });
    return <FormProvider {...form}>{children}<button type="button" onClick={() => void form.trigger(["recipe.items"])}>Validasi resep</button></FormProvider>;
  }
  render(<Wrapper />);
}

describe("builder recipe validation and review", () => {
  test.each([
    { items: [{ mode: "EXISTING" as const, rm_slug: "bottle", quantity: 1 }, { mode: "EXISTING" as const, rm_slug: "bottle", quantity: 2 }], message: "Bahan baku dipakai lebih dari sekali" },
    { items: [{ mode: "NEW" as const, rm: { sku: "RM_A", name: "Bottle", unit: "PCS" }, quantity: 1 }, { mode: "NEW" as const, rm: { sku: "RM_B", name: "bottle", unit: "PCS" }, quantity: 2 }], message: "Nama bahan baku baru dipakai lebih dari sekali" },
    { items: [], message: "Resep minimal punya 1 bahan baku" },
  ])("shows recipe array validation: $message", async ({ items, message }) => {
    setup({ fg, has_recipe: true, recipe: { items } }, <StepRecipe />);
    fireEvent.click(screen.getByRole("button", { name: "Validasi resep" }));
    expect((await screen.findByRole("alert")).textContent).toBe(message);
  });

  test("the recipe step offers no RM pasangan block (IM19)", () => {
    setup({ fg, has_recipe: true, recipe: { items: [] } }, <StepRecipe />);
    expect(screen.queryByText("RM Pasangan")).toBeNull();
    expect(screen.queryByLabelText("Kuantitas Pasangan")).toBeNull();
    expect(screen.getByText("Bahan Baku Lainnya")).toBeTruthy();
  });

  test("review shows the SKU and lists the recipe materials with their quantities and no RM pasangan", () => {
    setup({ fg, has_recipe: true, recipe: { items: [
      { mode: "EXISTING", rm_slug: "alcohol", quantity: 3 },
      { mode: "NEW", rm: { sku: "RM_BTL", name: "Bottle", unit: "PCS" }, quantity: 4 },
    ] } }, <StepReview />);
    expect(screen.getByText("SKU:")).toBeTruthy();
    expect(screen.queryByText("Kode:")).toBeNull();
    expect(screen.getByText("FG_REVIEW")).toBeTruthy();
    expect(screen.getByRole("cell", { name: "alcohol" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "3 -" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Bottle BARU" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "4 PCS" })).toBeTruthy();
    expect(screen.queryByText(/RM Pasangan/)).toBeNull();
  });

  test("plain product review has no empty recipe table", () => {
    setup({ fg, has_recipe: false, recipe: null }, <StepReview />);
    expect(screen.queryByRole("table")).toBeNull();
  });
});
