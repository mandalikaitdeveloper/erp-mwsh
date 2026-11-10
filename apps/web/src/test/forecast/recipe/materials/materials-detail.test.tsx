/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";
import { MaterialSummary } from "@/features/forecast/recipe/materials/components/material-summary";
import { MaterialAllocations } from "@/features/forecast/recipe/materials/components/material-allocations";

const fixture: ResponseRecipeMaterialDTO = {
  material: { slug: "rm-a", barcode: "RM-A", name: "Material A", unit: "pcs" },
  period: { start_month: 10, start_year: 2026, horizon: 1 },
  stock: 100, total_requirement: 0, stock_gap: 100, complete: false, affected_fg_count: 1,
  commercial_access: false,
  allocations: [{ fg_slug: "fg-a", fg_code: "FG-A", fg_name: "Produk A", history: Array.from({ length: 4 }, (_, index) => ({ month: 6 + index, year: 2026, amount: { available: true, value: 0 } })), monthly: [{ month: 10, year: 2026, amount: { available: false, value: null } }], safety_stock: { available: false, value: null } }],
  totals: { history: [], monthly: [{ month: 10, year: 2026, value: 0, complete: false }], safety_stock: { value: 0, complete: false } },
};
afterEach(cleanup);

describe("BOM material decisions", () => {
  it("shows native USD supplier price without relabeling it as rupiah", () => {
    render(<MaterialSummary data={{ ...fixture, commercial_access: true, commercial: { supplier: "Import", source: "IMPORT", category: null, price: 10, currency: "USD" } }} />);
    expect(screen.getByText(/US\$.*10/)).toBeTruthy();
    expect(screen.queryByText(/Rp.*10/)).toBeNull();
  });
  it("shows an unavailable purchase price when no preferred supplier exists", () => {
    render(<MaterialSummary data={{ ...fixture, commercial_access: true, commercial: { supplier: null, source: null, category: null, price: null, currency: null } }} />);
    expect(screen.getByText("Harga beli").nextElementSibling?.textContent).toBe("—");
    expect(screen.queryByText(/Rp|US\$/)).toBeNull();
  });
  it("never calls incomplete positive stock gap sufficient, and omits commercial metadata", () => {
    render(<MaterialSummary data={fixture} />);
    expect(screen.getByRole("status").textContent).toBe("Data Forecast belum lengkap");
    expect(screen.queryByText("Stok mencukupi")).toBeNull();
    expect(screen.queryByText("Harga beli")).toBeNull();
    expect(screen.queryByText("Supplier")).toBeNull();
  });
  it("handles complete zero demand and authorized zero price", () => {
    render(<MaterialSummary data={{ ...fixture, complete: true, commercial_access: true, commercial: { supplier: null, source: null, category: null, price: 0, currency: "IDR" } }} />);
    expect(screen.getByRole("status").textContent).toBe("Stok mencukupi");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("100");
    expect(screen.getByText("Harga beli")).toBeTruthy();
    expect(screen.getByText(/Rp.*0/)).toBeTruthy();
  });
  it("shows one Safety Stock column; the outlet and total columns are gone", () => {
    const data: ResponseRecipeMaterialDTO = { ...fixture, allocations: [{ ...fixture.allocations[0]!, safety_stock: { available: true, value: 10 }, safety_stock_outlet: { available: true, value: 7 }, total_safety_stock: { available: true, value: 17 } }], totals: { ...fixture.totals, safety_stock: { value: 10, complete: true }, safety_stock_outlet: { value: 7, complete: false }, total_safety_stock: { value: 17, complete: false } } };
    render(<MaterialAllocations data={data} />);
    expect(screen.getByRole("columnheader", { name: "Safety Stock × BOM" })).toBeTruthy();
    expect(screen.queryByRole("columnheader", { name: "SS Outlet × BOM" })).toBeNull();
    expect(screen.queryByRole("columnheader", { name: "Total Safety Stock" })).toBeNull();
    // The row and the footer show the Safety Stock (10). The deprecated outlet (7) and total (17) values never render.
    expect(screen.getAllByText("10")).toHaveLength(2);
    expect(screen.queryByText("7")).toBeNull();
    expect(screen.queryByText("17")).toBeNull();
  });
  it("renders one BE allocation and labels known totals while missing values remain missing", () => {
    render(<MaterialAllocations data={fixture} />);
    expect(screen.getAllByText("FG-A")).toHaveLength(1);
    expect(screen.getByText("Belum ada Forecast")).toBeTruthy();
    expect(screen.getAllByText("Diketahui")).toHaveLength(2);
  });
});
