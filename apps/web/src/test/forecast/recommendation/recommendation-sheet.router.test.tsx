// @vitest-environment jsdom
// T61 r4 (R4-F4, DS-G04, FQ02), changed by T61 r5 (R5-F4): the Sheet mounted on the PRODUCTION Forecast RM route (validateSearch, loader,
// beforeLoad, component) in a memory router, with the real Link. "Buka" goes to another group or period of the same route; the host
// stays mounted, so the Sheet must close itself. Only the table of the page (ForecastRmList) and the services are replaced.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter, type AnyRoute } from "@tanstack/react-router";
import { ResponseRecommendationUnitsSchema } from "@erp/shared/forecast/recommendation/recommendation.schema";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();
Element.prototype.hasPointerCapture = vi.fn(() => false);

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: api.apiFetch }));
vi.mock("@/features/auth/use.permissions", () => {
    const keys = new Set(["forecast:rm:read", "forecast:rm:approve"]);
    const has = (key: string) => keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (list: string[]) => list.some(has), hasAll: (list: string[]) => list.every(has) }) };
});

// The services that the loader and the page read: the same mocks as `forecast-route-loader.test.ts`.
const settingsServiceMock = vi.hoisted(() => ({ getGlobalSettings: vi.fn() }));
const rmServiceMock = vi.hoisted(() => ({ list: vi.fn() }));
const rmSettingsServiceMock = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock("@/features/forecast/settings/settings.service", () => settingsServiceMock);
vi.mock("@/features/forecast/rm/rm.service", () => rmServiceMock);
vi.mock("@/features/forecast/rm/recommendation-settings.service", () => rmSettingsServiceMock);

// The page of the route renders ForecastRmList. The stand-in mounts the Sheet next to the search of the production route.
vi.mock("@/features/forecast/rm/components", async () => {
    const { useSearch } = await import("@tanstack/react-router");
    const { RecommendationMonthSheet } = await import("@/features/forecast/recommendation/components/recommendation-sheet");
    return {
        ForecastRmList: function ForecastRmListStandIn() {
            // The registered app router types the search of this route as `never`; the production validator sets its shape at run time.
            const current = useSearch({ strict: false }) as { group?: string; start_month?: number; start_year?: number };
            return (
                <>
                    <p data-testid="route-search">{JSON.stringify(current)}</p>
                    <RecommendationMonthSheet readMonth={{ month: current.start_month ?? 1, year: current.start_year ?? 2027 }} />
                </>
            );
        },
    };
});

import { Route as RmRoute } from "@/app/(application)/forecast/rm";
import { sheetRow } from "./sheet-rows.fixtures";

const rmUnit = (key: string, month: number) => ({ kind: "RM_GROUP" as const, key, month, year: 2027 });

beforeEach(() => {
    api.apiFetch.mockReset();
    api.apiFetch.mockImplementation(async (path: string, options?: { searchParams?: { months: string } }) => {
        if (path !== "/forecast/recommendation/units") throw new Error(`no handler for ${path}`);
        const months = options!.searchParams!.months.split(",");
        const rows = [sheetRow(1, { unit: rmUnit("FP_LOCAL", 1), label: "FP_LOCAL Januari 2027" }), sheetRow(2, { unit: rmUnit("FFO", 2), label: "FFO Februari 2027" })]
            .filter((row) => months.includes(`${row.unit.month}-${row.unit.year}`));
        return ResponseRecommendationUnitsSchema.parse({ units: rows, next_cursor: null, counts: { all: rows.length, ready: rows.length, empty: 0, not_ready: 0, done: 0 } });
    });
    settingsServiceMock.getGlobalSettings.mockReset();
    settingsServiceMock.getGlobalSettings.mockResolvedValue({ fg_forecast_active: true });
    rmServiceMock.list.mockReset();
    rmServiceMock.list.mockResolvedValue({ data: [], meta: {} });
    rmSettingsServiceMock.list.mockReset();
    rmSettingsServiceMock.list.mockResolvedValue([]);
});

function renderOnRoute(search: string) {
    const root = createRootRoute();
    // The production route is a file route of the generated tree. The memory router gives it a parent and a path, and keeps its options.
    const rm = (RmRoute as unknown as AnyRoute).update({ id: "/forecast/rm", path: "/forecast/rm", getParentRoute: () => root } as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const router = createRouter({
        routeTree: root.addChildren([rm]),
        history: createMemoryHistory({ initialEntries: [`/forecast/rm?${search}`] }),
        context: { queryClient: client, store: createStore() },
    } as never);
    render(<JotaiProvider store={createStore()}><QueryClientProvider client={client}><RouterProvider router={router as never} /></QueryClientProvider></JotaiProvider>);
}

const routeSearch = () => JSON.parse(screen.getByTestId("route-search").textContent ?? "{}") as Record<string, unknown>;
const openSheet = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Persetujuan Bulan" }));
    return screen.findByRole("dialog", { name: "Persetujuan Rekomendasi" });
};

describe("Sheet on the production Forecast RM route: Buka to another group or period of the same route", () => {
    test("the production route reads its own loader services before the page shows", async () => {
        renderOnRoute("group=FFO&start_month=1&start_year=2027");
        await openSheet();

        expect(settingsServiceMock.getGlobalSettings).toHaveBeenCalled();
        expect(rmSettingsServiceMock.list).toHaveBeenCalled();
        expect(rmServiceMock.list).toHaveBeenCalled();
        expect(routeSearch()).toMatchObject({ group: "FFO", start_month: 1, start_year: 2027 });
    });

    test("another group of the same month: the route search changes and the Sheet closes", async () => {
        renderOnRoute("group=FFO&start_month=1&start_year=2027");
        const sheet = await openSheet();
        await within(sheet).findByText("FP_LOCAL Januari 2027");

        fireEvent.click(within(sheet).getByRole("link", { name: "Buka" }));

        await waitFor(() => expect(routeSearch()).toMatchObject({ group: "FP_LOCAL", start_month: 1, start_year: 2027 }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Persetujuan Rekomendasi" })).toBeNull());
    });

    test("another period: the route search takes the month of the unit and the Sheet closes", async () => {
        renderOnRoute("group=FP_LOCAL&start_month=1&start_year=2027");
        const sheet = await openSheet();
        fireEvent.click(within(sheet).getByRole("button", { name: /^Bulan:/ }));
        fireEvent.click(await screen.findByRole("checkbox", { name: "Februari 2027" }));
        await within(sheet).findByText("FFO Februari 2027");
        fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
        const febRow = within(sheet).getByRole("checkbox", { name: "Pilih FFO Februari 2027" }).closest("tr") as HTMLElement;

        fireEvent.click(within(febRow).getByRole("link", { name: "Buka" }));

        await waitFor(() => expect(routeSearch()).toMatchObject({ group: "FFO", start_month: 2, start_year: 2027 }));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: "Persetujuan Rekomendasi" })).toBeNull());
    });
});
