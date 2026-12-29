// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Button } from "@/components/ui/button";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { flexRender, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { useState, type ReactNode } from "react";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { ResponseRecommendationUnitDTO } from "@erp/shared/forecast/recommendation/recommendation.schema";
import { errorAtom, notificationAtom } from "@/shared/store";

class ResizeObserverMock {
    observe() {}
    unobserve() {}
    disconnect() {}
}
globalThis.ResizeObserver = ResizeObserverMock;
// Radix menus scroll the focused item into view.
Element.prototype.scrollIntoView = vi.fn();

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: api.apiFetch }));

const permission = vi.hoisted(() => ({ keys: new Set<string>(["forecast:rm:submit", "forecast:rm:workorder-write"]) }));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => permission.keys.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});

import { ApiClientError } from "@/lib/api";
import { useRmPriority, DirectPriority, PriorityCell, PriorityMenu, ReasonMenuItem, priorityGate } from "@/features/forecast/rm/components/priority-controls";
import { legacyUnit, newFlowUnit } from "../../recommendation/unit-panel.fixtures";
import { getRmRecommendationColumns } from "@/features/forecast/rm/components/recommendation-columns";

const UNIT = { kind: "RM_GROUP", key: "FFO", month: 1, year: 2027 } as const;

// A whole unit read: the service parses the answer with its response schema, so a partial body is refused (R4-H1).
const unitRead = (overrides: Record<string, unknown> = {}): ResponseRecommendationUnitDTO => newFlowUnit(overrides, UNIT);

let unitResponse: ResponseRecommendationUnitDTO;

function mockApi() {
    api.apiFetch.mockImplementation(async (path: string) => {
        if (path === "/forecast/recommendation/unit") return unitResponse;
        if (path === "/forecast/recommendation/work-orders/priority") return { updated_count: 3, rows: [] };
        return {};
    });
}

const patchCalls = () => api.apiFetch.mock.calls.filter(([path]) => path === "/forecast/recommendation/work-orders/priority");
const unitReads = () => api.apiFetch.mock.results.filter((result, index) => api.apiFetch.mock.calls[index]?.[0] === "/forecast/recommendation/unit" && result.type === "return");

function wrap(ui: ReactNode, store = createStore()) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(<JotaiProvider store={store}><QueryClientProvider client={client}>{ui}</QueryClientProvider></JotaiProvider>);
}

/** The unit read has answered, so the gate of the menu is known. */
const unitLoaded = () => waitFor(() => expect(unitReads().length).toBeGreaterThan(0));

const openMenu = (name: RegExp | string) => fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

beforeEach(() => {
    api.apiFetch.mockReset();
    permission.keys = new Set(["forecast:rm:submit", "forecast:rm:workorder-write"]);
    unitResponse = unitRead();
    mockApi();
});

describe("priorityGate (BR3, AC4): UX only, the server is the authority", () => {
    test.each(["DRAFT", "REVISION_REQUIRED", "CONFIRMED_EMPTY"])("%s opens the Priority edit", (stage) => {
        expect(priorityGate(unitRead({ stage }))).toEqual({ allowed: true });
    });

    test.each(["WAITING_APPROVAL", "APPROVED"])("%s is locked with the reason of ui.md", (stage) => {
        expect(priorityGate(unitRead({ stage }))).toEqual({ allowed: false, reason: "Rekomendasi sudah diajukan" });
    });

    test("a legacy unit and an unloaded unit are locked with their own reason", () => {
        expect(priorityGate(legacyUnit(false))).toEqual({ allowed: false, reason: "Unit memakai alur lama" });
        expect(priorityGate(undefined)).toEqual({ allowed: false, reason: "Status rekomendasi belum termuat" });
    });
});

describe("PriorityCell (AC2, AC3)", () => {
    test("shows Priority, Non-Priority, and a dash for a row with no WO", () => {
        const { rerender } = render(<PriorityCell priority="PRIORITY" />);
        expect(screen.getByText("Priority")).toBeTruthy();
        rerender(<PriorityCell priority="NON_PRIORITY" />);
        expect(screen.getByText("Non-Priority")).toBeTruthy();
        rerender(<PriorityCell priority={null} />);
        expect(screen.getByText("–")).toBeTruthy();
    });
});

describe("PriorityMenu: the selection menu Aksi (AC3, AB7)", () => {
    const targets = [
        { work_order_id: 11, expected_version: 1 },
        { work_order_id: 12, expected_version: 4 },
        { work_order_id: 13, expected_version: 2 },
    ];

    test("AC3: three rows selected, Aksi → Atur Priority → Priority sends one PATCH with the three WO ids and that value", async () => {
        const store = createStore();
        const onDone = vi.fn();
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={targets} onDone={onDone} />, store);
        await unitLoaded();

        openMenu("Aksi");
        fireEvent.click(await screen.findByText("Atur Priority"));
        fireEvent.click(await screen.findByRole("menuitem", { name: "Priority" }));

        await waitFor(() => expect(patchCalls()).toHaveLength(1));
        expect(patchCalls()[0]).toEqual([
            "/forecast/recommendation/work-orders/priority",
            { method: "PATCH", json: { unit: UNIT, rows: targets, priority: "PRIORITY" } },
        ]);
        await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
        expect(store.get(notificationAtom)).toMatchObject({ message: "3 WO diubah menjadi Priority" });
    });

    test("a locked unit disables Atur Priority with its reason and sends no PATCH (AC4)", async () => {
        unitResponse = unitRead({ stage: "WAITING_APPROVAL" });
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={targets} />);
        await unitLoaded();

        openMenu("Aksi");
        const trigger = await screen.findByText("Atur Priority");
        await screen.findByText("Rekomendasi sudah diajukan");
        fireEvent.click(trigger);

        expect(screen.queryByRole("menuitem", { name: "Non-Priority" })).toBeNull();
        expect(patchCalls()).toHaveLength(0);
    });

    // T61 r1 (R1-R1-F8, AC3, AB7): the action sends the WOs of the page only, so the menu names the choices it leaves out.
    test("names the selected rows of other pages that the action leaves out, with the WO count it will send", async () => {
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={[targets[0]!]} offPageCount={2} />);
        await unitLoaded();

        openMenu("Aksi");

        expect(await screen.findByText("Hanya 1 WO yang diubah. 2 pilihan di halaman lain tidak ikut.")).toBeTruthy();
    });

    // T61 r2 (R1-R2-F5, DS-G05): every partial run names the count before it runs, also a row without a WO on the same page.
    test("names the selected rows without a WO that the action skips, with the WO count it will change", async () => {
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={[targets[0]!]} noWorkOrderCount={2} />);
        await unitLoaded();

        openMenu("Aksi");

        expect(await screen.findByText("Hanya 1 WO yang diubah. 2 pilihan tanpa WO dilewati.")).toBeTruthy();
    });

    test("names both kinds of skipped rows in one line", async () => {
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={[targets[0]!]} noWorkOrderCount={1} offPageCount={4} />);
        await unitLoaded();

        openMenu("Aksi");

        expect(await screen.findByText("Hanya 1 WO yang diubah. 1 pilihan tanpa WO dilewati. 4 pilihan di halaman lain tidak ikut.")).toBeTruthy();
    });

    test("shows no page note when every selected row is on the page", async () => {
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={targets} offPageCount={0} />);
        await unitLoaded();

        openMenu("Aksi");

        await screen.findByText("Atur Priority");
        expect(screen.queryByText(/pilihan di halaman lain/)).toBeNull();
    });

    test("a selection with no WO disables the item with its reason", async () => {
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={[]} />);
        await unitLoaded();

        openMenu("Aksi");

        expect(await screen.findByText("Pilih baris yang punya WO")).toBeTruthy();
        expect(patchCalls()).toHaveLength(0);
    });

    test("a server refusal shows the mapped message as an error toast", async () => {
        api.apiFetch.mockImplementation(async (path: string) => {
            if (path === "/forecast/recommendation/unit") return unitResponse;
            throw new ApiClientError(409, "Konflik", { code: "RECOMMENDATION_LOCKED", message: "Konflik" });
        });
        const store = createStore();
        wrap(<PriorityMenu variant="row" subject="RM-001" unit={UNIT} targets={[targets[0]!]} />, store);
        await unitLoaded();

        openMenu("Aksi RM-001");
        fireEvent.click(await screen.findByText("Atur Priority"));
        fireEvent.click(await screen.findByRole("menuitem", { name: "Non-Priority" }));

        await waitFor(() => expect(store.get(errorAtom).message).not.toBe(""));
    });

    test("a user without forecast:rm:submit sees no menu and sends no unit read", () => {
        permission.keys = new Set(["forecast:rm:read"]);
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={targets} />);

        expect(screen.queryByRole("button", { name: "Aksi" })).toBeNull();
        expect(api.apiFetch).not.toHaveBeenCalled();
    });
});

describe("the Recommendation table of the RM screen (AC3, AC52, BR16)", () => {
    const base = {
        item_id: "kain-katun", sku: "RM-001", name: "Kain Katun", item_type: "RM", z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50,
        need_produce: 20, total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0, safety_percentage: 0, mape: 1,
        sales_history: [], monthly_data: [], safety_stock_summary: null, recipe_safety_stock_avg: 0, effective_safety_stock: 10,
        total_need: 100, total_need_horizon_effective: 1, net_stock: 40, open_po_quantity: 15, open_po_monthly: [], available_stock: 55,
        recommendation_quantity: 45, total_need_horizon: null, work_order_status: "DRAFT", work_order_quantity: 20, recommendation_correction: null,
        work_order_id: 7, work_order_version: 2,
    } as unknown as ResponseForecastRmDTO;

    function Table({ row, onResetWorkOrder = vi.fn() }: { row: ResponseForecastRmDTO; onResetWorkOrder?: (row: ResponseForecastRmDTO) => void }) {
        const columns = getRmRecommendationColumns({
            periods: [{ month: 1, year: 2027 }], fgForecastActive: true, showModel: false, onEditSafetyRatio: vi.fn(), onRunRow: vi.fn(),
            onResetRow: vi.fn(), onWorkOrder: vi.fn(), onEditHorizon: vi.fn(), group: "FFO", period: { month: 1, year: 2027 }, onResetWorkOrder,
        });
        const table = useReactTable({ data: [row], columns, getCoreRowModel: getCoreRowModel() });
        return <table><tbody>{table.getRowModel().rows.map((r) => <tr key={r.id}>{r.getVisibleCells().map((cell) =>
            <td key={cell.id} data-testid={cell.column.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>)}</tbody></table>;
    }

    test("the Priority column shows the Priority of the row's WO, and a dash with no row menu when the row has none", () => {
        const { unmount } = wrap(<Table row={{ ...base, work_order_priority: "PRIORITY" }} />);
        expect(screen.getByTestId("work_order_priority").textContent).toBe("Priority");
        unmount();
        wrap(<Table row={{ ...base, work_order_id: null, work_order_version: null, work_order_status: null, work_order_quantity: null, work_order_priority: null }} />);
        expect(screen.getByTestId("work_order_priority").textContent).toBe("–");
        expect(screen.queryByRole("button", { name: /^Aksi RM-001/ })).toBeNull();
    });

    test("the row menu sets the Priority of its own WO with the version it read (AB7)", async () => {
        wrap(<Table row={{ ...base, work_order_priority: "NON_PRIORITY" }} />);
        await unitLoaded();

        openMenu("Aksi RM-001");
        fireEvent.click(await screen.findByText("Atur Priority"));
        fireEvent.click(await screen.findByRole("menuitem", { name: "Priority" }));

        await waitFor(() => expect(patchCalls()).toHaveLength(1));
        expect(patchCalls()[0]![1]).toEqual({
            method: "PATCH",
            json: { unit: UNIT, rows: [{ work_order_id: 7, expected_version: 2 }], priority: "PRIORITY" },
        });
    });

    test("AC52: Reset is disabled with the reason for a WO that holds an allocation, and its handler never runs", async () => {
        const onResetWorkOrder = vi.fn();
        wrap(<Table row={{ ...base, work_order_priority: "PRIORITY", has_allocation: true }} onResetWorkOrder={onResetWorkOrder} />);
        await unitLoaded();

        openMenu("Aksi RM-001");

        expect(await screen.findByText("WO sudah punya alokasi PO")).toBeTruthy();
        const reset = screen.getByRole("menuitem", { name: /^Reset/ });
        expect(reset.getAttribute("aria-disabled")).toBe("true");
        fireEvent.click(reset);
        expect(onResetWorkOrder).not.toHaveBeenCalled();
    });

    // T61 r1 (R1-R1-F6, FS01, BR3, BR16): Reset follows `forecast:rm:workorder-write`, never the Priority key.
    test("a holder of workorder-write without forecast:rm:submit sees the row menu with Reset and no Atur Priority", async () => {
        permission.keys = new Set(["forecast:rm:workorder-write"]);
        const onResetWorkOrder = vi.fn();
        wrap(<Table row={{ ...base, work_order_priority: "PRIORITY", has_allocation: false }} onResetWorkOrder={onResetWorkOrder} />);

        openMenu("Aksi RM-001");
        expect(screen.queryByText("Atur Priority")).toBeNull();
        fireEvent.click(await screen.findByRole("menuitem", { name: /^Reset/ }));

        expect(onResetWorkOrder).toHaveBeenCalledTimes(1);
    });

    test("a holder of submit without workorder-write sees Atur Priority and no Reset", async () => {
        permission.keys = new Set(["forecast:rm:submit"]);
        wrap(<Table row={{ ...base, work_order_priority: "PRIORITY", has_allocation: false }} />);
        await unitLoaded();

        openMenu("Aksi RM-001");

        expect(await screen.findByText("Atur Priority")).toBeTruthy();
        expect(screen.queryByRole("menuitem", { name: /^Reset/ })).toBeNull();
    });

    test.each(["WAITING_APPROVAL", "APPROVED"])("Reset is disabled with the stage reason while the unit is %s, and its handler never runs", async (stage) => {
        unitResponse = unitRead({ stage });
        const onResetWorkOrder = vi.fn();
        wrap(<Table row={{ ...base, work_order_priority: "PRIORITY", has_allocation: false }} onResetWorkOrder={onResetWorkOrder} />);
        await unitLoaded();

        openMenu("Aksi RM-001");

        const reset = await screen.findByRole("menuitem", { name: /^Reset/ });
        await waitFor(() => expect(reset.getAttribute("aria-disabled")).toBe("true"));
        expect(reset.textContent).toContain("Rekomendasi sudah diajukan");
        fireEvent.click(reset);
        expect(onResetWorkOrder).not.toHaveBeenCalled();
    });

    test("Reset is live for a WO with no allocation and runs its handler, which opens the existing Work Order dialog", async () => {
        const onResetWorkOrder = vi.fn();
        wrap(<Table row={{ ...base, work_order_priority: "PRIORITY", has_allocation: false }} onResetWorkOrder={onResetWorkOrder} />);
        await unitLoaded();

        openMenu("Aksi RM-001");
        fireEvent.click(await screen.findByRole("menuitem", { name: /^Reset/ }));

        expect(onResetWorkOrder).toHaveBeenCalledWith(expect.objectContaining({ item_id: "kain-katun" }));
    });
});

describe("ReasonMenuItem (DS-G05)", () => {
    test("shows the reason on the item and does not call its handler when disabled", async () => {
        const onSelect = vi.fn();
        wrap(<PriorityMenu variant="bulk" unit={UNIT} targets={[]}><ReasonMenuItem label="Hapus" reason="WO sudah punya alokasi PO" onSelect={onSelect} /></PriorityMenu>);
        await unitLoaded();

        openMenu("Aksi");
        fireEvent.click(await screen.findByRole("menuitem", { name: /^Hapus/ }));

        expect(screen.getAllByText("WO sudah punya alokasi PO").length).toBeGreaterThan(0);
        expect(onSelect).not.toHaveBeenCalled();
    });
});

function Direct({refresh, count=1}: {refresh: () => Promise<boolean>; count?: number}) {
    const [scope,setScope] = useState("test");
    const [version,setVersion] = useState(7);
    const action = useRmPriority(UNIT, unitResponse, scope, async () => {
        const ok = await refresh();
        if (ok) setVersion(8);
        return ok;
    });
    const targets = Array.from({length: count}, (_,i) => ({work_order_id:i+1,expected_version:version}));
    return <>
        <DirectPriority action={action} subject="RM-001" priority="NON_PRIORITY" targets={targets} />
        {action.retry && <Button disabled={action.pending} onClick={action.retry}>Retry</Button>}
        <Button onClick={() => setScope("other")}>Switch actor</Button>
        <Button onClick={() => action.apply(targets,"PRIORITY")}>Apply</Button>
    </>;
}

test.each(["missing grant","locked","legacy"])("direct Priority refuses writes for %s", state => {
    if (state === "missing grant") permission.keys.clear();
    if (state === "locked") unitResponse = unitRead({stage:"WAITING_APPROVAL"});
    if (state === "legacy") unitResponse = legacyUnit(false);
    wrap(<Direct refresh={vi.fn()}/>);
    const trigger = screen.queryByRole("button",{name:"Prioritas RM-001"});
    if (state === "missing grant") expect(trigger).toBeNull();
    else expect(trigger?.hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByText("Apply"));
    expect(patchCalls()).toHaveLength(0);
});

test.each([404,409])("direct Priority blocks after %i until a fresh version is available", async status => {
    const refresh = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    api.apiFetch.mockRejectedValueOnce(new ApiClientError(status,"Changed"));
    wrap(<Direct refresh={refresh}/>);
    fireEvent.click(screen.getByText("Apply"));
    const retry = await screen.findByRole("button",{name:"Retry"});
    await waitFor(() => expect(retry.hasAttribute("disabled")).toBe(false));
    expect(screen.getByRole("button",{name:"Prioritas RM-001"}).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByText("Apply"));
    expect(patchCalls()).toHaveLength(1);
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByText("Retry")).toBeNull());
    openMenu("Prioritas RM-001");
    fireEvent.click(await screen.findByRole("menuitem",{name:"Prioritas"}));
    await waitFor(() => expect(patchCalls()).toHaveLength(2));
    expect(patchCalls()[1]?.[1]).toMatchObject({json:{rows:[{work_order_id:1,expected_version:8}]}});
});

test("ignores a late Priority conflict after the actor changes", async () => {
    const refresh = vi.fn();
    const request = Promise.withResolvers<never>();
    api.apiFetch.mockReturnValueOnce(request.promise);
    wrap(<Direct refresh={refresh}/>);
    fireEvent.click(screen.getByText("Apply"));
    await waitFor(() => expect(patchCalls()).toHaveLength(1));
    fireEvent.click(screen.getByText("Switch actor"));
    request.reject(new ApiClientError(409,"Changed"));
    await waitFor(() => expect(screen.getByRole("button",{name:"Prioritas RM-001"}).hasAttribute("disabled")).toBe(false));
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.queryByText("Retry")).toBeNull();
});

test("direct Priority saves a versioned WO in two steps and refreshes rejected data", async () => {
    const refresh = vi.fn().mockResolvedValue(true);
    api.apiFetch.mockRejectedValueOnce(new ApiClientError(409, "Changed", { code:"STALE_RM_WORK_ORDER" }));
    wrap(<Direct refresh={refresh} />);
    openMenu("Prioritas RM-001");
    fireEvent.click(await screen.findByRole("menuitem", {name:"Prioritas"}));
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    expect(patchCalls()).toEqual([["/forecast/recommendation/work-orders/priority", {method:"PATCH", json:{
        unit: UNIT, rows:[{work_order_id:1,expected_version:7}], priority:"PRIORITY",
    }}]]);
});

test.each([[0,true],[1,false],[500,false],[501,true]] as const)("direct Priority with %i targets enforces the request boundary", (count,disabled) => {
    wrap(<Direct refresh={vi.fn()} count={count} />);
    expect(screen.getByRole("button", {name:"Prioritas RM-001"}).hasAttribute("disabled")).toBe(disabled);
});
