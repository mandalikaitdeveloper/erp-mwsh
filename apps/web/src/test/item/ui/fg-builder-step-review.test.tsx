// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FgBuilderFormValues } from "@/features/item/fg/builder/builder.schema";
import { FgBuilderStepReview } from "@/features/item/fg/builder/components/fg-builder-step-review";
import type { ItemSupplierFormRow } from "@/features/item/item-supplier-form";
import { formatUnitPrice } from "@/lib/utils";

const conversionSpy = vi.hoisted(() => vi.fn());
vi.mock("@/features/item/components/item-unit-conversion-field", () => ({
  ItemUnitConversionSummary: ({ id }: { id: number | null }) => { conversionSpy(id); return null; },
}));
vi.mock("@/features/item/use-item-supplier-options", () => ({
  useItemSupplierOptions: () => [],
}));

// Two inline suppliers with the same name, as a form can hold them before validation (R2-1).
const INLINE_ROW: ItemSupplierFormRow = {
  supplier_slug: undefined,
  new_supplier: { name: "CV Baru", country: "Indonesia", source: "LOCAL", currency: "IDR" },
  currency: "IDR",
  unit_price: "1000",
  min_buy: "",
  lead_time: "",
  is_preferred: false,
};

function reviewValues(rows: ItemSupplierFormRow[]): FgBuilderFormValues {
  return {
    sku: "GOR-30",
    name: "Gor",
    category: "Parfum",
    unit: "PCS",
    size: undefined,
    gender: undefined,
    is_others: false,
    status: "ACTIVE",
    description: "",
    plan_purchase: true,
    suppliers: rows,
  } as unknown as FgBuilderFormValues;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("BR8 Tinjau lists one label and value per row (DS-O01)", () => {
  it("lists the review rows in one column", () => {
    const { container } = render(
      <FgBuilderStepReview values={reviewValues([])} supplierKeys={[]} onEdit={vi.fn()} />,
    );

    const list = container.querySelector("dl");
    expect(list).not.toBeNull();
    expect(list?.className).toMatch(/\bgrid-cols-1\b/);
    expect(list?.className).not.toMatch(/grid-cols-2/);
    // Every pair holds one label and one value (BR8).
    const pairs = Array.from(list?.querySelectorAll("div") ?? []);
    expect(pairs.length).toBeGreaterThan(0);
    for (const pair of pairs) {
      expect(pair.querySelectorAll("dt")).toHaveLength(1);
      expect(pair.querySelectorAll("dd")).toHaveLength(1);
    }
  });
});

describe("Tinjau supplier rows (R2-1)", () => {
  it("renders two inline rows with the same name in order, without a duplicate-key warning", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const second: ItemSupplierFormRow = { ...INLINE_ROW, unit_price: "2000", is_preferred: true };

    render(
      <FgBuilderStepReview
        values={reviewValues([INLINE_ROW, second])}
        supplierKeys={["field-a", "field-b"]}
        onEdit={vi.fn()}
      />,
    );

    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain(formatUnitPrice(1000, "IDR"));
    expect(items[1].textContent).toContain("Utama");
    expect(items[1].textContent).toContain(formatUnitPrice(2000, "IDR"));
    const duplicateKey = consoleError.mock.calls.some((call) => String(call[0]).includes("same key"));
    expect(duplicateKey).toBe(false);
  });
});


it("passes the selected conversion ID to Tinjau", () => {
  render(<FgBuilderStepReview values={{ ...reviewValues([]), unit_conversion_id: 8 }} supplierKeys={[]} onEdit={vi.fn()} />);
  expect(conversionSpy).toHaveBeenLastCalledWith(8);
});
