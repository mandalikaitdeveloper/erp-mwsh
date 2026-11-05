/** @vitest-environment jsdom */
import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";

const mocks = {
    navigate: vi.fn(),
    search: {} as Record<string, unknown>,
    permissions: new Set<string>(["forecast:read"]),
    engine: "MODEL" as "MODEL" | "PERCENTAGE",
    fgForecastActive: true,
};

vi.mock("@tanstack/react-router", () => ({
    useNavigate: () => mocks.navigate,
    useSearch: () => mocks.search,
}));

vi.mock("@/components/providers/page-title", () => ({ usePageTitle: vi.fn() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (permission: string) => mocks.permissions.has(permission),
        hasAny: (permissions: string[]) => permissions.some((p) => mocks.permissions.has(p)),
        hasAll: (permissions: string[]) => permissions.every((p) => mocks.permissions.has(p)),
    }),
}));

vi.mock("@/features/forecast/settings/use.settings", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/features/forecast/settings/use.settings")>();
    return {
        ...actual,
        useGlobalSettings: () => ({
            data: { forecast_method: mocks.engine, fg_forecast_active: mocks.fgForecastActive },
        }),
    };
});

vi.mock("@/features/forecast/settings/components/global-settings-panel", () => ({
    GlobalSettingsPanel: () => <div>MockGlobalPanel</div>,
}));
vi.mock("@/features/forecast/settings/components/group-workspace", () => ({
    GroupWorkspace: () => <div>MockGroupPanel</div>,
}));
vi.mock("@/features/forecast/settings/components/percentage-grid", () => ({
    PercentageGrid: () => <div>MockGrowthPanel</div>,
}));
vi.mock("@/features/forecast/settings/components/history-panel", () => ({
    HistoryPanel: () => <div>MockHistoryPanel</div>,
}));
vi.mock("@/features/forecast/settings/components/anchor-group-section", () => ({
    AnchorGroupSection: () => <div>MockAnchorSection</div>,
}));
vi.mock("@/features/forecast/settings/components/buffer-section", () => ({
    BufferSection: () => <div>MockBufferSection</div>,
}));

import { ForecastSettingsPage } from "@/features/forecast/settings/components/settings-page";

describe("ForecastSettingsPage workspace", () => {
    beforeEach(() => {
        mocks.navigate.mockClear();
        mocks.search = {};
        mocks.engine = "MODEL";
        mocks.fgForecastActive = true;
    });

    test("renders heading and hides FG Grouping/Growth Bulanan while engine is MODEL", () => {
        render(<ForecastSettingsPage />);
        expect(screen.getByText("Pengaturan Forecast")).toBeTruthy();
        expect(screen.getByText("Global & Engine")).toBeTruthy();
        expect(screen.getByText("Audit History")).toBeTruthy();
        expect(screen.queryByText("FG Grouping")).toBeNull();
        expect(screen.queryByText("Growth Bulanan")).toBeNull();
    });

    test("shows FG Grouping and Growth Bulanan in the sidebar once engine is PERCENTAGE", () => {
        mocks.engine = "PERCENTAGE";
        render(<ForecastSettingsPage />);
        expect(screen.getByText("FG Grouping")).toBeTruthy();
        expect(screen.getByText("Growth Bulanan")).toBeTruthy();
    });

    test("defaults to the global panel without a section param", () => {
        render(<ForecastSettingsPage />);
        expect(screen.getByText("MockGlobalPanel")).toBeTruthy();
        expect(screen.queryByText("MockGroupPanel")).toBeNull();
    });

    test("renders the group workspace for section=groups when engine is PERCENTAGE", () => {
        mocks.engine = "PERCENTAGE";
        mocks.search = { section: "groups" };
        render(<ForecastSettingsPage />);
        expect(screen.getByText("MockGroupPanel")).toBeTruthy();
    });

    test("renders the growth grid for section=growth when engine is PERCENTAGE", () => {
        mocks.engine = "PERCENTAGE";
        mocks.search = { section: "growth" };
        render(<ForecastSettingsPage />);
        expect(screen.getByText("MockGrowthPanel")).toBeTruthy();
    });

    test("hides group/growth content for section=groups while engine is MODEL", () => {
        mocks.search = { section: "groups" };
        render(<ForecastSettingsPage />);
        expect(screen.queryByText("MockGroupPanel")).toBeNull();
    });

    test("renders the audit panel for section=history", () => {
        mocks.search = { section: "history" };
        render(<ForecastSettingsPage />);
        expect(screen.getByText("MockHistoryPanel")).toBeTruthy();
    });

    test("falls back to the global panel for an invalid section", () => {
        mocks.search = { section: "bogus" };
        render(<ForecastSettingsPage />);
        expect(screen.getByText("MockGlobalPanel")).toBeTruthy();
    });

    test("renders the anchor section for section=anchor when engine is MODEL", () => {
        mocks.engine = "MODEL";
        mocks.search = { section: "anchor" };
        render(<ForecastSettingsPage />);
        expect(screen.getByText("MockAnchorSection")).toBeTruthy();
    });

    test("renders the anchor section for section=anchor when engine is PERCENTAGE", () => {
        mocks.engine = "PERCENTAGE";
        mocks.search = { section: "anchor" };
        render(<ForecastSettingsPage />);
        expect(screen.getByText("MockAnchorSection")).toBeTruthy();
    });

    test("shows Grup Anchor in the sidebar for both MODEL and PERCENTAGE", () => {
        mocks.engine = "MODEL";
        const { unmount } = render(<ForecastSettingsPage />);
        expect(screen.getByText("Grup Anchor")).toBeTruthy();
        unmount();

        mocks.engine = "PERCENTAGE";
        render(<ForecastSettingsPage />);
        expect(screen.getByText("Grup Anchor")).toBeTruthy();
    });

    test("hides Buffer RM in the sidebar while FG Forecast is active, for both engines", () => {
        const { unmount } = render(<ForecastSettingsPage />);
        expect(screen.queryByText("Buffer RM")).toBeNull();
        unmount();

        mocks.engine = "PERCENTAGE";
        render(<ForecastSettingsPage />);
        expect(screen.queryByText("Buffer RM")).toBeNull();
    });

    test("shows Buffer RM and renders the buffer section while FG Forecast is inactive", () => {
        mocks.fgForecastActive = false;
        mocks.search = { section: "buffer" };
        render(<ForecastSettingsPage />);
        expect(screen.getByText("Buffer RM")).toBeTruthy();
        expect(screen.getByText("MockBufferSection")).toBeTruthy();
    });

    test("falls back to the global panel for section=buffer while FG Forecast is active", () => {
        mocks.search = { section: "buffer" };
        render(<ForecastSettingsPage />);
        expect(screen.queryByText("MockBufferSection")).toBeNull();
        expect(screen.getByText("MockGlobalPanel")).toBeTruthy();
    });

    test("navigates with the new section when a sidebar item is clicked", () => {
        mocks.engine = "PERCENTAGE";
        render(<ForecastSettingsPage />);
        fireEvent.click(screen.getByText("FG Grouping"));
        expect(mocks.navigate).toHaveBeenCalledTimes(1);
        const options = mocks.navigate.mock.calls[0]?.[0] as {
            search?: (prev: Record<string, unknown>) => Record<string, unknown>;
        };
        const next = options.search?.({ section: "global" });
        expect(next?.section).toBe("groups");
    });
});
