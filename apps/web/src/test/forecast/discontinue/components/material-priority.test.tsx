/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { PERMISSIONS } from "@/shared/permissions";
import { ALKOHOL_ITEM_ID, BOTOL_ITEM_ID, makeTable, materialRow, PERIOD, withUser } from "./discontinue.fixtures";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
Element.prototype.scrollIntoView = vi.fn();

const mocks = vi.hoisted(() => ({ useDiscontinueMaterials: vi.fn(), apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: mocks.apiFetch }));
vi.mock("@/features/forecast/discontinue/sign-off/use.sign-off", () => ({ useDiscontinueSignOff: () => ({ data: { stage: "DRAFT" } }) }));
// The unit panel has its own tests (src/test/forecast/recommendation); this test is about the Priority controls of the table.
vi.mock("@/features/forecast/recommendation/components/recommendation-unit-panel", () => ({ RecommendationUnitPanel: () => <div /> }));
vi.mock("@/features/forecast/discontinue/use.discontinue-material", () => ({
    useDiscontinueMaterials: mocks.useDiscontinueMaterials,
    useActionDiscontinueMaterialReport: () => ({ exportCsv: vi.fn(), isPending: false }),
    useActionDiscontinueMaterialPrint: () => ({ printPdf: vi.fn(), isPending: false }),
    useActionDiscontinueWorkOrderSave: () => ({ mutate: vi.fn(), isPending: false, data: undefined }),
}));
vi.mock("@/features/forecast/discontinue/components/material-sign-off", () => ({ MaterialSignOff: () => <div /> }));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: "u1" } }) }));
vi.mock("@/features/forecast/rm/note/components/rm-note-dialog", () => ({ RmNoteDialog: () => null }));
vi.mock("@/features/forecast/rm/note/components/rm-note-history-dialog", () => ({ RmNoteHistoryDialog: () => null }));

import { MaterialTab } from "@/features/forecast/discontinue/components/material-tab";
import type { WorkOrderSaveSlot } from "@/features/forecast/discontinue/use.discontinue-material";

const MATERIAL_QUERY = { ...PERIOD, page: 1, take: 20, order: "asc" as const };
const UNIT = { kind: "DISCONTINUE", key: "DISCONTINUE", ...PERIOD } as const;
const SUBMIT = [PERMISSIONS.forecastRm.read, PERMISSIONS.forecastRm.submit];
const EMPTY_SLOT = { attempt: null } as unknown as WorkOrderSaveSlot;

const workOrder = (id: number, version: number) => ({ id, status: "DRAFT" as const, quantity: 5, version });
const rows = () => [
    materialRow({ item_id: ALKOHOL_ITEM_ID, sku: "RM-1", work_order: workOrder(31, 2), work_order_priority: "PRIORITY" }),
    materialRow({ item_id: BOTOL_ITEM_ID, sku: "RM-2", name: "Botol", work_order: workOrder(32, 5), work_order_priority: "NON_PRIORITY" }),
    materialRow({ item_id: "3e8c9da1-4f50-4162-9d2e-3f4a5b6c7d8e", sku: "RM-3", name: "Tutup", work_order: null, work_order_priority: null }),
];

function renderTab(permissions: Parameters<typeof withUser>[0], table = makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY })) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui: ReactNode = <QueryClientProvider client={client}><MaterialTab table={table} saveSlot={EMPTY_SLOT} /></QueryClientProvider>;
    return render(withUser(permissions, ui));
}

const patchCalls = () => mocks.apiFetch.mock.calls.filter(([path]) => path === "/forecast/recommendation/work-orders/priority");

beforeEach(() => {
    mocks.useDiscontinueMaterials.mockReturnValue({
        data: { items: rows(), total: 3, page: 1, take: 20, query: MATERIAL_QUERY },
        isLoading: false, isError: false, error: null, refetch: vi.fn(),
    });
    mocks.apiFetch.mockImplementation(async (path: string) => {
        if (path === "/forecast/recommendation/unit") return { unit: UNIT, flow: "RECOMMENDATION", stage: "DRAFT", legacy_finished: null, blockers: [] };
        if (path === "/forecast/recommendation/work-orders/priority") return { updated_count: 2, rows: [] };
        return {};
    });
});

afterEach(() => {
    vi.resetAllMocks();
});

// ui.md → Table columns and row actions, AC3, BR2.
describe("Discontinue material tab: Priority", () => {
    it("shows the Priority column with the Priority of each row's WO, and a dash for a row with no WO", () => {
        renderTab(SUBMIT);

        const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
        expect(headers).toContain("PRIORITY");
        const cells = screen.getAllByRole("row").slice(1).map((row) => within(row).queryByText(/^(Priority|Non-Priority|–)$/)?.textContent);
        expect(cells).toEqual(["Priority", "Non-Priority", "–"]);
    });

    it("shows the filter Priority with the URL value and clears it with Reset", () => {
        const resetFilters = vi.fn();
        renderTab(SUBMIT, makeTable({ tab: "material", fgQuery: null, materialQuery: { ...MATERIAL_QUERY, priority: "PRIORITY" }, priority: "PRIORITY", resetFilters }));

        expect(within(screen.getByRole("combobox", { name: "Filter Priority" })).getByText("Priority")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: /Reset/ }));

        expect(resetFilters).toHaveBeenCalledTimes(1);
    });

    it("a chosen value goes to the table state, which writes the URL and resets the page", async () => {
        const setPriority = vi.fn();
        renderTab(SUBMIT, makeTable({ tab: "material", fgQuery: null, materialQuery: MATERIAL_QUERY, setPriority }));

        fireEvent.click(screen.getByRole("combobox", { name: "Filter Priority" }));
        fireEvent.click(await screen.findByRole("option", { name: "Non-Priority" }));

        expect(setPriority).toHaveBeenCalledWith("NON_PRIORITY");
    });

    it("the row menu sets the Priority of its WO with the version it read", async () => {
        renderTab(SUBMIT);
        await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledWith("/forecast/recommendation/unit", expect.anything()));

        fireEvent.keyDown(screen.getByRole("button", { name: "Aksi RM-2" }), { key: "Enter" });
        fireEvent.click(await screen.findByText("Atur Priority"));
        fireEvent.click(await screen.findByRole("menuitem", { name: "Priority" }));

        await waitFor(() => expect(patchCalls()).toHaveLength(1));
        expect(patchCalls()[0]![1]).toEqual({
            method: "PATCH",
            json: { unit: UNIT, rows: [{ work_order_id: 32, expected_version: 5 }], priority: "PRIORITY" },
        });
        // The row with no WO has no row menu.
        expect(screen.queryByRole("button", { name: "Aksi RM-3" })).toBeNull();
    });

    it("the selection menu Aksi sends one PATCH with the WO ids of the selected rows that have a WO", async () => {
        renderTab(SUBMIT);
        await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledWith("/forecast/recommendation/unit", expect.anything()));

        for (const box of screen.getAllByRole("checkbox", { name: "Select row" })) fireEvent.click(box);
        const toolbar = await screen.findByLabelText("Laporan terpilih");
        fireEvent.keyDown(within(toolbar).getByRole("button", { name: "Aksi" }), { key: "Enter" });
        fireEvent.click(await screen.findByText("Atur Priority"));
        fireEvent.click(await screen.findByRole("menuitem", { name: "Non-Priority" }));

        await waitFor(() => expect(patchCalls()).toHaveLength(1));
        expect(patchCalls()[0]![1]).toEqual({
            method: "PATCH",
            json: {
                unit: UNIT,
                rows: [{ work_order_id: 31, expected_version: 2 }, { work_order_id: 32, expected_version: 5 }],
                priority: "NON_PRIORITY",
            },
        });
    });

    // T61 r1 (R1-R1-F16, DS-G05, AC52): a WO with an allocation, also a fully cancelled one, shows why it cannot be deleted.
    it("the row menu of a WO that holds an allocation shows Hapus disabled with its reason", async () => {
        mocks.useDiscontinueMaterials.mockReturnValue({
            data: { items: [materialRow({ item_id: ALKOHOL_ITEM_ID, sku: "RM-1", work_order: workOrder(31, 2), work_order_priority: "PRIORITY", has_allocation: true })], total: 1, page: 1, take: 20, query: MATERIAL_QUERY },
            isLoading: false, isError: false, error: null, refetch: vi.fn(),
        });
        renderTab([...SUBMIT, PERMISSIONS.forecastRm.workOrderWrite]);
        await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledWith("/forecast/recommendation/unit", expect.anything()));

        fireEvent.keyDown(screen.getByRole("button", { name: "Aksi RM-1" }), { key: "Enter" });

        const remove = await screen.findByRole("menuitem", { name: /^Hapus/ });
        expect(remove.getAttribute("aria-disabled")).toBe("true");
        expect(remove.textContent).toContain("WO sudah punya alokasi PO");
    });

    it("a row without an allocation has no Hapus item in its menu", async () => {
        renderTab([...SUBMIT, PERMISSIONS.forecastRm.workOrderWrite]);
        await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledWith("/forecast/recommendation/unit", expect.anything()));

        fireEvent.keyDown(screen.getByRole("button", { name: "Aksi RM-1" }), { key: "Enter" });
        await screen.findByText("Atur Priority");

        expect(screen.queryByRole("menuitem", { name: /^Hapus/ })).toBeNull();
    });

    // T61 r1 (R1-R1-F8): the selection survives a page change, but the PATCH takes the WOs of the page on screen only.
    it("the selection menu names the selected rows of another page that the action leaves out", async () => {
        const view = renderTab(SUBMIT);
        await waitFor(() => expect(mocks.apiFetch).toHaveBeenCalledWith("/forecast/recommendation/unit", expect.anything()));
        for (const box of screen.getAllByRole("checkbox", { name: "Select row" })) fireEvent.click(box);

        mocks.useDiscontinueMaterials.mockReturnValue({
            data: { items: [materialRow({ item_id: "7e8c9da1-4f50-4162-9d2e-3f4a5b6c7d8e", sku: "RM-9", work_order: workOrder(39, 1), work_order_priority: null })], total: 4, page: 2, take: 20, query: MATERIAL_QUERY },
            isLoading: false, isError: false, error: null, refetch: vi.fn(),
        });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        view.rerender(withUser(SUBMIT, <QueryClientProvider client={client}><MaterialTab table={makeTable({ tab: "material", fgQuery: null, materialQuery: { ...MATERIAL_QUERY, page: 2 } })} saveSlot={EMPTY_SLOT} /></QueryClientProvider>));

        const toolbar = await screen.findByLabelText("Laporan terpilih");
        fireEvent.keyDown(within(toolbar).getByRole("button", { name: "Aksi" }), { key: "Enter" });

        expect(await screen.findByText("Hanya 0 WO di halaman ini. 3 pilihan di halaman lain tidak ikut.")).toBeTruthy();
    });

    it("a user without forecast:rm:submit sees the column but no menu; the menu adds no unit read and no write", async () => {
        renderTab([PERMISSIONS.forecastRm.read]);

        expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toContain("PRIORITY");
        expect(screen.queryByRole("button", { name: /^Aksi RM-/ })).toBeNull();
        // The screen reads the unit once for its lock hint (the unit panel shares that query). No menu mounted, so no second read.
        await waitFor(() => expect(mocks.apiFetch.mock.calls.filter(([path]) => path === "/forecast/recommendation/unit")).toHaveLength(1));
        expect(mocks.apiFetch.mock.calls.filter(([path]) => path !== "/forecast/recommendation/unit")).toHaveLength(0);
    });
});
