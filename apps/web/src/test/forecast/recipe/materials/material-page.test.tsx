/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { AnchorHTMLAttributes } from "react";
import type { ResponseRecipeMaterialDTO } from "@erp/shared/forecast/recipe/materials/materials.schema";

const materialQuery = vi.hoisted(() => vi.fn());
vi.mock("@/features/forecast/recipe/materials/use.materials", () => ({ useRecipeMaterial: materialQuery }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, search: _search, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; search: unknown }) => <a href={to} {...props} />,
}));
import { RecipeMaterialDetail } from "@/features/forecast/recipe/materials/components";

const data: ResponseRecipeMaterialDTO = {
  commercial_access: false,
  material: { slug: "ktp-pel", barcode: "KTP-PEL", name: "Kertas Tester Peluru", unit: "PCS" },
  period: { start_month: 10, start_year: 2026, horizon: 4 },
  stock: 0, total_requirement: 4750000, stock_gap: -4750000, complete: true,
  affected_fg_count: 0, allocations: [],
  totals: { history: [], monthly: [], safety_stock: { value: 0, complete: true } },
};
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function show(response: ResponseRecipeMaterialDTO) {
  materialQuery.mockReturnValue({ data: response, isPending: false, isError: false });
  render(<RecipeMaterialDetail rmSlug="ktp-pel" search={{ ...data.period, tab: "recipes" }} />);
}

describe("legacy BOM material header", () => {
  it("shows material identity, horizon and a range crossing the year boundary", () => {
    show({ ...data, commercial_access: true, commercial: { supplier: "Multi Craftindo", category: "Kertas tester", source: "LOCAL", price: 60, currency: "IDR" } });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Kertas Tester Peluru");
    expect(screen.getByText("KTP-PEL")).toBeTruthy();
    expect(screen.getByText("Horizon display: 4 bulan")).toBeTruthy();
    expect(screen.getByText("10/2026 – 1/2027")).toBeTruthy();
    expect(screen.getByText("Kertas tester • Multi Craftindo")).toBeTruthy();
    expect(screen.getByText("Lokal")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kembali ke Resep" }).getAttribute("href")).toBe("/forecast/recipe");
  });
  it("omits supplier/category/source and price for a restricted actor", () => {
    show(data);
    expect(screen.queryByText(/Multi Craftindo|Kertas tester •|Lokal|Harga beli/)).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Stok tidak cukup");
  });
});
