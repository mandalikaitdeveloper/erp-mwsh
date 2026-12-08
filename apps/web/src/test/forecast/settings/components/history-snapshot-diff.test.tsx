/** @vitest-environment jsdom */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { SnapshotDiff } from "@/features/forecast/settings/components/history-snapshot-diff";
import type { ForecastConfigSnapshotDTO } from "@erp/shared/forecast/settings/history.schema";

const member = (fgSlug: string, fgCode?: string, fgName?: string, edar = 10) => ({
    fg_slug: fgSlug,
    ...(fgCode ? { fg_code: fgCode } : {}),
    ...(fgName ? { fg_name: fgName } : {}),
    role: "SINGLE" as const,
    reference_distribution_percentage: 10,
    distribution_percentage: edar,
    safety_percentage: 5,
});

const itemMember = (itemId: string, sku: string, name: string, edar = 10) => ({
    item_id: itemId,
    sku,
    name,
    role: "SINGLE" as const,
    reference_distribution_percentage: 10,
    distribution_percentage: edar,
    safety_percentage: 5,
});

const snapshot = (members: (ReturnType<typeof member> | ReturnType<typeof itemMember>)[]): ForecastConfigSnapshotDTO => ({
    kind: "GROUP",
    name: "G1",
    version: 1,
    members,
});

describe("SnapshotDiff", () => {
    test("matches duplicate display names by fg_slug without collapsing rows", () => {
        render(<SnapshotDiff before={snapshot([
            member("fg-a", "A", "Nama Sama", 10),
            member("fg-b", "B", "Nama Sama", 20),
        ])} after={snapshot([
            member("fg-a", "A", "Nama Sama", 15),
            member("fg-b", "B", "Nama Sama", 25),
        ])} />);
        expect(screen.getByText("15%")).toBeTruthy();
        expect(screen.getByText("25%")).toBeTruthy();
        expect(screen.getAllByText(/Nama Sama · EDAR/)).toHaveLength(2);
    });

    test("labels a new snapshot member by SKU and name and matches it by item_id (AC8)", () => {
        const idA = "11111111-1111-4111-8111-111111111111";
        const idB = "22222222-2222-4222-8222-222222222222";
        render(<SnapshotDiff before={snapshot([
            itemMember(idA, "SKU-A", "Nama Sama", 10),
            itemMember(idB, "SKU-B", "Nama Sama", 20),
        ])} after={snapshot([
            itemMember(idA, "SKU-A", "Nama Sama", 15),
            itemMember(idB, "SKU-B", "Nama Sama", 25),
        ])} />);
        expect(screen.getByText("SKU-A - Nama Sama · EDAR")).toBeTruthy();
        expect(screen.getByText("SKU-B - Nama Sama · EDAR")).toBeTruthy();
        expect(screen.getByText("15%")).toBeTruthy();
        expect(screen.getByText("25%")).toBeTruthy();
        expect(screen.queryByText(idA)).toBeNull();
    });

    test("shows an old snapshot by its FG code and a new one by its SKU (AC10)", () => {
        const { unmount } = render(<SnapshotDiff before={null} after={snapshot([member("parfum-100", "FG100", "Parfum 100ml")])} />);
        expect(screen.getByText("FG100 - Parfum 100ml · EDAR")).toBeTruthy();
        unmount();
        render(<SnapshotDiff before={null} after={snapshot([itemMember("11111111-1111-4111-8111-111111111111", "SKU-100", "Parfum 100ml")])} />);
        expect(screen.getByText("SKU-100 - Parfum 100ml · EDAR")).toBeTruthy();
    });

    test("keeps two legacy members distinguishable without using raw slug as the primary label", () => {
        render(<SnapshotDiff before={null} after={snapshot([
            member("legacy-alpha"),
            member("legacy-beta"),
        ])} />);
        const labels = screen.getAllByText(/Finish Good \(legacy\) .* · EDAR/);
        expect(labels).toHaveLength(2);
        expect(labels[0]?.textContent).not.toBe(labels[1]?.textContent);
        expect(screen.queryByText(/^legacy-alpha · EDAR$/)).toBeNull();
    });
});

describe("SnapshotDiff — SETTINGS kind", () => {
    test("shows fg_forecast_active, auto_selection_metric, and auto_mape_threshold before/after", () => {
        const before: ForecastConfigSnapshotDTO = {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: true,
            sales_history_months: 3,
            safety_window_months: 4,
            fg_forecast_active: true,
            outlet_service_level: 80,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        };
        const after: ForecastConfigSnapshotDTO = {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: true,
            sales_history_months: 3,
            safety_window_months: 4,
            fg_forecast_active: false,
            outlet_service_level: 80,
            auto_selection_metric: "MAPE",
            auto_mape_threshold: 15.5,
        };
        render(<SnapshotDiff before={before} after={after} />);
        expect(screen.getByText("FG Forecast")).toBeTruthy();
        expect(screen.getByText("Nonaktif")).toBeTruthy();
        expect(screen.getByText("Metrik Pemilihan Model")).toBeTruthy();
        expect(screen.getByText("MAPE")).toBeTruthy();
        expect(screen.getByText("Batas Ambang MAPE")).toBeTruthy();
        expect(screen.getByText("15.5%")).toBeTruthy();
    });
});

describe("SnapshotDiff — Margin Ganti Model (AC26)", () => {
    const settings = (margin?: number): ForecastConfigSnapshotDTO => ({
        kind: "SETTINGS",
        forecast_method: "MODEL",
        use_lead_time: true,
        sales_history_months: 3,
        safety_window_months: 4,
        fg_forecast_active: false,
        outlet_service_level: 80,
        auto_selection_metric: "MAPE",
        auto_mape_threshold: null,
        ...(margin === undefined ? {} : { auto_switch_margin: margin }),
    });

    const marginRow = () => screen.getByText("Margin Ganti Model").closest("tr") as HTMLElement;

    test("shows 2 → 3 when the margin changed", () => {
        render(<SnapshotDiff before={settings(2)} after={settings(3)} />);
        const cells = within(marginRow()).getAllByRole("cell");
        expect(cells[1]?.textContent).toBe("2");
        expect(cells[2]?.textContent).toBe("3");
    });

    test("shows the placeholder for a snapshot written before the field", () => {
        render(<SnapshotDiff before={settings()} after={settings(3)} />);
        const cells = within(marginRow()).getAllByRole("cell");
        expect(cells[1]?.textContent).toBe("—");
        expect(cells[2]?.textContent).toBe("3");
    });
});

describe("SnapshotDiff — Safety Stock Gudang per scope (BR14, AC25)", () => {
    const base = {
        kind: "SETTINGS" as const,
        forecast_method: "PERCENTAGE" as const,
        use_lead_time: false,
        sales_history_months: 3,
        safety_window_months: 4,
        fg_forecast_active: true,
        outlet_service_level: 80,
        auto_selection_metric: "MAE" as const,
        auto_mape_threshold: null,
    };
    const scopes = (othersPercentage: number) => ({
        top6: { percentage: 30, sales_window_months: 3, application_months: 6 },
        others: { percentage: othersPercentage, sales_window_months: 2, application_months: 3 },
    });
    const cellsOf = (label: string) => within(screen.getByText(label).closest("tr") as HTMLElement).getAllByRole("cell").map((cell) => cell.textContent);

    test("a legacy row with only the old key shows Safety Stock Gudang (lama): 20% → 30%", () => {
        render(<SnapshotDiff
            before={{ ...base, warehouse_safety_stock_percentage: 20 }}
            after={{ ...base, warehouse_safety_stock_percentage: 30 }}
        />);
        expect(cellsOf("Safety Stock Gudang (lama)")).toEqual(["Safety Stock Gudang (lama)", "20%", "30%"]);
        expect(screen.queryByText(/% Safety Gudang Top 6/)).toBeNull();
    });

    test("a legacy row without the old key reads as 0% (Nonaktif)", () => {
        render(<SnapshotDiff before={base} after={{ ...base, warehouse_safety_stock_percentage: 10 }} />);
        expect(cellsOf("Safety Stock Gudang (lama)")).toEqual(["Safety Stock Gudang (lama)", "0% (Nonaktif)", "10%"]);
    });

    test("a new row shows the six scope values; Lainnya p 20 → 30", () => {
        render(<SnapshotDiff
            before={{ ...base, warehouse_safety_stock_percentage: 20, warehouse_safety: scopes(20) }}
            after={{ ...base, warehouse_safety_stock_percentage: 30, warehouse_safety: scopes(30) }}
        />);
        expect(cellsOf("% Safety Gudang Lainnya")).toEqual(["% Safety Gudang Lainnya", "20%", "30%"]);
        expect(cellsOf("% Safety Gudang Top 6")).toEqual(["% Safety Gudang Top 6", "30%", "30%"]);
        expect(cellsOf("Rata-rata Sales Top 6")).toEqual(["Rata-rata Sales Top 6", "3 bulan", "3 bulan"]);
        expect(cellsOf("Bulan penerapan Top 6")).toEqual(["Bulan penerapan Top 6", "6 bulan", "6 bulan"]);
        expect(cellsOf("Rata-rata Sales Lainnya")).toEqual(["Rata-rata Sales Lainnya", "2 bulan", "2 bulan"]);
        expect(cellsOf("Bulan penerapan Lainnya")).toEqual(["Bulan penerapan Lainnya", "3 bulan", "3 bulan"]);
        expect(screen.queryByText("Safety Stock Gudang (lama)")).toBeNull();
    });

    test("a new row shows a scope percentage of 0 as 0% (Nonaktif)", () => {
        render(<SnapshotDiff before={null} after={{ ...base, warehouse_safety: scopes(0) }} />);
        expect(cellsOf("% Safety Gudang Lainnya")).toEqual(["% Safety Gudang Lainnya", "—", "0% (Nonaktif)"]);
    });
});
