/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ResponseProdevRecommendationDTO } from "@erp/shared/prodev/recommendation.schema";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import { PERMISSIONS } from "@/shared/permissions";

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
Element.prototype.scrollIntoView = vi.fn();

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn(), discard: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: mocks.apiFetch }));
// The discard hook has its own logic test; here it shows whether the button reaches it.
vi.mock("@/features/prodev/use.projection", () => ({
    useActionProdevProjection: () => ({ discardWorkOrders: { mutateAsync: mocks.discard, isPending: false } }),
}));

import { newFlowUnit } from "../../forecast/recommendation/unit-panel.fixtures";
import { RecommendationTable } from "@/features/prodev/components/recommendation/recommendation-table";

const ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const PERIOD = { month: 3, year: 2027 };
const UNIT = { kind: "PRODEV", key: ID, ...PERIOD } as const;

const user = (permissions: AuthUser["permissions"]): AuthUser => ({
    id: "u1", email: "a@b.com", status: "ACTIVE", role: "STAFF", permissions, profile: { first_name: "Mika", last_name: null, photo: null },
});

function item(sku: string, workOrders: ResponseProdevRecommendationDTO["work_orders"]): ResponseProdevRecommendationDTO {
    return {
        item_id: `${sku}-id`, sku, name: `Nama ${sku}`, item_type: "RM", uom: "pcs", monthly_need: [], need_quantity: 1, safety_quantity: 1,
        target_quantity: 2, correction: null, approved_quantity: 0, recommendation_quantity: 2, work_orders: workOrders,
    } as unknown as ResponseProdevRecommendationDTO;
}

const wo = (id: number, month: number, over: Record<string, unknown> = {}) =>
    ({ id, version: id + 1, month, year: 2027, status: "DRAFT", quantity: 10, ...over }) as ResponseProdevRecommendationDTO["work_orders"][number];

const patchCalls = () => mocks.apiFetch.mock.calls.filter(([path]) => path === "/forecast/recommendation/work-orders/priority");

function renderTable(rows: ResponseProdevRecommendationDTO[], permissions: AuthUser["permissions"] = [PERMISSIONS.prodev.read, PERMISSIONS.forecastRm.submit], canEdit = true) {
    const store = createStore();
    store.set(currentUserAtom, user(permissions));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <JotaiProvider store={store}>
            <QueryClientProvider client={client}>
                <RecommendationTable id={ID} rows={rows} canEdit={canEdit} locked={false} selected={new Set()} onToggle={vi.fn()} onConflict={vi.fn()} period={PERIOD} />
            </QueryClientProvider>
        </JotaiProvider>,
    );
}

beforeEach(() => {
    mocks.apiFetch.mockImplementation(async (path: string) => {
        if (path === "/forecast/recommendation/unit") return newFlowUnit({}, UNIT);
        if (path === "/forecast/recommendation/work-orders/priority") return { updated_count: 1, rows: [] };
        return {};
    });
});

afterEach(() => {
    vi.resetAllMocks();
});

// api.md → Changed behavior (P2-R4-F2): in the Prodev list both fields sit on each `work_orders[]` entry, and the Priority
// of a row is the one of the WO of the chosen period (ui.md → Table columns and row actions).
describe("Prodev Recommendation table: Priority", () => {
    it("reads the Priority from the WO of the chosen period, not from another month", () => {
        renderTable([
            item("A", [wo(1, 2, { work_order_priority: "PRIORITY" }), wo(2, 3, { work_order_priority: "NON_PRIORITY" })]),
            item("B", [wo(3, 3, { work_order_priority: "PRIORITY" })]),
            item("C", [wo(4, 2, { work_order_priority: "PRIORITY" })]),
        ]);

        const priorities = screen.getAllByRole("row").slice(1).map((row) => within(row).queryByText(/^(Priority|Non-Priority|–)$/)?.textContent);
        expect(priorities).toEqual(["Non-Priority", "Priority", "–"]);
        expect(screen.getByRole("columnheader", { name: "Priority" })).toBeTruthy();
    });

    it("the row menu names the unit and the WO of the chosen period with its version, never a WO of another month (AB7)", async () => {
        renderTable([item("A", [wo(1, 2), wo(2, 3)])]);
        await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledWith("/forecast/recommendation/unit", expect.anything()));

        fireEvent.keyDown(screen.getByRole("button", { name: "Aksi A" }), { key: "Enter" });
        fireEvent.click(await screen.findByText("Atur Priority"));
        fireEvent.click(await screen.findByRole("menuitem", { name: "Priority" }));

        await waitFor(() => expect(patchCalls()).toHaveLength(1));
        expect(patchCalls()[0]![1]).toEqual({
            method: "PATCH",
            json: { unit: UNIT, rows: [{ work_order_id: 2, expected_version: 3 }], priority: "PRIORITY" },
        });
    });

    // T61 r1 (R1-R1-F5, FS01, BR3): the Priority needs `forecast:rm:submit`, not `prodev:manage` (api.md:35).
    it("a holder of prodev:read and forecast:rm:submit without prodev:manage gets the selection box and the Priority menu, and no discard", async () => {
        renderTable([item("A", [wo(2, 3)])], [PERMISSIONS.prodev.read, PERMISSIONS.forecastRm.submit], false);
        await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledWith("/forecast/recommendation/unit", expect.anything()));

        expect(screen.getByRole("checkbox", { name: "Pilih A" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Buang draft A" })).toBeNull();
        fireEvent.keyDown(screen.getByRole("button", { name: "Aksi A" }), { key: "Enter" });
        fireEvent.click(await screen.findByText("Atur Priority"));
        fireEvent.click(await screen.findByRole("menuitem", { name: "Non-Priority" }));

        await waitFor(() => expect(patchCalls()).toHaveLength(1));
        expect(patchCalls()[0]![1]).toEqual({ method: "PATCH", json: { unit: UNIT, rows: [{ work_order_id: 2, expected_version: 3 }], priority: "NON_PRIORITY" } });
    });

    it("a holder of prodev:manage without forecast:rm:submit keeps the selection and the discard, and sees no Priority menu", () => {
        renderTable([item("A", [wo(2, 3)])], [PERMISSIONS.prodev.read, PERMISSIONS.prodev.manage], true);

        expect(screen.getByRole("checkbox", { name: "Pilih A" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "Buang draft A" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Aksi A" })).toBeNull();
    });

    it("a row with no WO in the chosen period has no Priority menu", () => {
        renderTable([item("A", [wo(1, 2)])]);

        expect(screen.queryByRole("button", { name: "Aksi A" })).toBeNull();
    });

    it("AC52: the discard button is disabled with its reason for a draft WO that holds an allocation, and it never discards", async () => {
        renderTable([item("A", [wo(2, 3, { has_allocation: true })])]);

        const button = screen.getByRole("button", { name: "Buang draft A" });
        expect(button.hasAttribute("disabled")).toBe(true);
        expect(screen.getByLabelText(/WO sudah punya alokasi PO/)).toBeTruthy();
        fireEvent.click(button);
        expect(screen.queryByText("Buang draft WO?")).toBeNull();
        expect(mocks.discard).not.toHaveBeenCalled();
    });

    it("the discard button stays live for a draft WO with no allocation", async () => {
        renderTable([item("A", [wo(2, 3, { has_allocation: false })])]);

        fireEvent.click(screen.getByRole("button", { name: "Buang draft A" }));

        expect(await screen.findByText("Buang draft WO?")).toBeTruthy();
    });

    it("a user without forecast:rm:submit sees the column but no menu", () => {
        renderTable([item("A", [wo(2, 3, { work_order_priority: "PRIORITY" })])], [PERMISSIONS.prodev.read]);

        expect(screen.getByText("Priority", { selector: "span" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Aksi A" })).toBeNull();
        expect(mocks.apiFetch).not.toHaveBeenCalled();
    });
});
