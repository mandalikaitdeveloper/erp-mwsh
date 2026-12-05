/** @vitest-environment jsdom */
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { describe, expect, test, vi, beforeAll } from "vitest";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import type { RequestForecastSettingDTO } from "@erp/shared/forecast/settings/settings.schema";
import { PercentageSettingsCard } from "@/features/forecast/settings/components/percentage-settings-card";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverMock);

beforeAll(() => {
    // jsdom has no scrollIntoView; the option list calls it on open.
    Element.prototype.scrollIntoView = vi.fn();
});

const values: RequestForecastSettingDTO = {
    forecast_method: "PERCENTAGE",
    use_lead_time: false,
    sales_history_months: 3,
    safety_window_months: 4,
    fg_forecast_active: true,
    outlet_service_level: 80,
    warehouse_safety: {
        top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
        others: { percentage: 20, sales_window_months: 2, application_months: 3 },
    },
    auto_selection_metric: "MAE",
    auto_mape_threshold: null,
};

function Harness({
    canWrite = true,
    variant = "percentage",
    onSubmit = () => undefined,
}: {
    canWrite?: boolean;
    variant?: "percentage" | "safety-window";
    onSubmit?: (submitted: RequestForecastSettingDTO) => void;
}) {
    const form = useForm<RequestForecastSettingDTO>({ defaultValues: values });
    return (
        <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
            <PercentageSettingsCard form={form} canWrite={canWrite} variant={variant} />
            <Button type="submit">Kirim</Button>
        </Form>
    );
}

describe("PercentageSettingsCard (BR11, AC14)", () => {
    test("shows the calculation steps 1–4 in order", () => {
        render(<Harness />);
        const steps = within(screen.getByRole("list", { name: "Alur hitung" })).getAllByRole("listitem");
        expect(steps.map((step) => step.textContent)).toEqual([
            "1Forecast",
            "2+ Safety Stock Toko",
            "3+ Safety Stock Gudang",
            "4− Stok",
        ]);
    });

    test("shows the three groups with the ui.md copy", () => {
        render(<Harness />);
        expect(screen.getByText("Riwayat & Safety Stock FC")).toBeTruthy();
        expect(screen.getByText("Safety Stock Toko")).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Safety Stock Gudang" })).toBeTruthy();
        expect(screen.getByText("Jumlah bulan Sales yang dipakai untuk menghitung Forecast Percentage.")).toBeTruthy();
        expect(screen.getByText("Safety Stock FC = rata-rata Forecast setelah stok di M1–M4 × % Safety per FG.")).toBeTruthy();
        expect(screen.getByText("Makin tinggi target, makin besar buffer. Dihitung dari Sales mingguan tiap toko pada bulan sebelum periode (M−1).")).toBeTruthy();
        expect(screen.getByText("Persentase dari rata-rata Sales.")).toBeTruthy();
        expect(screen.getByText("Rata-rata Sales bulan terakhir sebelum periode (M−1 ke belakang). Bulan tanpa Sales tidak dihitung.")).toBeTruthy();
        expect(screen.getByText("Safety Stock Toko + Gudang ditambahkan ke bulan Forecast Percentage, dari M1 sampai bulan ini.")).toBeTruthy();
        expect(screen.getByText("Top 6 = sampai 6 forecast group dengan Sales tertinggi di M−1 periode yang dibuka. FG lain dan FG tanpa group masuk Lainnya.")).toBeTruthy();
        expect(screen.getByText("Perubahan langsung terlihat di semua periode, termasuk periode final. Data forecast tersimpan tidak berubah.")).toBeTruthy();
    });

    test("shows the Top 6 and Lainnya table; only the Top 6 header uses the highlight token (DS-C09 exception)", () => {
        render(<Harness />);
        const top6 = screen.getByRole("columnheader", { name: "★ Top 6" });
        const others = screen.getByRole("columnheader", { name: "Lainnya" });
        expect(top6.className).toContain("highlight");
        expect(others.className).not.toContain("highlight");
        expect(screen.getByRole("rowheader", { name: /% Safety Gudang/ })).toBeTruthy();
        expect(screen.getByRole("rowheader", { name: /Rata-rata Sales/ })).toBeTruthy();
        expect(screen.getByRole("rowheader", { name: /Bulan penerapan/ })).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "% Safety Gudang Top 6" }).textContent).toContain("30%");
        expect(screen.getByRole("combobox", { name: "% Safety Gudang Lainnya" }).textContent).toContain("20%");
        expect(screen.getByRole("combobox", { name: "Rata-rata Sales Lainnya" }).textContent).toContain("2 bulan");
        expect(screen.getByRole("combobox", { name: "Bulan penerapan Top 6" }).textContent).toContain("6 bulan");
    });

    test("marks M1–M3 of M1–M12 in the Lainnya month bar for n 3, and M1–M6 for Top 6", () => {
        render(<Harness />);
        const others = screen.getByRole("img", { name: "Bulan penerapan Lainnya: M1–M3" });
        const marked = others.querySelectorAll('[data-marked="true"]');
        expect(others.children).toHaveLength(12);
        expect(Array.from(marked).map((month) => month.textContent)).toEqual(["1", "2", "3"]);
        const top6 = screen.getByRole("img", { name: "Bulan penerapan Top 6: M1–M6" });
        expect(top6.querySelectorAll('[data-marked="true"]')).toHaveLength(6);
    });

    test("wraps the month bar into two rows of 6 chips, so the table fits a narrow card", () => {
        render(<Harness />);
        const others = screen.getByRole("img", { name: "Bulan penerapan Lainnya: M1–M3" });
        expect(others.className).toContain("grid-cols-6");
        expect(others.className).not.toContain("grid-cols-12");
        expect(others.className).not.toContain("min-w-48");
    });

    test("the month bar follows the selected application months", async () => {
        render(<Harness />);
        fireEvent.click(screen.getByRole("combobox", { name: "Bulan penerapan Lainnya" }));
        fireEvent.click(await screen.findByRole("option", { name: "5 bulan" }));
        const others = screen.getByRole("img", { name: "Bulan penerapan Lainnya: M1–M5" });
        expect(others.querySelectorAll('[data-marked="true"]')).toHaveLength(5);
    });

    test("offers Nonaktif and 10%–70% for % Safety Gudang and 1–12 bulan for the months", async () => {
        render(<Harness />);
        fireEvent.click(screen.getByRole("combobox", { name: "% Safety Gudang Top 6" }));
        const percentages = await screen.findAllByRole("option");
        expect(percentages.map((option) => option.textContent)).toEqual(["Nonaktif", "10%", "20%", "30%", "40%", "50%", "60%", "70%"]);
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        await waitFor(() => expect(screen.queryAllByRole("option")).toHaveLength(0));
        fireEvent.click(screen.getByRole("combobox", { name: "Rata-rata Sales Top 6" }));
        await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(12));
        expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(
            Array.from({ length: 12 }, (_, index) => `${index + 1} bulan`),
        );
    });

    test("computes the example from the Top 6 values: 1.000 × p", async () => {
        render(<Harness />);
        expect(screen.getByText("Contoh Top 6: rata-rata Sales 1.000 × 30% = Gudang 300. Toko + Gudang ditambahkan ke bulan Percentage M1–M6.")).toBeTruthy();
        fireEvent.click(screen.getByRole("combobox", { name: "% Safety Gudang Top 6" }));
        fireEvent.click(await screen.findByRole("option", { name: "70%" }));
        expect(screen.getByText("Contoh Top 6: rata-rata Sales 1.000 × 70% = Gudang 700. Toko + Gudang ditambahkan ke bulan Percentage M1–M6.")).toBeTruthy();
    });

    test("saves the edited scope values under warehouse_safety", async () => {
        const onSubmit = vi.fn();
        render(<Harness onSubmit={onSubmit} />);
        fireEvent.click(screen.getByRole("combobox", { name: "% Safety Gudang Lainnya" }));
        fireEvent.click(await screen.findByRole("option", { name: "30%" }));
        fireEvent.click(screen.getByRole("button", { name: "Kirim" }));
        await waitFor(() => expect(onSubmit).toHaveBeenCalled());
        expect(onSubmit.mock.calls[0]?.[0].warehouse_safety).toEqual({
            top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
            others: { percentage: 30, sales_window_months: 2, application_months: 3 },
        });
    });

    test("without forecast:settings shows every value as plain text, with no select (DS-O03)", () => {
        render(<Harness canWrite={false} />);
        expect(screen.queryAllByRole("combobox")).toHaveLength(0);
        const table = screen.getByRole("table");
        const cells = within(table).getAllByRole("cell").map((cell) => cell.textContent ?? "");
        expect(cells.some((text) => text === "30%")).toBe(true);
        expect(cells.some((text) => text === "20%")).toBe(true);
        expect(cells.some((text) => text === "2 bulan")).toBe(true);
        expect(cells.some((text) => text.startsWith("6 bulan"))).toBe(true);
        expect(screen.getByText("80% (Z 0,8416)")).toBeTruthy();
        expect(screen.getByRole("img", { name: "Bulan penerapan Lainnya: M1–M3" })).toBeTruthy();
    });

    test("the safety-window variant shows only Rata-rata Safety Stock FC with the AVG_SALES copy", () => {
        render(<Harness variant="safety-window" />);
        expect(screen.getByRole("combobox", { name: "Rata-rata Safety Stock FC" })).toBeTruthy();
        expect(screen.getByText("Bulan rata-rata pemakaian untuk Safety Stock RM dan Resep BOM saat FG Forecast nonaktif.")).toBeTruthy();
        expect(screen.queryByRole("table")).toBeNull();
        expect(screen.queryByRole("list", { name: "Alur hitung" })).toBeNull();
        expect(screen.queryByRole("combobox", { name: "Riwayat penjualan" })).toBeNull();
        expect(screen.queryByRole("combobox", { name: "Target layanan" })).toBeNull();
    });
});
