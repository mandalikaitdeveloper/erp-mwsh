// @vitest-environment jsdom
// T80 (N17, BR21, BR24, AC3, AC53): the cross-track UI proof on the merged branch. The unit panel of fe-recommendation (T53) and the tab
// "Kebutuhan WO" of fe-purchase (T62) are mounted through ONE memory router that holds the real production route `/purchase/po` (validateSearch,
// beforeLoad guard, component) and the real hooks of T18. Only `apiFetch` and the permission list of the user are fakes.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter, type AnyRoute } from "@tanstack/react-router";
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

// The production purchase route: the same module the app mounts at `/purchase/po`.
import { Route as PurchaseOrderRoute } from "@/app/(application)/purchase/po/index";

const APPROVE_PATH = "/purchase/po/recommendation-approval/approve";
const REVISE_PATH = "/forecast/recommendation/revise";

type PoCategory = "FRAGRANCE" | "IMPORT" | "LOCAL";
const CANDIDATE_PATH: Record<PoCategory, string> = {
    FRAGRANCE: "/purchase/po/candidates/fragrance",
    IMPORT: "/purchase/po/candidates/general/import",
    LOCAL: "/purchase/po/candidates/general/local",
};
const CANDIDATE_PATHS: readonly string[] = Object.values(CANDIDATE_PATH);

// One user that holds a Forecast key: the link shows, and the tab lists all three categories (ui.md → Route guard of the tab).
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
        if (CANDIDATE_PATHS.includes(path)) return [];
        if (path === APPROVE_PATH) return approveResponse;
        if (path === REVISE_PATH) return reviseResponse;
        throw new Error(`no handler for ${path}`);
    });
}

type ApiCall = [string, { searchParams?: Record<string, unknown> } | undefined];
const candidateCalls = (): ApiCall[] => (api.apiFetch.mock.calls as ApiCall[]).filter(([path]) => CANDIDATE_PATHS.includes(path));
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
    // The production file route gets a parent and a path in the memory router; it keeps every option of the app.
    const purchase = (PurchaseOrderRoute as unknown as AnyRoute).update({ id: "/purchase/po", path: "/purchase/po", getParentRoute: () => root } as never);
    const store = createStore();
    store.set(currentUserAtom, FORECAST_USER);
    const client = MakeQueryClient();
    const router = createRouter({
        routeTree: root.addChildren([forecast, purchase]),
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

// AC53, RA6, P4-R24-F4, SB4: the mounted tab asks for its list again after an approve and after a revise, on the same client.
describe("the mounted tab Kebutuhan WO sends its list request again after an approve and a revise (AC53, BR24)", () => {
    test("approve, then revise: each success is followed by a second list request with the same category and period", async () => {
        shownUnit = { kind: "RM_GROUP", key: "FFO", month: 3, year: 2027 };
        mount("/purchase/po?category=LOCAL&wo_month=3&wo_year=2027", true);
        await waitFor(() => expect(candidateCalls()).toHaveLength(1));
        const first = candidateCalls()[0]!;
        expect(first).toEqual([CANDIDATE_PATH.LOCAL, { searchParams: { month: 3, year: 2027 } }]);

        fireEvent.click(screen.getByRole("button", { name: "Uji Setujui" }));
        await waitFor(() => expect(postCalls(APPROVE_PATH)).toHaveLength(1));
        await waitFor(() => expect(candidateCalls()).toHaveLength(2));
        expect(candidateCalls()[1]).toEqual(first);

        fireEvent.click(screen.getByRole("button", { name: "Uji Mulai Revisi" }));
        await waitFor(() => expect(postCalls(REVISE_PATH)).toHaveLength(1));
        await waitFor(() => expect(candidateCalls()).toHaveLength(3));
        expect(candidateCalls()[2]).toEqual(first);
    });
});
