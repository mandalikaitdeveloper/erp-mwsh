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

const snapshot = (members: ReturnType<typeof member>[]): ForecastConfigSnapshotDTO => ({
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
