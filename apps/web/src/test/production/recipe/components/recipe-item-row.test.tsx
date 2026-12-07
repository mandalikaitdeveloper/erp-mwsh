/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ResponseProductionRecipeListItemDTO } from "@erp/shared/production/recipe/recipe.schema";
import { RecipeItemRow } from "@/features/production/recipe/components/recipe-item-row";

// Only the link of a component name is needed from the router.
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, params, children }: { to: string; params?: Record<string, string>; children: ReactNode }) => (
    <a href={Object.entries(params ?? {}).reduce((href, [key, value]) => href.replace(`$${key}`, value), to)}>{children}</a>
  ),
}));

const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const NOT_AVAILABLE = { available: false, value: null } as const;
const CALCULATION = {
  period: { start_month: 11, start_year: 2026, horizon: 4 },
  eligible: true,
  history: [7, 8, 9, 10].map((month) => ({ month, year: 2026, amount: { available: true as const, value: 0 } })),
  forecast: NOT_AVAILABLE,
  safety_stock: NOT_AVAILABLE,
};

const LINE_FO = {
  id: 1,
  component_item_id: guid(4), component_sku: "FO-AAA", component_name: "FRAGRANCE OIL AAA", component_unit: "ML",
  component_type: "RM" as const, quantity: 0.9, use_size_calc: true, valid: true, invalid_reason: null,
};
const LINE_BTL = {
  id: 2,
  component_item_id: guid(5), component_sku: "BTL-30", component_name: "BOTOL 30ML", component_unit: "PCS",
  component_type: "RM" as const, quantity: 1, use_size_calc: false, valid: true, invalid_reason: null,
};
// A line whose component moved to Trash after the save (BR11).
const LINE_TRASHED = {
  id: 3,
  component_item_id: guid(6), component_sku: "KEM-GIF", component_name: "KEMASAN GIFT", component_unit: "PCS",
  component_type: "RM" as const, quantity: 2, use_size_calc: false, valid: false, invalid_reason: "TRASHED" as const,
};

const GOR: ResponseProductionRecipeListItemDTO = {
  item_id: guid(1), sku: "GOR-30", name: "GORGEOUS TUBEROSE 30ML", unit: "PCS", status: "ACTIVE", description: "Parfum",
  line_count: 2, lines: [LINE_FO, LINE_BTL], updated_by: "Mikael", updated_at: new Date("2026-11-20T03:00:00.000Z"),
  version: 3, calculation: CALCULATION,
};

afterEach(() => {
  cleanup();
});

describe("AC20 BR14 the lines show in saved order and the count with its last update", () => {
  it("lists FO-AAA then BTL-30 and shows the line count", () => {
    render(<RecipeItemRow item={GOR} />);

    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    const text = lines.textContent ?? "";
    expect(text.indexOf("FO-AAA")).toBeLessThan(text.indexOf("BTL-30"));
    expect(screen.getByText("2 baris bahan")).toBeTruthy();
  });

  it("shows the description, or a dash when the description is empty", () => {
    const { unmount } = render(<RecipeItemRow item={GOR} />);
    expect(screen.getByText("Deskripsi: Parfum")).toBeTruthy();
    unmount();

    render(<RecipeItemRow item={{ ...GOR, description: null }} />);
    expect(screen.getByText("Deskripsi: —")).toBeTruthy();
  });
});

describe("AC10 BR7 a line shows the unit of its component", () => {
  it("shows ML for FO-AAA and PCS for BTL-30", () => {
    render(<RecipeItemRow item={GOR} />);

    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    expect(within(lines).getByText("ML")).toBeTruthy();
    expect(within(lines).getByText("PCS")).toBeTruthy();
  });
});

describe("BR11 BR14 the component name is a link only for a valid line", () => {
  it("links a valid component to its detail page", () => {
    render(<RecipeItemRow item={GOR} />);

    const link = screen.getByRole("link", { name: "FRAGRANCE OIL AAA" });
    expect(link.getAttribute("href")).toBe(`/production/recipe/materials/${guid(4)}`);
  });

  it("marks an invalid line with the pill and its reason, and does not link it", () => {
    render(<RecipeItemRow item={{ ...GOR, lines: [LINE_TRASHED], line_count: 1 }} />);

    expect(screen.getByText("Tidak valid")).toBeTruthy();
    expect(screen.getByText("Bahan ini ada di Sampah.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "KEMASAN GIFT" })).toBeNull();
  });
});

describe("AC51 BR28 the quantity and the BOM columns of each line", () => {
  it("shows the quantity with × ukuran FG for a size-calc line and per FG for the others", () => {
    render(<RecipeItemRow item={GOR} />);

    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    // BR43: the quantity carries the unit of the line; an old line without unit fields falls back to the component unit.
    expect(within(lines).getByText("0,9 ML")).toBeTruthy();
    expect(within(lines).getByText("× ukuran FG")).toBeTruthy();
    expect(within(lines).getByText("1 PCS")).toBeTruthy();
    expect(within(lines).getByText("per FG")).toBeTruthy();
  });

  it("shows Belum tersedia for Needs Buy and Safety Stock × BOM on each line", () => {
    render(<RecipeItemRow item={GOR} />);

    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    expect(within(lines).getAllByText("Belum tersedia")).toHaveLength(4);
  });
});

describe("BR39 BR43 AC86 AC92 AC97 a line shows its unit and its value in the item unit", () => {
  const KA = {
    id: 7,
    component_item_id: guid(7), component_sku: "KA-0.6MM", component_name: "KERTAS ABSORB 0.6MM", component_unit: "KG",
    component_type: "RM" as const, quantity: 1, use_size_calc: false, valid: true, invalid_reason: null,
  };
  const SHR_A = {
    id: 8,
    component_item_id: guid(8), component_sku: "SHR-A", component_name: "SHRINK A", component_unit: "ROLL",
    component_type: "RM" as const, quantity: 2, use_size_calc: false, valid: true, invalid_reason: null,
  };
  const SHR_B = {
    id: 9,
    component_item_id: guid(9), component_sku: "SHR-B", component_name: "SHRINK B", component_unit: "PCS",
    component_type: "RM" as const, quantity: 2, use_size_calc: false, valid: true, invalid_reason: null,
  };

  it("AC86: shows 1 PCS KTP with = 0,001437 KG", () => {
    const line = { ...KA, unit_id: 4, unit: "PCS KTP", quantity_in_item_unit: "0.001437" };
    render(<RecipeItemRow item={{ ...GOR, lines: [line], line_count: 1 }} />);

    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    expect(within(lines).getByText("1 PCS KTP")).toBeTruthy();
    expect(within(lines).getByText("= 0,001437 KG")).toBeTruthy();
    // The unit under the material name stays the item unit.
    expect(within(lines).getByText("KG")).toBeTruthy();
  });

  it("AC92: shows 2 PCS with = 0,004 ROLL for SHR-A and no second value for SHR-B", () => {
    const lineA = { ...SHR_A, unit_id: 6, unit: "PCS", quantity_in_item_unit: "0.004" };
    const lineB = { ...SHR_B, unit_id: null, unit: "PCS", quantity_in_item_unit: "2" };
    render(<RecipeItemRow item={{ ...GOR, lines: [lineA, lineB], line_count: 2 }} />);

    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    expect(within(lines).getAllByText("2 PCS")).toHaveLength(2);
    expect(within(lines).getAllByText(/^= /).map((node) => node.textContent)).toEqual(["= 0,004 ROLL"]);
  });

  it("AC97: two lines of one component show their own units and values", () => {
    const first = { ...KA, unit_id: 4, unit: "PCS KTP", quantity_in_item_unit: "0.001437" };
    const second = { ...KA, quantity: 0.002, unit_id: null, unit: "KG", quantity_in_item_unit: "0.002" };
    render(<RecipeItemRow item={{ ...GOR, lines: [first, second], line_count: 2 }} />);

    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    expect(within(lines).getByText("1 PCS KTP")).toBeTruthy();
    expect(within(lines).getByText("0,002 KG")).toBeTruthy();
    expect(within(lines).getAllByText(/^= /).map((node) => node.textContent)).toEqual(["= 0,001437 KG"]);
  });
});

describe("BR35 two lines of one component render as two rows with unique keys", () => {
  const FO_HIGH = { ...LINE_FO, id: 11, quantity: 10.85, use_size_calc: false };
  const FO_LOW = { ...LINE_FO, id: 12, quantity: 0.7, use_size_calc: true };

  it("shows both rows of FO-AAA (10,85 and 0,7) and React logs no duplicate-key warning", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      render(<RecipeItemRow item={{ ...GOR, lines: [FO_HIGH, FO_LOW], line_count: 2 }} />);

      const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
      expect(within(lines).getAllByText("FO-AAA")).toHaveLength(2);
      expect(within(lines).getByText("10,85 ML")).toBeTruthy();
      expect(within(lines).getByText("0,7 ML")).toBeTruthy();
      expect(within(lines).getByText("per FG")).toBeTruthy();
      expect(within(lines).getByText("× ukuran FG")).toBeTruthy();
      const keyWarnings = errorSpy.mock.calls.filter((call) => String(call[0]).includes("same key"));
      expect(keyWarnings).toEqual([]);
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("FT08 the rows are keyed by the line id, not by the position", () => {
  const FIRST = { ...LINE_FO, id: 21, quantity: 10.85, use_size_calc: false };
  const SECOND = { ...LINE_FO, id: 22, quantity: 0.7, use_size_calc: true };

  it("keeps the row of the second FO-AAA line when the first line leaves", () => {
    const { rerender } = render(<RecipeItemRow item={{ ...GOR, lines: [FIRST, SECOND], line_count: 2 }} />);
    const table = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    // Row 0 is the header row.
    const rowOfSecond = within(table).getAllByRole("row")[2];
    expect(rowOfSecond?.textContent).toContain("0,7 ML");

    rerender(<RecipeItemRow item={{ ...GOR, lines: [SECOND], line_count: 1 }} />);

    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toBe(rowOfSecond);
  });
});
