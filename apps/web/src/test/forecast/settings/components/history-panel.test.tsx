/** @vitest-environment jsdom */
import { render, screen, fireEvent } from "@testing-library/react";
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
        setStartDate: vi.fn(),
        setEndDate: vi.fn(),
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
        },
        after: {
            kind: "SETTINGS",
            forecast_method: "MODEL",
            use_lead_time: true,
            sales_history_months: 6,
            safety_window_months: 4,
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
                    role: "ANCHOR",
                    mirror_source_fg_slug: null,
                    reference_distribution_percentage: 100,
                    distribution_percentage: 100,
                },
            ],
        },
        group_id: "g-1",
        actor_email: "planner@flamboyan.test",
        reason: "Inisialisasi grup",
        created_at: new Date("2026-07-29T02:00:00.000Z"),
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
        fireEvent.click(screen.getByText("admin@flamboyan.test"));
        expect(screen.getByText("Sebelum")).toBeTruthy();
        expect(screen.getByText("Sesudah")).toBeTruthy();
        expect(screen.getByText("Nonaktif")).toBeTruthy();
        expect(screen.getByText("Aktif")).toBeTruthy();
        expect(screen.getByText("6 bulan")).toBeTruthy();
    });

    test("collapses the expanded row on a second click", () => {
        render(<HistoryPanel />);
        const actor = screen.getByText("admin@flamboyan.test");
        fireEvent.click(actor);
        expect(screen.getByText("Sebelum")).toBeTruthy();
        fireEvent.click(actor);
        expect(screen.queryByText("Sebelum")).toBeNull();
    });

    test("renders filter controls", () => {
        render(<HistoryPanel />);
        expect(screen.getByText("Entitas")).toBeTruthy();
        expect(screen.getByText("Aksi")).toBeTruthy();
        expect(screen.getByText("Aktor")).toBeTruthy();
        expect(screen.getByText("Dari")).toBeTruthy();
        expect(screen.getByText("Sampai")).toBeTruthy();
    });

    test("debounced actor input calls setActor", () => {
        render(<HistoryPanel />);
        const actorInput = screen.getByPlaceholderText("Cari email...");
        fireEvent.change(actorInput, { target: { value: "admin" } });
        expect(tableStateMock.value.setActor).toHaveBeenCalledWith("admin");
    });

    test("date inputs call their setters", () => {
        const { container } = render(<HistoryPanel />);
        const dateInputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="date"]'));
        expect(dateInputs.length).toBe(2);
        fireEvent.change(dateInputs[0]!, { target: { value: "2026-07-01" } });
        expect(tableStateMock.value.setStartDate).toHaveBeenCalledWith("2026-07-01");
        fireEvent.change(dateInputs[1]!, { target: { value: "2026-07-31" } });
        expect(tableStateMock.value.setEndDate).toHaveBeenCalledWith("2026-07-31");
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
});
