// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FgBuilderFormValues } from "@/features/item/fg/builder/builder.schema";
import type { FgBuilderRecipeLineValues, FgBuilderRecipeValues } from "@/features/item/fg/builder/builder-recipe";
import { FgBuilderStepReview, type FgBuilderRecipeReview } from "@/features/item/fg/builder/components/fg-builder-step-review";

vi.mock("@/features/item/components/item-unit-conversion-field", () => ({ ItemUnitConversionSummary: () => null }));
vi.mock("@/features/item/use-item-supplier-options", () => ({ useItemSupplierOptions: () => [] }));

// FT08: a line of the Tinjau list has a stable key from its data. A form row takes its useFieldArray field id,
// a stored line takes its line id. The list holds two lines of one component, so no key can come from the component.

const ALK = "00000000-0000-4000-8000-000000000004";
const LABELS: FgBuilderRecipeReview["labelById"] = {
  [ALK]: { sku: "FO-ALK", name: "ALKOHOL", type: "RM", unit: "ML", unitOptions: [], valid: true, invalidReason: null },
};

const HIGH: FgBuilderRecipeLineValues = { component_item_id: ALK, quantity: "10,85", unit_id: null, use_size_calc: false };
const LOW: FgBuilderRecipeLineValues = { component_item_id: ALK, quantity: "0,7", unit_id: null, use_size_calc: true };

const valuesOf = (items: FgBuilderRecipeValues["items"]): FgBuilderFormValues => ({
  sku: "GOR-30", name: "Gor", category: "Parfum", unit: "PCS", is_others: false, status: "ACTIVE", description: "",
  plan_purchase: false, suppliers: [], recipe: { description: "", items },
} as unknown as FgBuilderFormValues);

const reviewOf = (extra: Partial<FgBuilderRecipeReview>): FgBuilderRecipeReview => ({
  labelById: LABELS, edit: false, sends: true, stored: null, keys: [], storedLineIds: [], ...extra,
});

const rowsOfRecipe = () => {
  const heading = screen.getByRole("heading", { name: "Resep" });
  return within(heading.closest("div.rounded-md") as HTMLElement).getAllByRole("listitem");
};

afterEach(() => {
  cleanup();
});

describe("FT08 Tinjau keys its recipe lines by data, not by position", () => {
  it("lists two form lines of one component and keeps the second row when the first line leaves", () => {
    const { rerender } = render(
      <FgBuilderStepReview values={valuesOf([HIGH, LOW])} recipe={reviewOf({ keys: ["field-a", "field-b"] })} supplierKeys={[]} onEdit={vi.fn()} />,
    );
    const rows = rowsOfRecipe();
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("10,85 ML");
    expect(rows[1]?.textContent).toContain("0,7 ML");

    rerender(<FgBuilderStepReview values={valuesOf([LOW])} recipe={reviewOf({ keys: ["field-b"] })} supplierKeys={[]} onEdit={vi.fn()} />);

    const after = rowsOfRecipe();
    expect(after).toHaveLength(1);
    expect(after[0]).toBe(rows[1]);
  });

  it("lists two stored lines of one component and keeps the second row when the first line leaves", () => {
    const stored = (items: FgBuilderRecipeValues["items"]) => reviewOf({ edit: true, sends: false, stored: { description: "", items } });
    const { rerender } = render(
      <FgBuilderStepReview
        values={valuesOf([])}
        recipe={{ ...stored([HIGH, LOW]), storedLineIds: [31, 32] }}
        supplierKeys={[]}
        onEdit={vi.fn()}
      />,
    );
    const rows = rowsOfRecipe();
    expect(rows).toHaveLength(2);
    expect(rows[0]?.textContent).toContain("10,85 ML");
    expect(rows[1]?.textContent).toContain("0,7 ML");

    rerender(
      <FgBuilderStepReview values={valuesOf([])} recipe={{ ...stored([LOW]), storedLineIds: [32] }} supplierKeys={[]} onEdit={vi.fn()} />,
    );

    const after = rowsOfRecipe();
    expect(after).toHaveLength(1);
    expect(after[0]).toBe(rows[1]);
  });
});
