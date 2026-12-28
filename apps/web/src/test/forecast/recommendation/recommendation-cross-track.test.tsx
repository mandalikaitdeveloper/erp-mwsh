// @vitest-environment jsdom
// T80 (N17, BR21, BR24, AC3, AC53; PU1 BR18): the cross-track UI proof on the merged branch. The unit panel of fe-recommendation (T53) with its
// tab "Total Pembelian" (PU1 T48) is mounted through a memory router, with the real hooks of T18. The tab "Kebutuhan WO" of `/purchase/po`
// is gone (PU1 BR1). Only `apiFetch` and the permission list of the user are fakes.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import type { RecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { MakeQueryClient } from "@/lib/query";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";
import { RecommendationUnitPanel } from "@/features/forecast/recommendation/components/recommendation-unit-panel";
import { useActionRecommendationRevise, useRecommendationCommandSlot } from "@/features/forecast/recommendation/use.recommendation";
import { useActionRecommendationApprove } from "@/features/purchase/po/recommendation-approval/use.recommendation-approval";
import { approveResponse, FINGERPRINT, LIFECYCLE_ID, MAKER_ID, reviseResponse, APPROVER_ID } from "./fixtures";
import { newFlowUnit } from "./unit-panel.fixtures";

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

const APPROVE_PATH = "/purchase/po/recommendation-approval/approve";
const REVISE_PATH = "/forecast/recommendation/revise";
const TOTALS_PATH = "/forecast/recommendation/unit/purchase-totals";

// One user that holds a Forecast key: the tab "Total Pembelian" shows for `forecast:rm:submit` or `forecast:rm:approve` (BR18).
const FORECAST_USER: AuthUser = {
    id: "u-1", email: "rina@test.local", status: "ACTIVE", role: "STAFF",
    permissions: [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.submit, PERMISSIONS.forecastRm.approve],
    profile: { first_name: "Rina", last_name: null, photo: null },
};

let shownUnit: RecommendationUnitDTO;

function installApi() {
    api.apiFetch.mockReset();
    api.apiFetch.mockImplementation(async (path: string) => {
        if (path === "/forecast/recommendation/unit") return newFlowUnit({}, shownUnit);
        if (path === "/forecast/recommendation/unit/draft-pos" || path === "/forecast/recommendation/unit/history") return { items: [], total: 0, page: 1, take: 20 };
        if (path === TOTALS_PATH) return { items: [], total: 0, page: 1, take: 20, summary: { wo_count: 0, fully_allocated_count: 0, open_count: 0 } };
        if (path === APPROVE_PATH) return approveResponse;
        if (path === REVISE_PATH) return reviseResponse;
        throw new Error(`no handler for ${path}`);
    });
}

type ApiCall = [string, { searchParams?: Record<string, unknown> } | undefined];
const totalsCalls = (): ApiCall[] => (api.apiFetch.mock.calls as ApiCall[]).filter(([path]) => path === TOTALS_PATH);
const postCalls = (path: string) => (api.apiFetch.mock.calls as ApiCall[]).filter(([called]) => called === path);

/** The Forecast RM screen is a host route with the real unit panel: the link of the panel is the one under test. */
function ForecastHost() {
    return <RecommendationUnitPanel unit={shownUnit} renderLegacy={() => null} />;
}

const UNITS = [{ unit: { kind: "RM_GROUP" as const, key: "FFO", month: 3, year: 2027 }, lifecycle_id: LIFECYCLE_ID }];
const APPROVE_KEY = "6b5a0e8c-1d2f-4bc3-8e4f-657a819203b4";
const REVISE_KEY = "7c6b1f9d-2e3a-4cd4-9f50-768b92a314c5";

/** The two writes of T18 on one query client: the buttons stand in for the dialogs, the hooks are the production hooks. */
function WriteHarness() {
    const slot = useRecommendationCommandSlot();
    const approve = useActionRecommendationApprove({ slot, units: UNITS });
    const revise = useActionRecommendationRevise({ slot, units: UNITS });
    return (
        <>
            <button type="button" onClick={() => void approve.submit({ units: [{ mode: "SIGNED", unit: UNITS[0]!.unit, fingerprint: FINGERPRINT, maker_sign_off_id: MAKER_ID }] }, APPROVE_KEY).catch(() => undefined)}>
                Uji Setujui
            </button>
            <button type="button" onClick={() => void revise.submit({ unit: UNITS[0]!.unit, approver_sign_off_id: APPROVER_ID }, REVISE_KEY).catch(() => undefined)}>
                Uji Mulai Revisi
            </button>
        </>
    );
}

interface Mounted {
    router: ReturnType<typeof createRouter>;
    client: QueryClient;
}

function mount(initialUrl: string, withWrites = false): Mounted {
    const root = createRootRoute();
    const forecast = createRoute({ getParentRoute: () => root, path: "/forecast/rm", component: ForecastHost });
    const store = createStore();
    store.set(currentUserAtom, FORECAST_USER);
    const client = MakeQueryClient();
    const router = createRouter({
        routeTree: root.addChildren([forecast]),
        history: createMemoryHistory({ initialEntries: [initialUrl] }),
        context: { queryClient: client, store },
    } as never);
    render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={client}>
                <RouterProvider router={router as never} />
                {withWrites ? <WriteHarness /> : null}
            </QueryClientProvider>
        </JotaiProvider>,
    );
    return { router: router as unknown as Mounted["router"], client };
}

beforeEach(() => {
    cleanup();
    installApi();
});

// The link "Total Pembelian" is removed (T48, BR18): the totals are the tab "Total Pembelian" of the unit panel.

// AC53, PU1 BR18, RA6, P4-R24-F4, SB4: the open tab "Total Pembelian" of the unit panel asks for its totals again after an approve and after a revise, on the same client.
describe("the open tab Total Pembelian sends its totals request again after an approve and a revise (AC53, BR24, PU1 BR18)", () => {
    test("approve, then revise: each success is followed by a second totals request with the same unit", async () => {
        shownUnit = { kind: "RM_GROUP", key: "FFO", month: 3, year: 2027 };
        mount("/forecast/rm", true);
        const tab = await screen.findByRole("tab", { name: "Total Pembelian" });
        fireEvent.mouseDown(tab, { button: 0 });
        fireEvent.click(tab);
        await waitFor(() => expect(totalsCalls()).toHaveLength(1));
        const first = totalsCalls()[0]!;
        expect(first[1]?.searchParams).toMatchObject({ kind: "RM_GROUP", key: "FFO", month: 3, year: 2027 });

        fireEvent.click(screen.getByRole("button", { name: "Uji Setujui" }));
        await waitFor(() => expect(postCalls(APPROVE_PATH)).toHaveLength(1));
        await waitFor(() => expect(totalsCalls()).toHaveLength(2));
        expect(totalsCalls()[1]).toEqual(first);

        fireEvent.click(screen.getByRole("button", { name: "Uji Mulai Revisi" }));
        await waitFor(() => expect(postCalls(REVISE_PATH)).toHaveLength(1));
        await waitFor(() => expect(totalsCalls()).toHaveLength(3));
        expect(totalsCalls()[2]).toEqual(first);
    });
});
