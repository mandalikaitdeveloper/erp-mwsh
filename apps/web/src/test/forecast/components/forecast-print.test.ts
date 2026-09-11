// @vitest-environment jsdom
import { describe, expect, test, vi } from "vitest";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import { downloadCsv, printForecast } from "@/features/forecast/components/forecast-print";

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
});
