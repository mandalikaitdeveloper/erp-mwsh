import { renderCanonicalPrintHtml } from "@/lib/utils/print-report";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

const openPrint = (title: string, columns: string[], rows: Record<string, unknown>[]): boolean => {
    const win = window.open("", "_blank", "width=1200,height=800");
    if (!win) return false;
    win.document.write(renderCanonicalPrintHtml({
        title,
        subtitle: "Laporan Forecast",
        columns: columns.map((key) => ({ key, label: key.replaceAll("_", " ") })),
        rows,
    }));
    win.document.close();
    return true;
};

export const printForecast = (items: ResponseForecastDTO[]): boolean => openPrint(
    "Forecast FG",
    ["FG", "CODE", "MONTH", "YEAR", "BASE", "FINAL", "STATUS", "NEED_PRODUCE"],
    items.flatMap((row) => row.monthly_data.map((month) => ({
        FG: row.fg_name, CODE: row.fg_code ?? "—", MONTH: month.month, YEAR: month.year,
        BASE: month.base_forecast, FINAL: month.final_forecast ?? "—", STATUS: month.status ?? "—", NEED_PRODUCE: row.need_produce,
    }))),
);

export const printForecastRm = (items: ResponseForecastRmDTO[]): boolean => openPrint(
    "Forecast RM",
    ["RM", "CODE", "MONTH", "YEAR", "BASE", "FINAL", "STATUS", "NEED_BUY"],
    items.flatMap((row) => row.monthly_data.map((month) => ({
        RM: row.rm_name, CODE: row.rm_code ?? "—", MONTH: month.month, YEAR: month.year,
        BASE: month.base_forecast, FINAL: month.final_forecast ?? "—", STATUS: month.status ?? "—", NEED_BUY: month.need_buy,
    }))),
);

export const downloadCsv = (blob: Blob, filename: string): void => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
};
