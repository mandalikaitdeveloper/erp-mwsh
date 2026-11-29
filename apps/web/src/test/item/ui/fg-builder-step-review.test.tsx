// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FgBuilderFormValues } from "@/features/item/fg/builder/builder.schema";
import { FgBuilderStepReview } from "@/features/item/fg/builder/components/fg-builder-step-review";
import type { ItemSupplierFormRow } from "@/features/item/item-supplier-form";
import { formatUnitPrice } from "@/lib/utils";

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
