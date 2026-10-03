/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";
import { FormProvider, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { ReactNode } from "react";
import { FGBuilderFormSchema, type FGBuilderFormValues } from "@/features/inventory/fg/builder/builder.schema";
import { StepRecipe } from "@/features/inventory/fg/builder/components/step-recipe";
import { StepReview } from "@/features/inventory/fg/builder/components/step-review";

vi.mock("@/features/auth/use.permissions", () => ({ usePermissions: () => ({ has: () => true, hasAny: () => true, hasAll: () => true }) }));
vi.mock("@/features/master/unit/use.unit-picker", () => ({ useUnitSelector: () => ({ options: [] }) }));
vi.mock("@/features/inventory/rm/components/rm-picker", () => ({ RmPicker: () => <div>RM picker</div> }));
vi.mock("@/features/inventory/fg/components/form/forecast-group-fields", () => ({ ForecastGroupSummary: () => null }));

const fg = { code: "FG_REVIEW", name: "Produk Review", size: 100, unit: "LITER" };
function setup(values: FGBuilderFormValues, children: ReactNode) {
  function Wrapper() {
    const form = useForm<FGBuilderFormValues>({ resolver: zodResolver(FGBuilderFormSchema), defaultValues: values });
    return <FormProvider {...form}>{children}<button type="button" onClick={() => void form.trigger(["recipe.items", "paired_rm_quantity"])}>Validasi resep</button></FormProvider>;
  }
  render(<Wrapper />);
}

describe("builder recipe validation and review", () => {
  test.each([
    { items: [{ mode: "EXISTING" as const, rm_slug: "bottle", quantity: 1 }, { mode: "EXISTING" as const, rm_slug: "bottle", quantity: 2 }], message: "Bahan baku dipakai lebih dari sekali" },
    { items: [{ mode: "NEW" as const, rm: { name: "Bottle", unit: "PCS" }, quantity: 1 }, { mode: "NEW" as const, rm: { name: "bottle", unit: "PCS" }, quantity: 2 }], message: "Nama bahan baku baru dipakai lebih dari sekali" },
    { items: [], message: "Resep minimal punya 1 bahan baku" },
  ])("shows recipe array validation: $message", async ({ items, message }) => {
    setup({ fg, has_recipe: true, create_paired_rm: false, recipe: { items } }, <StepRecipe />);
    fireEvent.click(screen.getByRole("button", { name: "Validasi resep" }));
    expect((await screen.findByRole("alert")).textContent).toBe(message);
  });

  test("pairing-only review includes additional materials and quantities with the paired unit", () => {
    setup({ fg, has_recipe: false, create_paired_rm: true, paired_rm_quantity: 2, recipe: { items: [
      { mode: "EXISTING", rm_slug: "alcohol", quantity: 3 },
      { mode: "NEW", rm: { name: "Bottle", unit: "PCS" }, quantity: 4 },
    ] } }, <StepReview />);
    expect(screen.getByRole("cell", { name: "alcohol" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "3 -" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Bottle BARU" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "4 PCS" })).toBeTruthy();
    expect(screen.getByText("RM Pasangan: Produk Review (2 LITER)")).toBeTruthy();
  });

  test("plain product review has no empty recipe table", () => {
    setup({ fg, has_recipe: false, create_paired_rm: false, recipe: null }, <StepReview />);
    expect(screen.queryByRole("table")).toBeNull();
  });
});
