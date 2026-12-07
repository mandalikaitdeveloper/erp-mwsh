/** @vitest-environment jsdom */
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { Provider, createStore } from "jotai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ResponseProductionRecipeReportSchema } from "@erp/shared/production/recipe/recipe.schema";
import { buildRecipeReportRequest, useRecipeReport } from "@/features/production/recipe/use.recipe-report";
import { renderProductionRecipePrint } from "@/features/production/recipe/recipe-print";

const service = vi.hoisted(() => ({
  exportCsv: vi.fn(),
  report: vi.fn(),
}));
const host = vi.hoisted(() => ({
  printTableReportInHost: vi.fn(),
}));

vi.mock("@/features/production/recipe/recipe.service", () => service);
vi.mock("@/lib/utils/print-host", () => host);

const GOR_ID = "00000000-0000-4000-8000-000000000001";
const DEFAULT_KEYS = ["fg_sku", "fg_name", "fg_unit", "rm_sku", "rm_name", "rm_unit", "quantity", "unit", "quantity_item_unit", "use_size_calc"];
// BR15 and BR44: the two columns UNIT and QUANTITY RM UNIT follow QUANTITY.
const BR15_HEADERS = ["FG SKU", "FG NAME", "FG UNIT", "RM SKU", "RM NAME", "RM UNIT", "QUANTITY", "UNIT", "QUANTITY RM UNIT", "USE SIZE CALC"];

// The response the server sends: the ten default columns (BR15, BR44) and one row. Parsed by the shared schema.
function serverReport(rows: Record<string, string | number | boolean | null>[]) {
  return ResponseProductionRecipeReportSchema.parse({
    title: "Resep (BOM)",
    columns: DEFAULT_KEYS.map((key, index) => ({ key, label: BR15_HEADERS[index] })),
    rows,
    total: rows.length,
  });
}

const GOR_ROW = {
  fg_sku: "GOR-30",
  fg_name: "GORGEOUS TUBEROSE 30ML",
  fg_unit: "PCS",
  rm_sku: "FO-AAA",
  rm_name: "FRAGRANCE AAA",
  rm_unit: "ML",
  quantity: 0.9,
  unit: "ML",
  quantity_item_unit: "0.9",
  use_size_calc: true,
};

describe("production recipe print (AC22, BR15)", () => {
  it("prints the recipe title and subtitle in the header", () => {
    const html = renderProductionRecipePrint(serverReport([GOR_ROW]));

    expect(html).toContain("Resep (BOM)");
    expect(html).toContain("Resep dan seluruh baris bahan");
  });

  it("prints the ten BR15 and BR44 headers in order and no DESCRIPTION column", () => {
    const html = renderProductionRecipePrint(serverReport([GOR_ROW]));
    const headerCells = [...html.matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map((match) => match[1]);

    expect(headerCells).toEqual(["#", ...BR15_HEADERS]);
    expect(html).not.toContain("DESCRIPTION");
    expect(html).not.toContain("Deskripsi");
  });

  it("escapes a cell value that holds markup", () => {
    const html = renderProductionRecipePrint(serverReport([{ ...GOR_ROW, rm_name: "<script>alert(1)</script>" }]));

    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>alert(1)</script>");
  });

  it("prints a dash for a null cell", () => {
    const html = renderProductionRecipePrint(serverReport([{ ...GOR_ROW, rm_unit: null }]));

    expect(html).toContain(">—</td>");
  });

  it("prints the use size flag as Ya or Tidak, not as true or false", () => {
    const yes = renderProductionRecipePrint(serverReport([GOR_ROW]));
    const no = renderProductionRecipePrint(serverReport([{ ...GOR_ROW, use_size_calc: false }]));

    expect(yes).toContain(">Ya</td>");
    expect(no).toContain(">Tidak</td>");
    expect(yes).not.toContain(">true</td>");
  });
});

describe("production recipe report request (AC21, AC22, BR15)", () => {
  it("sends the ten default columns and only the filters for all rows", () => {
    const request = buildRecipeReportRequest(
      { page: 2, take: 50, search: "GOR", recipe_state: "with_recipe", start_month: 11, start_year: 2026, horizon: 4 },
      "ALL",
      [],
    );

    expect(request).toEqual({
      scope: "ALL",
      query: { search: "GOR", recipe_state: "with_recipe" },
      columns: DEFAULT_KEYS,
    });
  });

  it("sends each selected id once for the selected rows", () => {
    const request = buildRecipeReportRequest({ recipe_state: "with_recipe" }, "SELECTED", [GOR_ID, GOR_ID]);

    expect(request).toEqual({
      scope: "SELECTED",
      query: { recipe_state: "with_recipe" },
      columns: DEFAULT_KEYS,
      selected_ids: [GOR_ID],
    });
  });
});

describe("production recipe print path (AC22, L057)", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  function renderReport() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, createElement(Provider, { store }, children));
    return renderHook(() => useRecipeReport({ recipe_state: "with_recipe" }, "recipes"), { wrapper });
  }

  it("prints all rows through the print host with the recipe renderer and the ten columns", async () => {
    service.report.mockResolvedValueOnce(serverReport([GOR_ROW]));
    host.printTableReportInHost.mockResolvedValueOnce(undefined);
    const { result } = renderReport();

    await act(async () => {
      await result.current.printPdf("ALL");
    });

    expect(host.printTableReportInHost).toHaveBeenCalledTimes(1);
    const [load, , render] = host.printTableReportInHost.mock.calls[0];
    expect(render).toBe(renderProductionRecipePrint);
    await load();
    // The first argument is the request body; TanStack Query adds a mutation context as the second argument.
    expect(service.report.mock.calls.map(([body]) => body)).toEqual([{
      scope: "ALL",
      query: { recipe_state: "with_recipe" },
      columns: DEFAULT_KEYS,
    }]);
  });
});
