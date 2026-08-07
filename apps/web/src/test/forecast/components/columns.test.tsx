/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SkuCell, getForecastColumns } from "@/features/forecast/components/columns";
import type { ResponseForecastDTO } from "@erp/shared/forecast/forecast.schema";

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => permissionState.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => permissionState.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => permissionState.permissions.has(p)),
    }),
}));

const ACTIF_COLUMN_IDS = [
    "fg_code",
    "fg_name",
    "sales-history",
    "forecast-values",
    "add_ss_ratio",
    "total_forecast",
    "safety_stock",
    "total_demand",
    "current_stock",
    "need_produce",
    "actions",
];

function mockRow(overrides: Partial<ResponseForecastDTO> = {}): ResponseForecastDTO {
    return {
        fg_slug: "fg-1",
        fg_code: "FG001",
        fg_name: "Parfum A",
        z_value: 1.65,
        lead_time: 30,
        current_stock: 10,
        need_produce: 5,
        total_forecast: 120,
        safety_stock: 15,
        total_demand: 135,
        add_ss_ratio: 3,
        sales_history: [
            { month: 10, year: 2025, actual_sales: 80 },
            { month: 11, year: 2025, actual_sales: 90 },
            { month: 12, year: 2025, actual_sales: 100 },
        ],
        monthly_data: [],
        safety_stock_summary: {
            safety_stock_quantity: 15,
            safety_stock_ratio: 15,
            mean_absolute_error: 5,
            last_updated: new Date("2026-01-01"),
        },
        ...overrides,
    };
}

function wrapper({ children }: { children: ReactNode }) {
    return <div>{children}</div>;
}

describe("getForecastColumns", () => {
    const handlers = {
        onEditSafetyRatio: vi.fn(),
        onRunRow: vi.fn(),
        onResetRow: vi.fn(),
    };

    it("returns 3 columns when fgForecastActive is false", () => {
        const columns = getForecastColumns({
            periods: [{ month: 1, year: 2026 }],
            fgForecastActive: false,
            ...handlers,
        });

        expect(columns.map((c) => c.id)).toEqual(["fg_code", "fg_name", "sales-history"]);
    });

    it("returns 11 columns when fgForecastActive is true", () => {
        const columns = getForecastColumns({
            periods: [{ month: 1, year: 2026 }],
            fgForecastActive: true,
            ...handlers,
        });

        expect(columns).toHaveLength(ACTIF_COLUMN_IDS.length);
        expect(columns.map((c) => c.id)).toEqual(ACTIF_COLUMN_IDS);
    });

    it("defaults to the full column set when fgForecastActive is omitted", () => {
        const columns = getForecastColumns({
            periods: [{ month: 1, year: 2026 }],
            ...handlers,
        });

        expect(columns.map((c) => c.id)).toEqual(ACTIF_COLUMN_IDS);
    });
});

describe("SkuCell", () => {
    const row = mockRow();

    it("renders the Run icon when fgForecastActive is true and user has the run permission", () => {
        permissionState.permissions = new Set(["forecast:run"]);

        render(<SkuCell row={row} onRun={vi.fn()} fgForecastActive />, { wrapper });

        expect(screen.getByRole("button")).toBeTruthy();
        expect(screen.getByText("FG001")).toBeTruthy();
    });

    it("hides the Run icon when fgForecastActive is false regardless of permission", () => {
        permissionState.permissions = new Set(["forecast:run"]);

        render(<SkuCell row={row} onRun={vi.fn()} fgForecastActive={false} />, { wrapper });

        expect(screen.queryByRole("button")).toBeNull();
        expect(screen.getByText("FG001")).toBeTruthy();
    });
});