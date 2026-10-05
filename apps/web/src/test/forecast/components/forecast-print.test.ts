// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { downloadCsv, printForecast, printForecastOthers, printForecastRm } from "@/features/forecast/components/forecast-print";

describe("forecast print utilities", () => {
    test("prints FG barcode before the name with only the barcode bold", () => {
        const write = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({
            document: { open: vi.fn(), write, close: vi.fn() },
        } as unknown as Window);

        const item = {
            fg_code: "FG-001",
            fg_name: "Citrus <Fresh>",
            sales_history: [],
            monthly_data: [],
            safety_stock: 0,
            current_stock: 0,
            need_produce: 0,
        } as unknown as ResponseForecastDTO;

        printForecast([item]);

        const html = String(write.mock.calls[0]?.[0]);
        expect(html).toContain("<strong>FG-001</strong> Citrus &lt;Fresh&gt;");
        expect(html).not.toContain("<strong>Citrus");
        expect(html).toContain('class="toolbar"');
        expect(html).toContain('onclick="window.print()"');
        expect(html).toContain('onclick="window.close()"');
    });

    test.each(["PERCENTAGE", "ETS"])("prints %s need and KPI with stock deducted once", (model_used) => {
        const write = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({ document: { open: vi.fn(), write, close: vi.fn() } } as unknown as Window);
        const item = {
            fg_code: "FG-NET", fg_name: "Net", sales_history: [], safety_stock: 0,
            current_stock: 800, need_produce: 200,
            monthly_data: [{ month: 1, year: 2026, base_forecast: 1000,
                final_forecast: model_used === "PERCENTAGE" ? 200 : 1000, model_used, status: "DRAFT" }],
        } as unknown as ResponseForecastDTO;
        printForecast([item]);
        const html = String(write.mock.calls[0]?.[0]);
        expect(html).toContain("Produksi 200");
        expect(html).toContain("<b>200</b><span>Total Selisih M1</span>");
        expect(html).not.toContain("Sisa 600");
    });

    test.each(["RM", "Others"])("keeps %s gross forecast stock deduction", (scope) => {
        const write = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({ document: { open: vi.fn(), write, close: vi.fn() } } as unknown as Window);
        const item = {
            fg_code: "FG-OTHER", fg_name: "Others", rm_code: "RM-001", rm_name: "RM",
            sales_history: [], safety_stock: 0, safety_percentage: 0, effective_safety_stock: 0,
            current_stock: 800, need_produce: 200, open_po_quantity: 0,
            monthly_data: [{ month: 1, year: 2026, base_forecast: 1000, final_forecast: 1000, status: "DRAFT" }],
        };
        if (scope === "RM") printForecastRm([item as unknown as ResponseForecastRmDTO]);
        else printForecastOthers([item as unknown as ResponseForecastDTO]);
        expect(String(write.mock.calls[0]?.[0])).toContain(scope === "RM" ? "Pembelian 200" : "Produksi 200");
        expect(String(write.mock.calls[0]?.[0])).toContain("<b>200</b><span>Total Selisih M1</span>");
    });

    test("keeps the download anchor mounted until the browser starts the download", () => {
        const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
        const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
            expect(document.body.contains(this)).toBe(true);
        });
        vi.useFakeTimers();

        downloadCsv(new Blob(["CSV"]), "forecast.csv");

        expect(createObjectURL).toHaveBeenCalledOnce();
        expect(click).toHaveBeenCalledOnce();
        expect(revokeObjectURL).not.toHaveBeenCalled();
        vi.runAllTimers();
        expect(revokeObjectURL).toHaveBeenCalledWith("blob:test");
        vi.useRealTimers();
    });

    test("prints Others using FG identity and FG safety/need values", () => {
        const write = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({
            document: { open: vi.fn(), write, close: vi.fn() },
        } as unknown as Window);
        const item = {
            fg_code: "FG-OTH-1",
            fg_name: "Box Others",
            safety_percentage: 25,
            safety_stock: 12,
            current_stock: 30,
            need_produce: 82,
            sales_history: [],
            monthly_data: [],
        } as unknown as ResponseForecastDTO;

        expect(printForecastOthers([item])).toBe(true);
        const html = String(write.mock.calls[0]?.[0]);
        expect(html).toContain("BARCODE / FG");
        expect(html).toContain("FG-OTH-1");
        expect(html).toContain("FG Others");
        expect(html).toContain("NEED PRODUCE");
        expect(html).not.toContain("OPEN PO");
    });

    test("rounds forecast values and prints Need Produce with semantic color and text", () => {
        const write = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({
            document: { open: vi.fn(), write, close: vi.fn() },
        } as unknown as Window);
        const item = {
            fg_code: "FG-ROUND",
            fg_name: "Parfum",
            sales_history: [],
            monthly_data: [{ month: 3, year: 2026, base_forecast: 12.6, final_forecast: null, status: "DRAFT" }],
            safety_stock: 12.6,
            current_stock: 0,
            need_produce: 12.6,
        } as unknown as ResponseForecastDTO;

        printForecast([item]);

        const html = String(write.mock.calls[0]?.[0]);
        expect(html).toContain("Produksi 13");
        expect(html).toContain('class="need-positive"');
        expect(html).toContain("SAFETY STOCK");
    });

    test("labels the RM print column and positive difference as purchase", () => {
        const write = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({
            document: { open: vi.fn(), write, close: vi.fn() },
        } as unknown as Window);
        const item = {
            rm_code: "RM-ROUND",
            rm_name: "Box",
            sales_history: [],
            monthly_data: [{ month: 3, year: 2026, base_forecast: 12.6, final_forecast: null, status: "DRAFT" }],
            effective_safety_stock: 2.6,
            current_stock: 0,
            open_po_quantity: 0,
            need_produce: 12.6,
            recommendation_quantity: 15.2,
        } as unknown as ResponseForecastRmDTO;

        printForecastRm([item]);

        const html = String(write.mock.calls[0]?.[0]);
        expect(html).toContain("NEED PURCHASE");
        expect(html).toContain("Pembelian 13");
        expect(html).toContain('class="need-positive"');
    });
});
