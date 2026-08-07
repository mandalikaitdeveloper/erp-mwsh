/** @vitest-environment jsdom */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, expect, test, vi, beforeEach } from "vitest";
import type { ResponseForecastHistoryDTO } from "@erp/shared/forecast/settings/history.schema";

const historyQueryMock = vi.hoisted(() => ({ value: null as unknown }));
const tableStateMock = vi.hoisted(() => ({
    value: {
        queryParams: { page: 1, take: 25 },
        actor: "",
        setActor: vi.fn(),
        setEntityType: vi.fn(),
        setAction: vi.fn(),
        setDateRange: vi.fn(),
        resetFilters: vi.fn(),
        hasFilters: false,
        setPage: vi.fn(),
        setPageSize: vi.fn(),
    },
}));

vi.mock("@/features/forecast/settings/use.settings", () => ({
    useHistoryQuery: () => historyQueryMock.value,
    useHistoryTableState: () => tableStateMock.value,
}));

const permissionState = vi.hoisted(() => ({ permissions: new Set<string>() }));

vi.mock("@/features/auth/use.permissions", () => ({
    usePermissions: () => ({
        has: (perm: string) => permissionState.permissions.has(perm),
        hasAny: (perms: string[]) => perms.some((p) => permissionState.permissions.has(p)),
        hasAll: (perms: string[]) => perms.every((p) => permissionState.permissions.has(p)),
    }),
}));

vi.mock("@/features/forecast/settings/components/clear-history-dialog", () => ({
    ClearHistoryDialog: ({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) =>
        open ? (
            <div data-testid="clear-history-dialog">
                <button onClick={() => onOpenChange(false)}>close-dialog</button>
            </div>
        ) : null,
}));

import { HistoryPanel } from "@/features/forecast/settings/components/history-panel";

const fixtures: ResponseForecastHistoryDTO[] = [
    {
        id: 1,
        entity_type: "SETTINGS",
        entity_id: "1",
        action: "UPDATE",
        before: {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: false,
            sales_history_months: 3,
            safety_window_months: 4,
            fg_forecast_active: true,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        },
        after: {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: true,
            sales_history_months: 6,
            safety_window_months: 4,
            fg_forecast_active: true,
            auto_selection_metric: "MAE",
            auto_mape_threshold: null,
        },
        group_id: null,
        actor_email: "admin@flamboyan.test",
        reason: null,
        created_at: new Date("2026-07-30T02:00:00.000Z"),
    },
    {
        id: 2,
        entity_type: "GROUP",
        entity_id: "g-1",
        action: "CREATE",
        before: null,
        after: {
            kind: "GROUP",
            name: "Parfum 100ml",
            is_others: false,
            version: 1,
            members: [
                {
                    fg_slug: "parfum-100",
                    fg_code: "FG100",
                    fg_name: "Parfum 100ml",
                    role: "ANCHOR",
                    mirror_source_fg_slug: null,
                    reference_distribution_percentage: 100,
                    distribution_percentage: 100,
                    safety_percentage: 20,
                },
            ],
        },
        group_id: "g-1",
        actor_email: "planner@flamboyan.test",
        reason: "Inisialisasi grup",
        created_at: new Date("2026-07-29T02:00:00.000Z"),
    },
    {
        id: 3,
        entity_type: "GROUP",
        entity_id: "g-2",
        action: "UPDATE",
        before: {
            kind: "GROUP",
            name: "Parfum 100ml",
            is_others: false,
            version: 1,
            members: [
                {
                    fg_slug: "parfum-100",
                    fg_code: "FG100",
                    fg_name: "Parfum 100ml",
                    role: "ANCHOR",
                    mirror_source_fg_slug: null,
                    reference_distribution_percentage: 50,
                    distribution_percentage: 50,
                    safety_percentage: 20,
                },
            ],
        },
        after: {
            kind: "GROUP",
            name: "Parfum 100ml",
            is_others: false,
            version: 2,
            members: [
                {
                    fg_slug: "parfum-100",
                    fg_code: "FG100",
                    fg_name: "Parfum 100ml",
                    role: "MIRROR",
                    mirror_source_fg_slug: "parfum-hampers",
                    reference_distribution_percentage: 60,
                    distribution_percentage: 75,
                    safety_percentage: 20,
                },
            ],
        },
        group_id: "g-2",
        actor_email: "planner@flamboyan.test",
        reason: null,
        created_at: new Date("2026-07-28T02:00:00.000Z"),
    },
];

function queryResult(items: ResponseForecastHistoryDTO[]) {
    return {
        data: items,
        meta: { items, total: items.length, page: 1, take: 25, query: {} },
        isLoading: false,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
    };
}

describe("HistoryPanel", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        permissionState.permissions = new Set();
        historyQueryMock.value = queryResult(fixtures);
        tableStateMock.value = {
            ...tableStateMock.value,
            hasFilters: false,
            actor: "",
        };
    });

    test("renders history rows with entity, action, actor, and nullable reason", () => {
        render(<HistoryPanel />);
        expect(screen.getAllByText("SETTINGS").length).toBeGreaterThan(0);
        expect(screen.getAllByText("UPDATE").length).toBeGreaterThan(0);
        expect(screen.getByText("admin@flamboyan.test")).toBeTruthy();
        expect(screen.getByText("Inisialisasi grup")).toBeTruthy();
        expect(screen.getAllByText("Tanpa alasan").length).toBeGreaterThan(0);
    });

    test("expands a row and shows a readable before/after diff", () => {
        render(<HistoryPanel />);
        fireEvent.click(screen.getAllByRole("button", { name: /perluas detail/i })[0]!);
        expect(screen.getByText("Sebelum")).toBeTruthy();
        expect(screen.getByText("Sesudah")).toBeTruthy();
        expect(screen.getByText("Nonaktif")).toBeTruthy();
        expect(screen.getAllByText("Aktif").length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText("6 bulan")).toBeTruthy();
    });

    test("collapses the expanded row on a second click", () => {
        render(<HistoryPanel />);
        const toggle = screen.getAllByRole("button", { name: /perluas detail/i })[0]!;
        fireEvent.click(toggle);
        expect(screen.getByText("Sebelum")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /ciutkan detail/i }));
        expect(screen.queryByText("Sebelum")).toBeNull();
    });

    test("expands a GROUP update and shows per-member role, mirror, ACUAN, and EDAR changes", () => {
        render(<HistoryPanel />);
        // Third row (index 2) is the GROUP UPDATE fixture where only member fields change.
        fireEvent.click(screen.getAllByRole("button", { name: /perluas detail/i })[2]!);
        // Field labels for the changed member are present.
        expect(screen.getByText(/FG100 - Parfum 100ml · EDAR/i)).toBeTruthy();
        expect(screen.getByText(/FG100 - Parfum 100ml · ACUAN/i)).toBeTruthy();
        expect(screen.getByText(/FG100 - Parfum 100ml · Peran/i)).toBeTruthy();
        expect(screen.getByText(/FG100 - Parfum 100ml · Sumber Mirror/i)).toBeTruthy();
        expect(screen.queryByText(/parfum-100 · EDAR/i)).toBeNull();
        // EDAR 50 -> 75 is visible on both sides even though the slug list is unchanged.
        expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
        expect(screen.getByText("75%")).toBeTruthy();
        // Role and mirror source changes surface.
        expect(screen.getByText("ANCHOR")).toBeTruthy();
        expect(screen.getByText("MIRROR")).toBeTruthy();
        expect(screen.queryByText("parfum-hampers")).toBeNull();
    });

    test("renders filter controls", () => {
        render(<HistoryPanel />);
        expect(screen.getByText("Entitas")).toBeTruthy();
        expect(screen.getByText("Aksi")).toBeTruthy();
        expect(screen.getByText("Aktor")).toBeTruthy();
        expect(screen.getByText("Periode")).toBeTruthy();
        expect(screen.getByRole("textbox", { name: "Aktor" })).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Entitas" })).toBeTruthy();
        expect(screen.getByRole("combobox", { name: "Aksi" })).toBeTruthy();
    });

    test("debounced actor input calls setActor", () => {
        render(<HistoryPanel />);
        const actorInput = screen.getByPlaceholderText("Cari email...");
        fireEvent.change(actorInput, { target: { value: "admin" } });
        expect(tableStateMock.value.setActor).toHaveBeenCalledWith("admin");
    });

    test("range picker opens a single calendar and calls setDateRange with from/to", async () => {
        const { container } = render(<HistoryPanel />);
        const rangeTrigger = Array.from(
            container.querySelectorAll<HTMLButtonElement>("button"),
        ).find((button) => button.textContent?.includes("Pilih rentang tanggal"));
        expect(rangeTrigger).toBeTruthy();

        fireEvent.click(rangeTrigger!);
        await waitFor(() => {
            expect(
                document.querySelectorAll<HTMLButtonElement>("button[data-day]").length,
            ).toBeGreaterThan(1);
        });

        const dayButtons = Array.from(
            document.querySelectorAll<HTMLButtonElement>("button[data-day]"),
        );
        fireEvent.click(dayButtons[0]!);
        fireEvent.click(dayButtons[1]!);

        expect(tableStateMock.value.setDateRange).toHaveBeenCalledWith(
            expect.objectContaining({
                from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
                to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
            }),
        );
    });

    test("shows the reset button only when filters are active", () => {
        tableStateMock.value = { ...tableStateMock.value, hasFilters: true };
        render(<HistoryPanel />);
        const reset = screen.getByRole("button", { name: /reset filter/i });
        fireEvent.click(reset);
        expect(tableStateMock.value.resetFilters).toHaveBeenCalled();
    });

    test("renders pagination when rows exist", () => {
        render(<HistoryPanel />);
        expect(screen.getByText(/Menampilkan/)).toBeTruthy();
    });

    test("shows an empty state when there are no rows", () => {
        historyQueryMock.value = queryResult([]);
        render(<HistoryPanel />);
        expect(screen.getByText("Belum ada riwayat konfigurasi.")).toBeTruthy();
    });

    test("shows an error state when the query fails", () => {
        historyQueryMock.value = { ...queryResult([]), isError: true };
        render(<HistoryPanel />);
        expect(screen.getByText("Riwayat konfigurasi gagal dimuat.")).toBeTruthy();
    });

    test("shows a panel-level skeleton during the initial load", () => {
        historyQueryMock.value = { ...queryResult([]), isLoading: true };
        const { container } = render(<HistoryPanel />);
        expect(container.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0);
    });

    test("error state does not expose a retry action", () => {
        const refetch = vi.fn();
        historyQueryMock.value = { ...queryResult([]), isError: true, refetch };
        render(<HistoryPanel />);
        expect(screen.queryByRole("button", { name: /coba lagi/i })).toBeNull();
        expect(refetch).not.toHaveBeenCalled();
    });

    test("hides the Clear History trigger without the permission", () => {
        render(<HistoryPanel />);
        expect(screen.queryByRole("button", { name: /bersihkan riwayat/i })).toBeNull();
    });

    test("shows the Clear History trigger with forecast:history-clear and opens the dialog", () => {
        permissionState.permissions.add("forecast:history-clear");
        render(<HistoryPanel />);
        const trigger = screen.getByRole("button", { name: /bersihkan riwayat/i });
        fireEvent.click(trigger);
        expect(screen.getByTestId("clear-history-dialog")).toBeTruthy();
    });
});
