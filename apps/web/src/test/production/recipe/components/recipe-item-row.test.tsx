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
  component_item_id: guid(4), component_sku: "FO-AAA", component_name: "FRAGRANCE OIL AAA", component_unit: "ML",
  component_type: "RM" as const, quantity: 0.9, use_size_calc: true, valid: true, invalid_reason: null,
};
const LINE_BTL = {
  component_item_id: guid(5), component_sku: "BTL-30", component_name: "BOTOL 30ML", component_unit: "PCS",
  component_type: "RM" as const, quantity: 1, use_size_calc: false, valid: true, invalid_reason: null,
};
// A line whose component moved to Trash after the save (BR11).
const LINE_TRASHED = {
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
    expect(within(lines).getByText("0,9")).toBeTruthy();
    expect(within(lines).getByText("× ukuran FG")).toBeTruthy();
    expect(within(lines).getByText("1")).toBeTruthy();
    expect(within(lines).getByText("per FG")).toBeTruthy();
  });

  it("shows Belum tersedia for Needs Buy and Safety Stock × BOM on each line", () => {
    render(<RecipeItemRow item={GOR} />);

    const lines = screen.getByRole("table", { name: "Bahan resep GOR-30" });
    expect(within(lines).getAllByText("Belum tersedia")).toHaveLength(4);
  });
});
