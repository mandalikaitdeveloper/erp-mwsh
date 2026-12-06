// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { downloadCsv, printForecast, printForecastOthers, printForecastRm, renderMaterialForecastPrint, renderRecommendationPrint, renderForecastTableReport } from "@/features/forecast/components/forecast-print";

vi.mock("@/lib/brand", () => ({ brand: { name: "Brand <Uji> & Co" } }));

function fixture(monthly_data: ResponseForecastDTO["monthly_data"] = []): ResponseForecastDTO {
    return {
        fg_slug: "print-test", fg_code: "FG-PRINT", fg_name: "Print <Test>",
        fg_category: null, fg_size: null, fg_unit: null, forecast_group: null,
        z_value: 1.65, lead_time: 30, current_stock: 1500, need_produce: 0,
        total_forecast: 500, safety_stock: 12, safety_stock_outlet: 6, safety_stock_warehouse: 0, safety_stock_warehouse_percentage: 0, total_demand: 512,
        stock_surplus: 1000, stock_covered_until: { month: 3, year: 2026 },
        add_ss_ratio: 0, safety_percentage: 20, distribution_percentage: 60,
        reference_distribution_percentage: 50, mape: 4.25,
        sales_history: [{ month: 12, year: 2025, actual_sales: 100 }],
        monthly_data, safety_stock_summary: null,
    };
}
function month(month: number, model_used: ResponseForecastDTO["monthly_data"][number]["model_used"]): ResponseForecastDTO["monthly_data"][number] {
    return {
        month, year: 2026, base_forecast: 500, gross_forecast: 500, final_forecast: 0,
        trend: "STABLE", status: "DRAFT", is_actionable: month === 1,
        additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0,
        system_ratio: 0, model_used, mape: null, actual_sales: null,
    };
}
function capturePrint(): { write: ReturnType<typeof vi.fn>; html: () => Document } {
    const write = vi.fn();
    vi.spyOn(window, "open").mockReturnValue({ document: { open: vi.fn(), write, close: vi.fn() } } as unknown as Window);
    return { write, html: () => new DOMParser().parseFromString(String(write.mock.calls[0]?.[0]), "text/html") };
}

describe("General flexible print", () => {
    test("Others report uses table columns, API totals and selected empty horizon", () => {
        const capture = capturePrint();
        printForecastOthers([fixture([month(1, "ETS")])], {
            columnIds: ["fg_code", "safety_percentage", "total_forecast", "safety_stock", "total_demand", "forecast-values"],
            periods: [{ month: 1, year: 2026 }, { month: 2, year: 2026 }],
            preparedBy: { fullName: "Budi <PPIC>", position: "Lead", division: "Produksi" },
        });
        const doc = capture.html();
        expect([...doc.querySelectorAll("th")].map((cell) => cell.textContent)).toEqual([
            "#", "KODE", "% SAFETY", "TOTAL FORECAST", "SAFETY STOCK FC", "JML FC", "FC Jan 2026", "FC Feb 2026",
        ]);
        // FC Safety only: Safety Stock Toko (6) is inside Forecast M1, not in this column.
        expect([...doc.querySelectorAll("tbody td")].map((cell) => cell.textContent)).toEqual([
            "1", "FG-PRINT", "20%", "500", "12", "512", "0", "—",
        ]);
        expect(doc.body.textContent).toContain("Budi <PPIC>");
        expect(doc.querySelector(".header")?.textContent).toContain("Brand <Uji> & Co - AUTO GENERATED");
        expect(doc.querySelector(".header")?.querySelector("uji")).toBeNull();
        expect(doc.querySelector(".kpis")).toBeNull();
    });

    test("Others report includes history from later rows and omits hidden columns", () => {
        const capture = capturePrint();
        printForecastOthers([{ ...fixture(), sales_history: [] }, fixture()], {
            columnIds: ["fg_code", "sales-history"],
        });
        const doc = capture.html();
        expect([...doc.querySelectorAll("th")].map((cell) => cell.textContent)).toEqual(["#", "KODE", "ACT Des 2025"]);
        expect(doc.querySelectorAll("tbody tr")[0]?.lastElementChild?.textContent).toBe("—");
        expect(doc.body.textContent).not.toContain("NEED PRODUCE");
    });
    test("regression: Others print must include periods from later populated rows", () => {
        const capture = capturePrint();
        printForecastOthers([fixture([]), { ...fixture([month(2, "ETS")]), fg_code: "FG-LATER" }]);
        expect(capture.html().querySelector("thead")?.textContent).toContain("Feb 2026");
    });
    test("Others periods are chronological unique keys across sparse rows and years", () => {
        const capture = capturePrint();
        const first = { ...fixture([{ ...month(2, "ETS"), year: 2027 }, month(12, "ETS")]), fg_name: "<script>bad</script>" };
        const second = fixture([month(2, "ETS"), month(12, "ETS")]);
        printForecastOthers([first, second]);
        const doc = capture.html();
        const headers = [...doc.querySelectorAll("th")].map((cell) => cell.textContent);
        expect(headers.filter((value) => value === "FC Des 2026")).toHaveLength(1);
        expect(headers.indexOf("FC Feb 2026")).toBeLessThan(headers.indexOf("FC Des 2026"));
        expect(headers.indexOf("FC Des 2026")).toBeLessThan(headers.indexOf("FC Feb 2027"));
        const rows = [...doc.querySelectorAll("tbody tr")];
        expect(rows[0]?.children[headers.indexOf("FC Feb 2026")]?.textContent).toBe("—");
        expect(rows[1]?.children[headers.indexOf("FC Feb 2027")]?.textContent).toBe("—");
        expect(doc.querySelector("tbody script")).toBeNull();
        expect(doc.body.textContent).toContain("<script>bad</script>");
        expect(headers).toContain("TOTAL FORECAST");
    });

    test("Others with entirely empty periods retains identity and totals", () => {
        const capture = capturePrint();
        printForecastOthers([fixture([]), fixture([])]);
        const doc = capture.html();
        expect(doc.querySelectorAll("th.forecast")).toHaveLength(0);
        expect(doc.body.textContent).toContain("TOTAL FORECAST");
    });

    afterEach(() => vi.restoreAllMocks());

    test("prints a compact legacy-style table with models in the subtitle", () => {
        const capture = capturePrint();
        printForecast([fixture([month(1, "PERCENTAGE"), month(2, "ETS")])]);
        const doc = capture.html();
        expect(doc.body.textContent).toContain("PERCENTAGE");
        expect(doc.body.textContent).toContain("ETS");
        expect(doc.body.textContent).not.toContain("Forecast sebelum stok");
        expect(doc.body.textContent).toContain("Sisa 1.000 s/d Mar 2026");
        expect(doc.querySelectorAll("table")).toHaveLength(1);
        expect(doc.querySelectorAll(".cell-detail")).toHaveLength(0);
        const headers = [...doc.querySelectorAll("th")].map((cell) => cell.textContent);
        expect(headers.indexOf("ACT Des 2025")).toBeLessThan(headers.indexOf("FC Jan 2026"));
        expect(headers.indexOf("FC Feb 2026")).toBeLessThan(headers.indexOf("TOTAL FORECAST"));
        expect(headers).toContain("JML FC");
    });

    test("includes later rows' periods instead of silently dropping their forecast", () => {
        const capture = capturePrint();
        printForecast([fixture([month(1, "ETS")]), { ...fixture([month(2, "PERCENTAGE")]), fg_code: "FG-LATER" }]);
        const doc = capture.html();
        expect(doc.body.textContent).toContain("Feb 2026");
        expect(doc.body.textContent).toContain("FG-LATER");
    });

    test("prints only selected data columns in their table order", () => {
        const capture = capturePrint();
        printForecast([fixture([month(1, "PERCENTAGE")])], { columnIds: ["need_produce", "fg_name", "forecast-values", "fg_code"] });
        const doc = capture.html();
        expect([...doc.querySelectorAll("th")].map((cell) => cell.textContent)).toEqual(["#", "NEED PRODUCE", "NAMA FG", "FC Jan 2026", "KODE"]);
        expect([...doc.querySelectorAll("tbody td")].map((cell) => cell.textContent)).toEqual(["1", "Sisa 1.000 s/d Mar 2026", "Print <Test>", "0", "FG-PRINT"]);
    });

    test.each([undefined, 0, 2, 12])("highlights only the configured safety window (%s months)", (safetyWindowMonths) => {
        const capture = capturePrint();
        printForecast([fixture([month(3, "PERCENTAGE"), month(1, "PERCENTAGE"), month(2, "PERCENTAGE")])], { safetyWindowMonths });
        const cells = [...capture.html().querySelectorAll("tbody td.forecast")];
        expect(cells.map((cell) => cell.classList.contains("safety-window"))).toEqual(
            [0, 1, 2].map((index) => safetyWindowMonths !== undefined && index < safetyWindowMonths),
        );
        expect(cells.map((cell) => cell.textContent)).toEqual(["0", "0", "0"]);
    });

    test("keeps twelve months of history and forecast aligned in one product row", () => {
        const capture = capturePrint();
        const item = fixture(Array.from({ length: 12 }, (_, i) => month(i + 1, "ETS")));
        item.sales_history = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, year: 2025, actual_sales: i }));
        printForecast([item]);
        const doc = capture.html();
        expect(doc.querySelectorAll("table")).toHaveLength(1);
        expect(doc.querySelectorAll("tbody tr")).toHaveLength(1);
        expect(doc.querySelectorAll("thead th")).toHaveLength(doc.querySelectorAll("tbody td").length);
        expect(doc.body.textContent).toContain("Des 2026");
    });

    test("inactive mode prints history and MAPE without production data", () => {
        const capture = capturePrint();
        printForecast([fixture([month(1, "ETS")])], { fgForecastActive: false });
        const doc = capture.html();
        expect(doc.body.textContent).toContain("MAPE");
        expect(doc.body.textContent).toContain("4,25%");
        expect(doc.body.textContent).not.toContain("NEED PRODUCE");
        expect(doc.body.textContent).not.toContain("SAFETY STOCK");
    });
});

describe("forecast print utilities", () => {
    test.each([undefined, ["fg_code", "need_produce"]])("prints escaped preparer identity with columns %s", (columnIds) => {
        const write = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({ document: { open: vi.fn(), write, close: vi.fn() } } as unknown as Window);
        printForecast([fixture([month(1, "PERCENTAGE")])], {
            columnIds,
            preparedBy: { fullName: "Budi <Santoso>", position: "PPIC & Lead", division: "Production" },
        });
        const html = String(write.mock.calls[0]?.[0]);
        expect(html).toContain("Budi &lt;Santoso&gt;");
        expect(html).toContain("PPIC &amp; Lead — Production");
        expect(html).not.toContain("Staff Produksi &amp; Inventory");
        expect(html).not.toContain("Budi <Santoso>");
    });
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

    test.each(["PERCENTAGE", "ETS"])("prints %s need with stock deducted once and no summary cards", (model_used) => {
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
        expect(html).not.toContain("<span>FG</span>");
        expect(html).not.toContain("Total Selisih M1");
        expect(html).not.toContain('class="kpis"');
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
        if (scope === "RM") expect(String(write.mock.calls[0]?.[0])).toContain("<b>200</b><span>Total Selisih M1</span>");
        else expect(String(write.mock.calls[0]?.[0])).not.toContain('class="kpis"');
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
        expect(html).toContain("NAMA FG");
        expect(html).toContain("FG-OTH-1");
        expect(html).toContain("Forecast Others");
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


test("FG print shows FC Safety alone and Toko and Gudang as their own per-month columns", () => {
    const capture = capturePrint();
    printForecast([{ ...fixture(), safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20 }], { columnIds: ["fg_code", "safety_stock", "safety_stock_outlet", "safety_stock_warehouse"] });
    const doc = capture.html();
    expect([...doc.querySelectorAll("th")].map(cell => cell.textContent)).toEqual([
        "#", "KODE", "SAFETY STOCK FC", "SS TOKO (PER BULAN)", "SS GUDANG (PER BULAN)",
    ]);
    expect([...doc.querySelectorAll("tbody td")].map(cell => cell.textContent)).toEqual(["1", "FG-PRINT", "12", "6", "160"]);
});

test("FG print without columnIds names the Toko and Gudang columns per month", () => {
    const capture = capturePrint();
    printForecast([{ ...fixture(), safety_stock_warehouse: 160, safety_stock_warehouse_percentage: 20 }]);
    const labels = [...capture.html().querySelectorAll("th")].map(cell => cell.textContent);
    expect(labels).toContain("SS TOKO (PER BULAN)");
    expect(labels).toContain("SS GUDANG (PER BULAN)");
    expect(labels).not.toContain("SS TOKO (DI M1)");
});

// Plan 2026-10-28-print-popup-low-spec-render N1: RM prints call print() only after the report is painted.
describe("print trigger", () => {
    const delayedTrigger = 'window.addEventListener("load",()=>setTimeout(()=>window.print(),200));';
    const headers = [{ value: "Material" }];
    const rows = [[{ value: "Oil", className: "name" }]];
    const triggerOf = (html: string): string => html.match(/<script>(.*?)<\/script>/s)?.[1] ?? "";

    function runTrigger(script: string, fonts?: { ready: Promise<unknown> }) {
        let onLoad = (): void => undefined;
        const frames: Array<() => void> = [];
        const page = { addEventListener: (_type: string, listener: () => void) => { onLoad = listener; }, print: vi.fn() };
        new Function("window", "document", "requestAnimationFrame", script)(page, { fonts }, (frame: () => void) => frames.push(frame));
        const nextFrame = () => frames.shift()?.();
        return { page, frames, load: () => onLoad(), nextFrame };
    }

    test("RM prints use the painted trigger and drop the 200 ms timer", () => {
        for (const html of [renderMaterialForecastPrint("Master RM", "Sub", headers, rows), renderRecommendationPrint("Rekomendasi FP Local", headers, rows)]) {
            expect(html).not.toContain(delayedTrigger);
            expect(triggerOf(html)).toContain("requestAnimationFrame");
        }
    });

    test("the RM trigger prints after the fonts and two frames", async () => {
        let fontsReady = (): void => undefined;
        const ready = new Promise<void>((resolve) => { fontsReady = resolve; });
        const host = runTrigger(triggerOf(renderRecommendationPrint("Rekomendasi FP Local", headers, rows)), { ready });
        host.load();
        await Promise.resolve();
        expect(host.frames).toHaveLength(0);
        fontsReady();
        await ready;
        await Promise.resolve();
        host.nextFrame();
        expect(host.page.print).not.toHaveBeenCalled();
        host.nextFrame();
        expect(host.page.print).toHaveBeenCalledOnce();
    });

    test("the RM trigger still prints after two frames without document.fonts", () => {
        const host = runTrigger(triggerOf(renderMaterialForecastPrint("Master RM", "Sub", headers, rows)));
        host.load();
        host.nextFrame();
        expect(host.page.print).not.toHaveBeenCalled();
        host.nextFrame();
        expect(host.page.print).toHaveBeenCalledOnce();
    });

    test("Forecast FG keeps the current trigger", () => {
        const write = vi.fn();
        vi.spyOn(window, "open").mockReturnValue({ document: { open: vi.fn(), write, close: vi.fn() } } as unknown as Window);
        printForecast([fixture()]);
        const html = String(write.mock.calls[0]?.[0]);
        expect(triggerOf(html)).toBe(delayedTrigger);
    });
});

test("table report prints forecast group tones and escaped rank badges", () => {
    const keys = ["fg_name", "model_used", "forecast_group_id", "forecast_group_name", "forecast_group_rank"];
    const groups = [["a", "<b>X</b>", 1], ["b", "Second", 2], ["c", "Third", 7], ["c", "Third", 7], ["d", "Fourth", 8], [null, null, null]] as const;
    const report = { title: "Forecast", columns: keys.map(key => ({ key, label: key })), rows: groups.map(([id, name, rank], i) => ({ fg_name: `FG ${i}`, model_used: null, forecast_group_id: id, forecast_group_name: name, forecast_group_rank: rank })), total: 6, periods: [], history_periods: [], export_mode: "PURE" as const };
    const html = renderForecastTableReport(report);
    const doc = new DOMParser().parseFromString(html, "text/html");
    const rows = [...doc.querySelectorAll<HTMLTableRowElement>("tbody tr")];
    expect([...rows[0]!.cells].every(cell => cell.classList.contains("grp-top-light"))).toBe(true);
    expect(rows[0]!.cells[1]!.classList.contains("grp-edge")).toBe(true);
    expect([...rows[1]!.cells].every(cell => cell.classList.contains("grp-top-strong"))).toBe(true);
    expect([...rows[2]!.cells].every(cell => cell.classList.contains("grp-boundary"))).toBe(true);
    expect(rows[3]!.querySelector(".grp-boundary")).toBeNull();
    expect(rows[2]!.cells[1]!.classList.contains("grp-c0")).toBe(true);
    expect(rows[4]!.cells[1]!.classList.contains("grp-c1")).toBe(true);
    expect([...rows[5]!.cells].every(cell => !cell.className.includes("grp-"))).toBe(true);
    expect(html).toContain("#1 &lt;b&gt;X&lt;/b&gt;");
    expect(doc.body.textContent).not.toContain("#7");
    expect([...doc.querySelectorAll("th")].map(cell => cell.textContent)).not.toContain("forecast_group_id");
    expect([...doc.querySelectorAll("th")].map(cell => cell.textContent)).not.toContain("forecast_group_name");
    expect([...doc.querySelectorAll("th")].map(cell => cell.textContent)).not.toContain("forecast_group_rank");
});
