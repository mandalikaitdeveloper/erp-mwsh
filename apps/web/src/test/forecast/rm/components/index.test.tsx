// @vitest-environment jsdom
import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { simulateTabOrderFocus } from "../../keyboard";
import { ApiClientError } from "@/lib/api";
import { PERMISSIONS } from "@/shared/permissions";

const { KAIN_ID, OTHER_ID } = vi.hoisted(() => ({ KAIN_ID: "11111111-1111-4111-8111-111111111111", OTHER_ID: "22222222-2222-4222-8222-222222222222" }));
const planningMocks = vi.hoisted(() => ({
    denied: new Set<string>(),
    actor:"planner", refreshed:false, editable:false, write: vi.fn(),
    exportCsv: vi.fn(), printPdf: vi.fn(), visibility: vi.fn(),
    horizon: vi.fn().mockResolvedValue(undefined),
    search: {} as Record<string, string | number>, navigate: vi.fn(), fgActive: true, method: "MODEL" as "MODEL" | "PERCENTAGE",
    stage: undefined as "DRAFT" | "DIAJUKAN" | "DIRILIS" | undefined,
    /** The unit of the new flow in the stage Kosong Terkonfirmasi (T58, BR14, BR23). */
    confirmedEmpty: false,
    /** The unit of the new flow in the stage Menunggu Approval with a maker (T59: the dialogs and the Sheet button of the screen). */
    waitingApproval: false,
    /** A LEGACY unit that finished after the screen loaded (BR27, AC59). */
    legacyFinished: false,
    /** The unit read is a real query that an invalidation reads again (S2-R3-F5). */
    live: false,
    approveItemWorkOrder: vi.fn(),
}));
vi.mock("@/features/forecast/rm/sign-off/use.sign-off", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/rm/sign-off/use.sign-off")>()),
    useRmSignOff: (params: unknown) => ({ data: params && planningMocks.stage ? { stage: planningMocks.stage } : undefined, isLoading: false, isFetching: false, refetch: vi.fn() }),
}));
// The lock reads the unit of the Recommendation module. This list test checks the legacy stages, so the unit is a LEGACY unit with the faked stage (BR20).
vi.mock("@/features/forecast/recommendation/use.recommendation", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/features/forecast/recommendation/use.recommendation")>()),
    useActionRecommendationPriority: () => {
        const [isPending,setPending] = useState(false);
        return {isPending, mutate: (data: unknown, callbacks: {onSettled: () => void}) => {
            setPending(true);
            planningMocks.write(data,{...callbacks,onSettled: () => { setPending(false); callbacks.onSettled(); }});
        }};
    },
    useRecommendationUnit: (params: unknown) => {
        const read = () => params && planningMocks.editable ? newFlowUnit(planningMocks.refreshed ? {totals:{work_order_count:8,priority_count:4,non_priority_count:4}} : {}) : params && planningMocks.confirmedEmpty ? confirmedEmptyUnitRead({ kind: "RM_GROUP", key: "FFO", month: 1, year: 2026 })
            : params && planningMocks.waitingApproval
                ? newFlowUnit({ stage: "WAITING_APPROVAL", unit: { kind: "RM_GROUP", key: "FFO", month: 1, year: 2026 }, label: "FFO Januari 2026", ...withMaker("Rina PPIC") })
            : params && planningMocks.stage ? legacyUnit(planningMocks.legacyFinished, { stage: planningMocks.stage, unit: params }) : undefined;
        // T61 r3 (S2-R3-F5): with `live`, the unit is a real query, so an invalidation after a 409 reads it again and the screen follows.
        const live = useQuery({ queryKey: ["forecast.recommendation", "unit", params ?? "none"], queryFn: async () => read() ?? null, enabled: planningMocks.live && Boolean(params), staleTime: 0 });
        if (planningMocks.live) return { data: live.data ?? undefined, isLoading: live.isLoading, isError: false, isFetching: live.isFetching, refetch: live.refetch };
        return { data: read(), isLoading: false, isError: false, isFetching: false, refetch: vi.fn() };
    },
}));
vi.mock("@/features/auth/use.auth", () => ({ useAuthQuery: () => ({ user: { id: planningMocks.actor, profile: { first_name: "Test", last_name: "Planner" }, position: { name: "Planner" }, division: { name: "Operations" }, role: "staff" } }) }));
vi.mock("@/features/forecast/rm/use.planning-report", () => ({ useActionRmPlanningReport: () => ({ exportCsv: planningMocks.exportCsv, printPdf: planningMocks.printPdf, isPending: false }) }));
vi.mock("@/features/forecast/rm/use.planning", () => ({
    useActionRmPlanningHorizon: () => ({ mutateAsync: planningMocks.horizon, isPending: false }),
    useFormRmPlanningOverride: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningReset: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useActionRmPlanningVisibility: () => ({ mutate: planningMocks.visibility, isPending: false }),
}));
vi.mock("@tanstack/react-router", () => ({
    Link: ({ children }: { children: ReactNode }) => <span>{children}</span>,
    useNavigate: () => planningMocks.navigate,
    useSearch: () => planningMocks.search,
}));
vi.mock("@/features/forecast/rm/planning.service", () => ({ report: vi.fn() }));
vi.mock("@/features/item/category/category.service", () => ({
    list: vi.fn().mockResolvedValue([{ id: 1, slug: "botol", name: "Botol" }, { id: 2, slug: "kemasan", name: "Kemasan" }]),
}));
vi.mock("@/features/forecast/rm/buffer.service", () => ({
    list: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 100, query: {} }),
    active: vi.fn().mockResolvedValue(null),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
}));
vi.mock("@/features/auth/use.permissions", () => {
    const has = (key: string) => !planningMocks.denied.has(key);
    return { usePermissions: () => ({ has, hasAny: (keys: string[]) => keys.some(has), hasAll: (keys: string[]) => keys.every(has) }) };
});
vi.mock("@/features/forecast/settings/settings.service", () => ({
    getGlobalSettings: vi.fn().mockImplementation(async () => ({
        forecast_method: planningMocks.method,
        use_lead_time: false,
        sales_history_months: 6,
        safety_window_months: 12,
        fg_forecast_active: planningMocks.fgActive,
        auto_selection_metric: "MAE",
        auto_mape_threshold: null,
        updated_by: null,
        updated_at: new Date("2026-01-01"),
    })),
}));
vi.mock("@/features/forecast/rm/rm.service", () => ({
    list: vi.fn().mockResolvedValue({
        items: [{
            item_id: KAIN_ID, sku: "RM-001", name: "Kain Katun", item_type: "RM",
            z_value: 1.65, lead_time: 14, moq: 0, current_stock: 50, need_produce: 20,
            total_forecast: 100, safety_stock: 10, total_demand: 110, add_ss_ratio: 0,
            sales_history: [
                { month: 11, year: 2025, actual_sales: 80 },
                { month: 12, year: 2025, actual_sales: 90 },
                { month: 1, year: 2026, actual_sales: 100 },
            ],
            monthly_data: [{ month: 1, year: 2026, base_forecast: 100, final_forecast: 100, trend: "STABLE", status: "DRAFT", is_actionable: true, additional_ratio: 0, safety_stock_ratio: 0, add_ss_ratio: 0, system_ratio: 0, model_used: "HOLT_WINTERS", actual_sales: null, need_buy: true }],
            planning: { source: "FG_BOM", group: "FFO", supplier_priority_valid: true, purchase_category: "FRAGRANCE", work_order_id: 7, hidden_at: null, effective_horizon: 2, monthly: [{ month: 1, year: 2026, source_need: 100, effective_need: 100, override_need: null, locked: false }], safety_stock: 10, total_need: 100, total_need_two_months: 100, recommendation_quantity: 60 },
            safety_stock_summary: null,
            recipe_safety_stock_avg: 55.5,
            effective_safety_stock: 10,
            total_need: 100,
            total_need_horizon_effective: 1,
            net_stock: 40,
            open_po_quantity: 0,
            open_po_monthly: [],
            available_stock: 40,
            recommendation_quantity: 60,
            total_need_horizon: null,
            work_order_status: "DRAFT",
            work_order_quantity: 60,
            work_order_id: 7,
            work_order_version: 1,
            recommendation_correction: null,
        }],
        total: 1, page: 1, take: 25, query: {},
    }),
    run: vi.fn(), getRunStatus: vi.fn(), finalize: vi.fn(), unfinalize: vi.fn().mockResolvedValue({ count: 2 }), resetByRm: vi.fn(), bulkReset: vi.fn(), manualUpdate: vi.fn(), upsertSafetyRatio: vi.fn(),
    saveWorkOrder: vi.fn(), resetWorkOrder: vi.fn(), approveItemWorkOrder: planningMocks.approveItemWorkOrder,
    listOpenPo: vi.fn().mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} }),
}));

import { ForecastRmList } from "@/features/forecast/rm/components";
import { getGlobalSettings } from "@/features/forecast/settings/settings.service";
import * as rmService from "@/features/forecast/rm/rm.service";
import * as planningService from "@/features/forecast/rm/planning.service";
import { confirmedEmptyUnitRead } from "@/test/forecast/recommendation/print-unit.fixtures";
import { legacyUnit, newFlowUnit, withMaker } from "@/test/forecast/recommendation/unit-panel.fixtures";

function renderList() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return render(
        <QueryClientProvider client={qc}>
            <ForecastRmList />
        </QueryClientProvider>,
    );
}

describe("ForecastRmList", () => {
    // Restores the ResizeObserver stubs even when an assertion fails.
    afterEach(() => { vi.unstubAllGlobals(); });

    test.each([false, true])("shows the Master RM model in Model with FG active = %s (AC2)", async (fgActive) => {
        planningMocks.search = { start_month: 1, start_year: 2026 };
        planningMocks.fgActive = fgActive;
        try {
            renderList();
            await screen.findByText("RM-001");
            expect(await screen.findByText("Model · Holt-Winters")).toBeTruthy();
        } finally {
            planningMocks.fgActive = true;
        }
    });

    test("hides the Master RM model in Percentage (AC4)", async () => {
        planningMocks.search = { start_month: 1, start_year: 2026 };
        planningMocks.method = "PERCENTAGE";
        try {
            renderList();
            await screen.findByText("RM-001");
            expect(screen.queryByText("Model · Holt-Winters")).toBeNull();
        } finally {
            planningMocks.method = "MODEL";
        }
    });

    test.each(["VISIBLE", "HIDDEN"])("switches the %s list without adjust access or a visibility write", async visibility => {
        planningMocks.search = { group: "FFO", visibility };
        planningMocks.denied.add(PERMISSIONS.forecastRm.adjust);
        renderList();
        await screen.findByText("RM-001");
        const hidden = visibility === "HIDDEN";
        const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
        click("Pengaturan");
        const lists = within(screen.getByRole("group", { name: "Daftar RM" }));
        expect(lists.getByRole("button", { name: hidden ? "Tersembunyi" : "Rekomendasi", pressed: true })).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Sembunyikan RM|Tampilkan kembali RM|Atur horizon beberapa RM/ })).toBeNull();
        if (hidden) {
            click("Pengaturan");
            click("Kembali ke rekomendasi");
        } else click("Tersembunyi");
        expect(planningMocks.navigate.mock.calls.at(-1)?.[0].search(planningMocks.search))
            .toMatchObject({ group: "FFO", visibility: hidden ? "VISIBLE" : "HIDDEN", page: 1 });
        expect(planningMocks.visibility).not.toHaveBeenCalled();
    });

    test("offers bulk actions without table selection and hides an RM without a Work Order from the full scope", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList(); await screen.findByText("RM-001");
        expect(screen.queryByText(/Daftar bahan baku/)).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Pengaturan" }));
        const filters = screen.getByRole("group", { name: "Filter Forecast RM" });
        expect(within(filters).getByRole("button", { name: "Atur horizon beberapa RM" })).toBeTruthy();
        expect(within(filters).getByRole("group", { name: "Aksi bulk RM" })).toBeTruthy();
        expect(within(filters).queryByRole("button", { name: "Print PDF" })).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Sembunyikan RM" }));
        const dialog = screen.getByRole("dialog");
        expect(within(dialog).queryByText(/WO periode ini/)).toBeNull();
        expect(within(dialog).getByRole("searchbox", { name: "Cari item berdasarkan SKU atau nama" })).toBeTruthy();
        await waitFor(() => expect(within(dialog).getByRole("button", { name: "Pilih semua" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(within(dialog).getByRole("button", { name: "Pilih semua" }));
        fireEvent.click(within(dialog).getByRole("button", { name: "Lanjut" }));
        expect(planningMocks.visibility).toHaveBeenCalledWith({ item_ids: [KAIN_ID], month: 1, year: 2026, hidden: true });
    });
    test("the sticky toolbar compensates for the main padding in search and selection mode", async () => {
        planningMocks.search = { group: "FFO" };
        renderList();
        await screen.findByText("RM-001");
        const toolbar = screen.getByRole("textbox", { name: "Cari Forecast RM" }).closest(".sticky");
        expect(toolbar?.classList).toContain("-top-4");
        expect(toolbar?.classList).toContain("md:-top-6");
        expect(toolbar?.classList).toContain("bg-card");
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        expect(screen.getByText("1 dipilih").closest(".sticky")).toBe(toolbar);
        expect(toolbar?.classList).toContain("bg-muted");
    });

    test("retry keeps list criteria and the mounted toolbar after a load failure", async () => {
        planningMocks.search = {group:"FFO",search:"Kain",page:2};
        vi.mocked(rmService.list).mockRejectedValueOnce(new ApiClientError(500,"Unavailable"));
        renderList();
        const input = screen.getByRole("textbox",{name:"Cari Forecast RM"});
        const retry = await screen.findByRole("button",{name:/coba lagi/i});
        expect(screen.queryByText("Tidak ada RM yang sesuai filter")).toBeNull();
        fireEvent.click(retry);
        await screen.findByText("RM-001");
        expect(screen.getByRole("textbox",{name:"Cari Forecast RM"})).toBe(input);
        expect(vi.mocked(rmService.list).mock.calls.at(-1)?.[0]).toMatchObject({group:"FFO",search:"Kain",page:2});
    });

    test("card settings reverse the SKU sort and return to page one", async () => {
        planningMocks.search = {group:"FFO",sortBy:"sku",sortOrder:"asc",page:3};
        vi.stubGlobal("innerWidth",390);
        renderList();
        await screen.findByRole("article");
        fireEvent.click(screen.getByRole("button",{name:"Pengaturan"}));
        fireEvent.click(screen.getByRole("button",{name:"Urutkan SKU Z–A"}));
        const update = planningMocks.navigate.mock.calls.at(-1)?.[0].search;
        expect(update(planningMocks.search)).toMatchObject({sortBy:"sku",sortOrder:"desc",page:1});
    });

    describe.each([
        {left:["sku","name"],right:[], extra:false},
        {left:["sku","name"],right:["workorder","work_order_priority"], extra:false},
        {left:["sales-history"],right:["moq"], extra:true},
    ])("saved pins $left and $right without an explicit order", ({left,right,extra}) => {
        test.each(["Unduh CSV","Cetak PDF"])("%s moves only optional pins around the staging columns", async format => {
            planningMocks.search = {group:"FFO"};
            localStorage.setItem("rm-recommendation-table-v1-pinning", JSON.stringify({left,right}));
            renderList();
            await screen.findByText("RM-001");
            fireEvent.click(screen.getByRole("button",{name:"Unduh"}));
            fireEvent.click(screen.getByRole("button",{name:format}));
            const csv = format === "Unduh CSV";
            const report = csv ? planningMocks.exportCsv : planningMocks.printPdf;
            expect(report.mock.calls[0]?.[0].columnIds).toEqual([
                "sku","name",extra ? "sales-history" : "moq","recipe_safety_stock_avg","net_stock",
                ...(csv ? [] : ["current_stock"]),"current_stock_open_po",...(extra ? [] : ["sales-history"]),
                "lead_time","forecast-values","total_need","recommendation","open_po_monthly","total_po",
                "note","work_order_priority","workorder",...(csv ? ["recommendation_correction"] : []),
                ...(extra ? ["moq"] : []),
            ]);
        });
    });

    test("keeps a pinned monthly series once in the visible CSV order", async () => {
        planningMocks.search = {group:"FFO"};
        localStorage.setItem("rm-recommendation-table-v1-pinning", JSON.stringify({left:["sales-history"],right:[]}));
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button",{name:"Unduh"}));
        fireEvent.click(screen.getByRole("button",{name:"Unduh CSV"}));
        const ids: string[] = planningMocks.exportCsv.mock.calls[0]?.[0].columnIds;
        expect(ids.slice(0,3)).toEqual(["sku","name","sales-history"]);
        expect(ids.filter(id => id === "sales-history")).toHaveLength(1);
    });

    test("distinguishes a filter miss from a period without recommendations", async () => {
        const page = await rmService.list({});
        vi.mocked(rmService.list).mockResolvedValueOnce({...page,items:[],total:0});
        planningMocks.search = {group:"FFO",search:"unmatched"};
        renderList();
        expect(await screen.findByText("Tidak ada RM yang sesuai filter")).toBeTruthy();
        fireEvent.click(screen.getByRole("button",{name:"Reset Semua"}));
        expect(planningMocks.navigate).toHaveBeenCalledTimes(1);
    });

    test.each(["FFO","FP_LOCAL","FP_IMPORT","TESTER"])("uses scoped controls in %s and clears the previous actor's selection", async group => {
        planningMocks.search = {group};
        const client = new QueryClient({defaultOptions:{queries:{retry:false}}});
        const content = () => <QueryClientProvider client={client}><ForecastRmList/></QueryClientProvider>;
        const view = render(content());
        await screen.findByText("RM-001");
        expect(document.querySelector("[data-rm-group]")?.getAttribute("data-rm-group")).toBe(group);
        fireEvent.click(screen.getByRole("button",{name:"Filter"}));
        fireEvent.click(screen.getByRole("button",{name:"Batal"}));
        expect(planningMocks.navigate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("checkbox",{name:"Select row"}));
        expect(screen.getByText("1 dipilih")).toBeTruthy();
        planningMocks.actor = "other";
        view.rerender(content());
        expect(screen.queryByText("1 dipilih")).toBeNull();
        expect(screen.getByRole("button",{name:"Pengaturan"})).toBeTruthy();
    });
    test("two visible materials still preview the eight-WO unit and cancel without a post", async () => {
        const api = await import("@/lib/api");
        const calls = vi.spyOn(api,"apiFetch").mockResolvedValue({id:"7f6e5d4c-3b2a-4190-8f7e-6d5c4b3a2918",url:"https://files.example.com/sig.png",created_at:"2026-12-01T00:00:00.000Z"});
        try {
            planningMocks.editable = true;
            planningMocks.search = {group:"FFO",start_month:1,start_year:2027};
            const page = await rmService.list({});
            vi.mocked(rmService.list).mockResolvedValueOnce({...page,items:[page.items[0]!,{...page.items[0]!,sku:"RM-002",item_id:OTHER_ID}],total:2});
            renderList();
            await screen.findByText("RM-002");
            fireEvent.click(screen.getByRole("checkbox",{name:"Select all"}));
            expect(screen.getByText("2 dipilih")).toBeTruthy();
            const panel = screen.getByRole("region",{name:"Rekomendasi unit"});
            expect(within(panel).getByText("8 WO")).toBeTruthy();
            fireEvent.click(within(panel).getByRole("button",{name:"Ajukan"}));
            const dialog = screen.getByRole("dialog");
            expect(within(dialog).getByText("Ajukan Rekomendasi FFO Januari 2027?")).toBeTruthy();
            expect(await within(dialog).findByRole("img",{name:"Tanda tangan Anda"})).toBeTruthy();
            fireEvent.click(within(dialog).getByRole("button",{name:"Batal"}));
            expect(calls.mock.calls.some(([path]) => path.endsWith("/submit"))).toBe(false);
        } finally { calls.mockRestore(); }
    });
    test("phone downloads all five selections but only acts on two local versioned WOs", async () => {
        const page = await rmService.list({});
        const rows = Array.from({length:5},(_,index) => ({
            ...page.items[0]!, item_id: KAIN_ID.slice(0,-1)+index, sku:"SKU-"+index,
            work_order_id: index === 4 ? null : 10+index, work_order_version:index === 4 ? null : 3,
            work_order_priority:index === 4 ? null : "NON_PRIORITY" as const,
        }));
        planningMocks.editable = true;
        planningMocks.search = {group:"FFO",page:1,start_month:1,start_year:2026};
        const qc = new QueryClient({defaultOptions:{queries:{retry:false}}});
        const content = () => <QueryClientProvider client={qc}><ForecastRmList/></QueryClientProvider>;
        const click = (name:string|RegExp) => fireEvent.click(screen.getByRole("button",{name}));
        vi.stubGlobal("innerWidth",390);
        vi.mocked(rmService.list).mockResolvedValueOnce({...page,items:rows.slice(0,2),total:5});
        const view = render(content());
        await screen.findByRole("checkbox",{name:"Pilih SKU-0"});
        click("Pilih Semua");
        planningMocks.search = {...planningMocks.search,page:2};
        vi.mocked(rmService.list).mockResolvedValueOnce({...page,page:2,items:rows.slice(2),total:5});
        view.rerender(content());
        await screen.findByRole("checkbox",{name:"Pilih SKU-2"});
        expect(screen.getByRole("button",{name:"Aksi"}).hasAttribute("disabled")).toBe(true);
        click("Unduh");
        expect(screen.getByRole("button",{name:"Unduh CSV"}).hasAttribute("disabled")).toBe(false);
        click("Unduh");
        click("Pilih Semua");
        expect(screen.getByText("3 di sini · 2 di hlm. lain")).toBeTruthy();
        for (const report of ["Unduh CSV","Cetak PDF"]) {
            click("Unduh");
            click(report);
        }
        for (const action of [planningMocks.exportCsv,planningMocks.printPdf]) {
            expect(action).toHaveBeenCalledWith(expect.objectContaining({scope:"SELECTED",selectedItemIds:rows.map(r => r.item_id),
                columnIds:expect.arrayContaining(["net_stock","forecast-values","sales-history","open_po_monthly"])}));
        }
        click(/5 dipilih/);
        expect(screen.getByRole("button",{name:"Buka halaman"})).toBeTruthy();
        click("Hapus SKU-0 dari pilihan");
        expect(screen.getByText("RM terpilih (4)")).toBeTruthy();
        click("Close");
        click("Aksi");
        expect(screen.getByText("Prioritas · 2 WO di halaman ini")).toBeTruthy();
        click("Prioritaskan");
        expect(planningMocks.write).toHaveBeenCalledWith(expect.objectContaining({
            priority:"PRIORITY",rows:[{work_order_id:12,expected_version:3},{work_order_id:13,expected_version:3}],
        }),expect.anything());
        expect(screen.queryByText("4 dipilih")).toBeNull();
    });

    test("holds a single Prioritas write through resize and keeps the row selected on success", async () => {
        planningMocks.editable = true;
        planningMocks.search = {group:"FFO",page:1,start_month:1,start_year:2026};
        planningMocks.write.mockImplementationOnce(() => undefined);
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("checkbox",{name:"Select row"}));
        const action = () => screen.getByRole("button",{name:"Prioritas RM-001"});
        fireEvent.pointerDown(action(),{button:0,ctrlKey:false});
        fireEvent.click(await screen.findByRole("menuitem",{name:"Prioritas"}));
        vi.stubGlobal("innerWidth",767);
        fireEvent(window,new Event("resize"));
        expect(action().hasAttribute("disabled")).toBe(true);
        fireEvent.click(action());
        expect(planningMocks.write).toHaveBeenCalledTimes(1);
        const result = planningMocks.write.mock.calls[0]![1];
        planningMocks.refreshed = true;
        act(() => { result.onSuccess({updated_count:1}); result.onSettled(); });
        expect(screen.getByText("1 dipilih")).toBeTruthy();
        expect(action().hasAttribute("disabled")).toBe(false);
        expect(screen.getByText("4 Prioritas")).toBeTruthy();
        expect(screen.getByText("4 Nonprioritas")).toBeTruthy();
    });
    test.each(["Pin kiri", "Pin kanan"])("moves Work Order as one group with %s and resets the saved layout", async side => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        const key = "rm-recommendation-table-v1";
        localStorage.setItem(key + "-visibility", JSON.stringify({ moq: false }));
        localStorage.setItem(key + "-order", JSON.stringify(["total_need", "net_stock"]));
        localStorage.setItem(key + "-pinning", JSON.stringify({left:[], right:["workorder","work_order_priority"]}));
        const header = () => screen.getByRole("columnheader", { name: /^Work Order/ });
        const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
        const pin = (action: string) => {
            click("Atur pin Work Order");
            click(action + " Work Order");
        };
        const initial = renderList();
        await screen.findByText("RM-001");
        expect(header().dataset.pinSide).toBe("right");
        expect(header().querySelectorAll("[data-column-grip]")).toHaveLength(1);
        expect(header().querySelectorAll("[data-column-pin-trigger]")).toHaveLength(1);
        pin("Lepas pin");
        expect(header().dataset.pinSide).toBeUndefined();
        initial.unmount();
        renderList();
        await screen.findByText("RM-001");
        expect(header().dataset.pinSide).toBeUndefined();
        expect(screen.getByRole("columnheader", {name:"Detail"}).dataset.pinSide).toBe("right");
        expect(screen.queryByRole("button", { name: "Atur pin Detail" })).toBeNull();
        pin(side);
        expect(header().dataset.pinSide).toBe(side === "Pin kiri" ? "left" : "right");
        expect(screen.queryByRole("columnheader", { name: "MOQ" })).toBeNull();
        click("Pengaturan");
        click("Reset Tampilan");
        await waitFor(() => expect(header().dataset.pinSide).toBe("right"));
        expect(screen.getByRole("columnheader", {name:"Detail"}).dataset.pinSide).toBe("right");
        for (const name of ["SKU", "Nama"]) expect(screen.getByRole("columnheader",{name}).dataset.pinSide).toBe("left");
        expect(screen.getByRole("columnheader",{name:"MOQ"})).toBeTruthy();
        const restored = screen.getAllByRole("columnheader").map(column => column.dataset.columnId);
        expect(restored.slice(0,6)).toEqual(["select","sku","name","net_stock","forecast-values","total_need"]);
        expect(restored.slice(-2)).toEqual(["workorder","actions"]);
        expect(planningMocks.navigate).not.toHaveBeenCalled();
        expect(localStorage.getItem(key + "-order")).toBe("[]");
        expect(JSON.parse(localStorage.getItem(key + "-pinning")!)).toEqual({ left: [], right: ["workorder"] });
    });

    test("dragging Work Order to the center moves the full group and exports its fields once", async () => {
        planningMocks.search = {group:"FP_LOCAL"};
        renderList();
        await screen.findByText("RM-001");
        const group = screen.getByRole("columnheader", {name:/^Work Order/});
        const target = screen.getByRole("columnheader", {name:"MOQ"});
        fireEvent.dragStart(group);
        fireEvent.dragOver(target);
        fireEvent.drop(target);
        const moved = screen.getByRole("columnheader", {name:/^Work Order/});
        expect(moved.dataset.pinSide).toBeUndefined();
        expect(moved.nextElementSibling?.getAttribute("data-column-id")).toBe("moq");
        expect(screen.getByRole("columnheader",{name:"Detail"}).dataset.pinSide).toBe("right");
        fireEvent.click(screen.getByRole("button",{name:"Unduh"}));
        fireEvent.click(screen.getByRole("button",{name:"Unduh CSV"}));
        const ids: string[] = planningMocks.exportCsv.mock.calls[0]![0].columnIds;
        const position = ids.indexOf("moq");
        expect(ids.slice(position - 3, position)).toEqual(["work_order_priority","workorder","recommendation_correction"]);
        expect(new Set(ids).size).toBe(ids.length);
    });

    test("keeps create, missing priority, correction and review status aligned without a WO", async () => {
        const page = await rmService.list({});
        const row = {...page.items[0]!, work_order_id:null, work_order_version:null, work_order_status:null,
            work_order_quantity:null, recommendation_correction:{quantity:40,reason:"Sesuaikan jumlah",version:1,updated_by:null,updated_at:null}};
        vi.mocked(rmService.list).mockResolvedValueOnce({...page,items:[row]});
        planningMocks.search = { group:"FP_IMPORT", start_month:1, start_year:2026 };
        renderList();
        await screen.findByText("RM-001");
        const cell = document.querySelector<HTMLElement>('td[data-column-id="workorder"]')!;
        expect(within(cell).getByRole("button",{name:"Buat Workorder"})).toBeTruthy();
        expect(within(cell).getByText("—")).toBeTruthy();
        expect(within(cell).queryByText("Tanpa WO")).toBeNull();
        expect(within(cell).getByText("40")).toBeTruthy();
        expect(within(cell).getByText("Sesuaikan jumlah")).toBeTruthy();
        expect(within(cell).getByText("Koreksi")).toBeTruthy();
        fireEvent.click(screen.getByRole("button",{name:"Lihat rincian RM-001"}));
        const detail = within(await screen.findByRole("dialog",{name:/Rincian RM/}));
        for (const name of ["Qty WO","Prioritas","Status WO","Sesuaikan jumlah"]) expect(detail.getByText(name)).toBeTruthy();
    });

    test("opens Kolom by focus and pointer inside Pengaturan, hides MOQ and resets", async () => {
        planningMocks.search = {group:"FFO",start_month:1,start_year:2026};
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button",{name:"Pengaturan"}));
        const trigger = await screen.findByRole("button",{name:"Kolom"});
        fireEvent.focusIn(trigger);
        fireEvent.pointerDown(trigger,{pointerType:"mouse"});
        fireEvent.click(trigger);
        const toggle = await screen.findByRole("checkbox",{name:"MOQ"});
        fireEvent.click(toggle);
        expect(document.querySelector('th[data-column-id="moq"]')).toBeNull();
        fireEvent.click(screen.getByRole("button",{name:"Reset ke Default"}));
        expect(document.querySelector('th[data-column-id="moq"]')).toBeTruthy();
    });

    test("saves the preserved draft with the refreshed row version after a note conflict", async () => {
        planningMocks.search = {group:"FFO",start_month:1,start_year:2026};
        const page = await rmService.list({});
        const notes = await import("@/features/forecast/rm/note/rm-note.service");
        const save = vi.spyOn(notes,"save").mockRejectedValueOnce(new ApiClientError(409,"Changed"))
            .mockImplementation(() => new Promise(() => {}));
        try {
            renderList();
            fireEvent.click(await screen.findByRole("button",{name:"Tambah catatan"}));
            const text = await screen.findByRole("textbox",{name:"Catatan"});
            fireEvent.change(text,{target:{value:"Draf saya"}});
            const note = {text:"Catatan baru",version:3,updated_at:new Date(),updated_by:"planner"};
            vi.mocked(rmService.list).mockResolvedValueOnce({...page,items:[{...page.items[0]!,note}]});
            fireEvent.click(screen.getByRole("button",{name:"Simpan"}));
            await screen.findByText("Catatan baru");
            expect((text as HTMLTextAreaElement).value).toBe("Draf saya");
            fireEvent.click(screen.getByRole("button",{name:"Simpan"}));
            await waitFor(() => expect(save.mock.calls[1]?.[1]).toMatchObject({version:3,text:"Draf saya"}));
        } finally { save.mockRestore(); }
    });

    test.each(["Unduh CSV","Cetak PDF"])("%s follows a saved center order and hidden columns", async format => {
        planningMocks.search = {group:"FFO",start_month:1,start_year:2026};
        localStorage.setItem("rm-recommendation-table-v1-order", JSON.stringify(["total_need","moq","net_stock"]));
        localStorage.setItem("rm-recommendation-table-v1-visibility", JSON.stringify({moq:false}));
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button",{name:"Unduh"}));
        fireEvent.click(screen.getByRole("button",{name:format}));
        const report = format === "Unduh CSV" ? planningMocks.exportCsv : planningMocks.printPdf;
        const ids = report.mock.calls[0]?.[0].columnIds;
        expect(ids.slice(0,4)).toEqual(["sku","name","total_need","net_stock"]);
        expect(ids).not.toContain("moq");
    });

    test("shows gap and supplier evidence on the second card and preserves its note history", async () => {
        planningMocks.search = {group:"FFO",start_month:1,start_year:2026};
        const page = await rmService.list({});
        const row = page.items[0]!;
        const notes = await import("@/features/forecast/rm/note/rm-note.service");
        const mock = vi.spyOn(notes,"history").mockImplementation(() => new Promise(() => {}));
        vi.mocked(rmService.list).mockResolvedValueOnce({...page,total:2,items:[row,{
            ...row, item_id:OTHER_ID, sku:"RM-002", name:"Material Dua", prodev_reservation:4,
            planning:{...row.planning!,supplier_priority_valid:false},
            open_po_monthly:[{month:1,year:2026,quantity:40}],
            work_order_po_gaps:[{month:1,year:2026,po_quantity:40,work_order_quantity:100}],
        }]});
        const resize = (width:number) => { vi.stubGlobal("innerWidth",width); fireEvent(window,new Event("resize")); };
        try {
            resize(390);
            renderList();
            const second = await screen.findByRole("button",{name:"Lihat rincian RM-002"});
            expect(within(screen.getAllByRole("article")[1]!).getByText("Supplier prioritas tidak valid")).toBeTruthy();
            fireEvent.click(second);
            const sheet = screen.getByRole("dialog",{name:/Material Dua/});
            expect(within(sheet).getByText(/PO 40 · WO 100 · selisih -60/)).toBeTruthy();
            expect(within(sheet).getByText("Cadangan Prodev")).toBeTruthy();
            expect(within(sheet).getByText("Supplier prioritas tidak valid")).toBeTruthy();
            fireEvent.click(within(sheet).getByRole("button",{name:"Riwayat catatan"}));
            const history = screen.getByText("Riwayat Catatan — Material Dua");
            for (const width of [767,768,1023,1024,1023,768,767]) {
                resize(width);
                expect(screen.getByText("Riwayat Catatan — Material Dua")).toBe(history);
            }
            expect(mock).toHaveBeenCalledTimes(1);
            expect(mock.mock.calls[0]?.[0]).toBe(OTHER_ID);
        } finally { mock.mockRestore(); }
    });
    test("keeps detail and unsaved note through the card and table boundaries", async () => {
        planningMocks.search = {group:"FFO",start_month:1,start_year:2026};
        const resize = (width: number) => {
            vi.stubGlobal("innerWidth",width);
            fireEvent(window,new Event("resize"));
        };
        try {
            resize(390);
            renderList();
            const source = await screen.findByRole("button",{name:"Lihat rincian RM-001"});
            expect(screen.queryByRole("table")).toBeNull();
            fireEvent.click(screen.getByRole("checkbox",{name:"Pilih RM-001"}));
            expect(screen.queryByRole("dialog")).toBeNull();
            fireEvent.click(source);
            const sheet = screen.getByRole("dialog",{name:/Rincian RM/});
            expect(within(sheet).getByText(/Kebutuhan sumber 100/)).toBeTruthy();
            fireEvent.click(within(sheet).getByRole("button",{name:"Tambah catatan"}));
            const text = await screen.findByRole("textbox");
            fireEvent.change(text,{target:{value:"Belum disimpan"}});
            for (const width of [767,768,1023,1024,1023,768,767]) {
                resize(width);
                expect(screen.getByRole("textbox")).toBe(text);
                expect((text as HTMLTextAreaElement).value).toBe("Belum disimpan");
                expect(Boolean(document.querySelector("table"))).toBe(width >= 1024);
            }
        } finally { vi.unstubAllGlobals(); }
    });
    test("switches display, then removes a selected material without changing the report scope", async () => {
        planningMocks.search = {group:"FFO",start_month:1,start_year:2026};
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button",{name:"Pengaturan"}));
        fireEvent.click(screen.getByRole("button",{name:"Ringkas"}));
        expect(document.querySelector("[data-rm-group]")?.getAttribute("data-compact")).toBe("true");
        fireEvent.click(screen.getByRole("checkbox",{name:"Select row"}));
        expect(screen.getByText("1 di sini · 0 di hlm. lain")).toBeTruthy();
        fireEvent.click(screen.getByRole("button",{name:/1 dipilih/}));
        fireEvent.click(screen.getByRole("button",{name:"Hapus RM-001 dari pilihan"}));
        expect(screen.queryByText("1 dipilih")).toBeNull();
    });
    test("retains selected Hide RM action alongside bulk picker", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList(); await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
        const selectedTools = screen.getByRole("dialog",{name:"Unduh"});
        expect(within(selectedTools).getByRole("button", { name: "Unduh CSV" })).toBeTruthy();
        expect(within(selectedTools).getByRole("button", { name: "Cetak PDF" })).toBeTruthy();
        expect(screen.getAllByRole("button", { name: "Batalkan" })).toHaveLength(1);
        fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
        fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
        fireEvent.click(screen.getByRole("button", { name: "Sembunyikan RM (1)" }));
        expect(planningMocks.visibility.mock.calls[0]?.[0]).toEqual({ item_ids: [KAIN_ID], month: 1, year: 2026, hidden: true });
    });
    // wo-single-approval AC24, AC25 (2026-11-13): bulk approval returns to the toolbar; row review stays.
    test("offers Work Order approval from the selection toolbar and from row review", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.stage = "DRAFT";
        localStorage.setItem("rm-recommendation-table-v1-order", JSON.stringify(["sku", "moq", "bulk_approve", "recipe_safety_stock_avg"]));
        localStorage.setItem("rm-recommendation-table-v1-pinning", JSON.stringify({ left: ["sku", "moq", "bulk_approve"], right: [] }));
        renderList();
        await screen.findByText("RM-001");
        const table = screen.getByRole("table");
        expect(within(table).getAllByRole("checkbox")).toHaveLength(2);
        expect(within(table).getByRole("columnheader", { name: "MOQ" }).nextElementSibling?.getAttribute("data-column-id")).toBe("recipe_safety_stock_avg");
        fireEvent.click(within(table).getByRole("checkbox", { name: "Select row" }));
        fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
        expect(screen.getByRole("button",{name:"Unduh CSV"})).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
        fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
        const toolbar = within(screen.getByLabelText("Aksi RM terpilih"));
        expect(toolbar.getByRole("button", { name: "Setujui 1 WO" })).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
        expect(within(table).getByRole("checkbox", { name: "Select row" }).getAttribute("aria-checked")).toBe("true");
        fireEvent.click(within(table).getByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" }));
        const dialog = screen.getByRole("dialog", { name: "Tinjau Work Order Kain Katun" });
        expect(within(dialog).getByRole("button", { name: "Setujui WO" })).toBeTruthy();
    });
    // T61 r1 (R1-R1-F4, R3-R1-F2, BR21, BR27, AC59): the old approval controls open only for a legacy unit that is not finished.
    test.each([
        ["a unit of the new flow", () => { planningMocks.waitingApproval = true; }],
        ["a legacy unit that finished after the screen loaded", () => { planningMocks.stage = "DIRILIS"; planningMocks.legacyFinished = true; }],
        ["a unit that the screen has not read yet", () => {}],
    ])("hides bulk approval, row review, and the review dialog for %s", async (_name, arrange) => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        arrange();
        renderList();
        await screen.findByText("RM-001");
        const table = screen.getByRole("table");
        expect(within(table).queryByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" })).toBeNull();
        fireEvent.click(within(table).getByRole("checkbox", { name: "Select row" }));
        fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
        expect(within(screen.getByLabelText("Aksi RM terpilih")).queryByRole("button", { name: /^Setujui \d+ WO$/ })).toBeNull();
        expect(screen.queryByRole("dialog", { name: /Tinjau Work Order/ })).toBeNull();
    });
    test("bulk horizon picker preserves table selection and uses its explicit material targets", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList(); await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
        fireEvent.click(screen.getByText("Pilih RM lain secara terpisah"));
        fireEvent.click(screen.getByRole("button", { name: "Atur horizon beberapa RM" }));
        await within(screen.getByRole("dialog")).findByRole("button", { name: "Pilih semua" });
        await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Pilih semua" }).hasAttribute("disabled")).toBe(false));
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Pilih semua" }));
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Lanjut" }));
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "3 bulan" }));
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Simpan horizon" }));
        await waitFor(() => expect(planningMocks.horizon).toHaveBeenCalledWith({ item_ids: [KAIN_ID], total_need_horizon: 3 }));
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.getByRole("checkbox", { name: "Select row" }).getAttribute("aria-checked")).toBe("true");
    });
    test("bulk horizon includes material from another table page when selecting all", async () => {
        planningMocks.search = { group: "FP_IMPORT", start_month: 1, start_year: 2026, take: 1 };
        const page = await rmService.list({});
        const row = page.items[0]!;
        vi.mocked(rmService.list).mockResolvedValueOnce({ ...page, total: 2, take: 1 });
        vi.mocked(planningService.report).mockResolvedValue([row, { ...row, item_id: OTHER_ID, name: "Other Page", sku: "RM-002" }]);
        renderList(); await screen.findByText("RM-001");
        expect(screen.queryByText("RM-002")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Pengaturan" }));
        fireEvent.click(screen.getByRole("button", { name: "Atur horizon beberapa RM" }));
        const picker = screen.getByRole("dialog");
        await within(picker).findByText("RM-002");
        fireEvent.click(within(picker).getByRole("button", { name: "Pilih semua" }));
        expect(within(picker).getByText("2 dari 2 item dipilih")).toBeTruthy();
        fireEvent.click(within(picker).getByRole("button", { name: "Lanjut" }));
        fireEvent.click(screen.getByRole("button", { name: "3 bulan" }));
        fireEvent.click(screen.getByRole("button", { name: "Simpan horizon" }));
        await waitFor(() => expect(planningMocks.horizon).toHaveBeenCalledWith({ item_ids: [KAIN_ID, OTHER_ID], total_need_horizon: 3 }));
        expect(planningService.report).toHaveBeenCalledWith(expect.objectContaining({ group: "FP_IMPORT" }));
        expect(planningService.report).toHaveBeenCalledWith(expect.not.objectContaining({ page: expect.anything(), take: expect.anything() }));
    });
    beforeEach(() => {
        vi.clearAllMocks(); localStorage.clear();
        planningMocks.denied.clear();
        planningMocks.actor = "planner";
        planningMocks.refreshed = false;
        planningMocks.editable = false;
        planningMocks.write.mockImplementation((_data,cb) => { cb.onSuccess({updated_count:2}); cb.onSettled(); }); planningMocks.search = {}; planningMocks.fgActive = true; planningMocks.confirmedEmpty = false; planningMocks.waitingApproval = false;
        planningMocks.stage = undefined; planningMocks.legacyFinished = false; planningMocks.live = false; planningMocks.approveItemWorkOrder.mockReset();
        vi.mocked(planningService.report).mockImplementation(async () => (await rmService.list({})).items);
    });
    test("master RM restores engine forecast cells without recommendation overlays", async () => {
        planningMocks.fgActive = false;
        planningMocks.search = { start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");
        const headers = screen.getAllByRole("columnheader").map(header => header.textContent);
        expect(headers.some(header => header?.includes("Grup Supplier"))).toBe(false);
        expect(headers.some(header => header?.includes("Benchmark 2 Bulan"))).toBe(false);
        for (const label of ["Total Need", "Rekomendasi", "Workorder", "Net Stock", "Open PO", "Total PO"]) {
            expect(headers.some(header => header?.includes(label))).toBe(false);
        }
        expect(screen.queryByRole("button", { name: /^Ubah kebutuhan/ })).toBeNull();
        expect(screen.queryByLabelText("Horizon Open PO")).toBeNull();
        expect((await screen.findAllByRole("button", { name: /^NEED BUY Forecast/ })).length).toBeGreaterThan(0);
    });
    test("AC13 T2: the Safety Stock hint opens through ForecastRmList with FG Forecast active", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.fgActive = true;
        // The tooltip popper measures itself; jsdom has no ResizeObserver.
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        renderList();
        await screen.findByText("RM-001");
        const trigger = screen.getByRole("button", { name: "Lihat formula Safety Stock" });
        await simulateTabOrderFocus(trigger);
        const text = (await screen.findByRole("tooltip")).textContent ?? "";
        expect(text).toContain("Aturan ini berlaku saat FG Forecast aktif untuk FG Model biasa");
        expect(text).toContain("Pada bulan lain, safety FG memakai Safety Stock FC bulan itu.");
        expect(text).toContain("Nilai berasal dari backend.");
        await act(async () => { trigger.blur(); });
    });
    test("recommendations follow the responsive column order and per-row horizon targets only that RM", async () => {
        planningMocks.search = { group: "FFO" };
        renderList();
        await screen.findByText("RM-001");
        expect(screen.getByRole("heading", { name: "Rekomendasi FFO" })).toBeTruthy();
        // No legend line between the filter panel and the table.
        expect(screen.queryByText(/Needs Buy: latar abu/)).toBeNull();
        const headers = screen.getAllByRole("columnheader").map(header => header.textContent);
        for (const label of ["SKU", "Nama", "MOQ", "Safety Stock", "Net Stock", "Needs Buy", "Total Need", "Rekomendasi", "Open PO", "Work Order"]) expect(headers.some(header => header?.includes(label))).toBe(true);
        const positions = ["SKU", "Nama", "Net Stock", "Needs Buy", "Total Need", "Rekomendasi", "MOQ", "Safety Stock", "Stok + Open PO", "Sales History", "LT", "Open PO", "Total Open PO", "Work Order", "Detail"].map(label => headers.findIndex(header => header?.startsWith(label)));
        expect(positions.every(position => position >= 0)).toBe(true);
        expect(positions).toEqual([...positions].sort((a, b) => a - b));
        const group = screen.getByRole("columnheader",{name:/^Work Order/});
        expect(group.dataset.pinSide).toBe("right");
        expect(group.textContent).toBe("Work OrderQtyPrioritasKoreksiStatus");
        expect(screen.getByRole("columnheader",{name:"Detail"}).dataset.pinSide).toBe("right");
        expect(screen.queryByRole("button",{name:/Atur pin (Qty WO|Prioritas|Koreksi|Status WO)/})).toBeNull();
        for (const label of ["SKU","Nama"]) expect(screen.getByRole("columnheader",{name:label}).dataset.pinSide).toBe("left");
        expect(headers.some(header => header?.includes("MAPE"))).toBe(false);
        expect(headers.some(header => header?.includes("Total Fc"))).toBe(false);
        fireEvent.click(screen.getByRole("button", { name: "Ubah horizon Total Need Kain Katun" }));
        expect(screen.getByLabelText<HTMLInputElement>("Horizon (bulan)").value).toBe("2");
        fireEvent.change(screen.getByLabelText("Horizon (bulan)"), { target: { value: "3" } });
        fireEvent.click(screen.getByRole("button", { name: "Simpan horizon" }));
        await waitFor(() => expect(planningMocks.horizon).toHaveBeenCalledWith({ item_ids: [KAIN_ID], total_need_horizon: 3 }));
    });
    test("recommendation needs tile opens override and zero Open PO opens existing detail", async () => {
        planningMocks.search = { group: "FP_LOCAL", start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button", { name: "Ubah kebutuhan Kain Katun Jan 2026" }));
        expect(screen.getByRole("dialog")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        fireEvent.click(screen.getByRole("button", { name: "Open PO Kain Katun Jan 2026: 0" }));
        expect(screen.getByRole("dialog")).toBeTruthy();
    });
    test("recommendation export preserves the staging default order without engine columns", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
        const csv = screen.getByRole("button", { name: "Unduh CSV" });
        await waitFor(() => expect(csv.hasAttribute("disabled")).toBe(false));
        fireEvent.click(csv);
        const options = planningMocks.exportCsv.mock.calls[0]?.[0];
        expect(options.query.group).toBe("FFO");
        expect(options.columnIds.slice(0, 4)).toEqual(["sku", "name", "moq", "recipe_safety_stock_avg"]);
        expect(options.columnIds).not.toContain("safety_stock_outlet");
        expect(options.columnIds).not.toContain("total_safety_stock");
        expect(options.columnIds).not.toContain("mape");
        expect(options.columnIds).not.toContain("total_forecast");
        // The "Work Order" group header is not a report column; its leaf columns are.
        expect(options.columnIds).toEqual(expect.arrayContaining(["workorder", "recommendation_correction"]));
        expect(options.columnIds).not.toContain("work_order");
    });

    test("recommendation PDF always includes physical stock", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
        const print = screen.getByRole("button", { name: "Cetak PDF" });
        await waitFor(() => expect(print.hasAttribute("disabled")).toBe(false));
        fireEvent.click(print);
        const options = planningMocks.printPdf.mock.calls[0]?.[0];
        expect(options.query.group).toBe("FFO");
        expect(options.columnIds.slice(0, 4)).toEqual(["sku", "name", "moq", "recipe_safety_stock_avg"]);
        expect(options.columnIds.indexOf("current_stock")).toBe(options.columnIds.indexOf("net_stock") + 1);
        // The correction is a Purchasing note: the PDF leaves it out, the CSV keeps it.
        expect(options.columnIds).toContain("workorder");
        expect(options.columnIds).not.toContain("recommendation_correction");
    });

    // BR14, BR23: a unit in the stage Kosong Terkonfirmasi has no rows, and its print still shows the three boxes and the note.
    test("Print PDF stays enabled for a CONFIRMED_EMPTY unit with no rows, and CSV stays disabled", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.confirmedEmpty = true;
        const page = await rmService.list({});
        vi.mocked(rmService.list).mockResolvedValue({ ...page, items: [], total: 0 });
        try {
            renderList();
            await screen.findByRole("region", { name: "Rekomendasi unit" });
            fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
        const print = screen.getByRole("button", { name: "Cetak PDF" });
            await waitFor(() => expect(print.hasAttribute("disabled")).toBe(false));
            expect(screen.getByRole("button", { name: "Unduh CSV" }).hasAttribute("disabled")).toBe(true);
            fireEvent.click(print);
            expect(planningMocks.printPdf).toHaveBeenCalledTimes(1);
        } finally {
            vi.mocked(rmService.list).mockResolvedValue(page);
        }
    });

    // T59 sweep, ui.md → Unit panel and Header button "Persetujuan" (AC7, AC17): the screen mounts the dialogs and the Sheet button.
    test("the unit panel of the RM screen opens its Tolak dialog and the header holds the button Persetujuan", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.waitingApproval = true;
        renderList();
        const panel = await screen.findByRole("region", { name: "Rekomendasi unit" });

        fireEvent.click(within(panel).getByRole("button", { name: "Tolak" }));

        expect(await screen.findByRole("dialog", { name: "Tolak Rekomendasi FFO Januari 2026?" })).toBeTruthy();
        // The dialog hides the page from the accessibility tree: the header button is read by its text.
        expect(screen.getByText("Persetujuan")).toBeTruthy();
    });

    test("Persetujuan opens the Sheet for the read month of the screen", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");

        fireEvent.click(screen.getByRole("button", { name: "Persetujuan" }));

        const sheet = await screen.findByRole("dialog", { name: "Persetujuan Rekomendasi" });
        expect(within(sheet).getByRole("button", { name: /^Bulan: Januari 2026$/ })).toBeTruthy();
    });

    test("the Master RM screen without a group has no Persetujuan button", async () => {
        planningMocks.search = { start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");

        expect(screen.queryByRole("button", { name: "Persetujuan" })).toBeNull();
    });

    test("Print PDF stays disabled for a unit with no rows that is not confirmed empty", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        const page = await rmService.list({});
        vi.mocked(rmService.list).mockResolvedValue({ ...page, items: [], total: 0 });
        try {
            renderList();
            fireEvent.click(screen.getByRole("button", { name: "Unduh" }));
        await waitFor(() => expect(screen.getByRole("button", { name: "Cetak PDF" })).toBeTruthy());
            await waitFor(() => expect(rmService.list).toHaveBeenCalled());
            expect(screen.getByRole("button", { name: "Cetak PDF" }).hasAttribute("disabled")).toBe(true);
        } finally {
            vi.mocked(rmService.list).mockResolvedValue(page);
        }
    });

    test("reports selected rows with persisted visible column order and preparer", async () => {
        localStorage.setItem("forecast-rm-table-v2-order", JSON.stringify(["name", "sku", "total_need"]));
        localStorage.setItem("forecast-rm-table-v2-visibility", JSON.stringify({ total_need: false }));
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        const csv = screen.getByRole("button", { name: "CSV" });
        await waitFor(() => expect(csv.hasAttribute("disabled")).toBe(false));
        fireEvent.click(csv);
        const options = planningMocks.exportCsv.mock.calls[0]?.[0];
        expect(options.selectedItemIds).toEqual([]);
        expect(options.columnIds.slice(0, 2)).toEqual(["name", "sku"]);
        expect(options.columnIds).not.toContain("total_need");
        expect(options.preparedBy.fullName).toBe("Test Planner");
    });

    test("clears selection and horizon dialog when period scope changes", async () => {
        planningMocks.search = { group: "FFO" };
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const view = render(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
        fireEvent.click(screen.getByRole("button", { name: "Atur horizon" }));
        expect(screen.getByRole("dialog")).toBeTruthy();
        planningMocks.search = { start_month: 2, start_year: 2026 };
        view.rerender(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        expect(screen.queryByRole("button", { name: "Atur horizon" })).toBeNull();
    });
    test("Status WO filter sends work_order_review and resets with the other filters", async () => {
        // The SelectFilter popover measures itself; jsdom has no ResizeObserver.
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        Element.prototype.scrollIntoView = vi.fn();
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button", { name: "Filter" }));
        fireEvent.click(screen.getByRole("combobox", { name: "Filter Status WO" }));
        fireEvent.click(await screen.findByRole("option", { name: "Koreksi" }));
        expect(planningMocks.navigate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "Terapkan" }));
        expect(planningMocks.navigate).toHaveBeenCalledWith(expect.objectContaining({ search: expect.any(Function) }));
        const update = planningMocks.navigate.mock.calls.at(-1)?.[0].search as (prev: Record<string, unknown>) => Record<string, unknown>;
        expect(update({ group: "FFO", page: 3 })).toMatchObject({ work_order_review: "CORRECTION", page: 1 });
        vi.unstubAllGlobals();
    });

    // T61 r2 (R3-R2-F6, BR27, AC59): the unit finishes after the screen loaded and the dialog is already open; the refresh after the
    // 409 closes it, and the toolbar and the review button leave with it.
    test("closes an open Work Order review dialog when the unit read says that the legacy unit finished", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.stage = "DRAFT";
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const view = render(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" }));
        expect(screen.getByRole("dialog", { name: /Tinjau Work Order Kain Katun/ })).toBeTruthy();

        planningMocks.stage = "DIRILIS";
        planningMocks.legacyFinished = true;
        view.rerender(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);

        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tinjau Work Order/ })).toBeNull());
        expect(screen.queryByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" })).toBeNull();
    });

    // T61 r3 (S2-R3-F5): the action in the dialog answers 409 RECOMMENDATION_LEGACY_CLOSED; the hook reads the unit again and the dialog follows.
    test("a 409 RECOMMENDATION_LEGACY_CLOSED from the approve in the review dialog reads the unit again and closes the dialog", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.stage = "DRAFT";
        planningMocks.live = true;
        planningMocks.approveItemWorkOrder.mockImplementation(async () => {
            // The server finished the legacy unit: the next read of the unit says so.
            planningMocks.stage = "DIRILIS";
            planningMocks.legacyFinished = true;
            throw new ApiClientError(409, "server text", { code: "RECOMMENDATION_LEGACY_CLOSED" });
        });
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        render(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await screen.findByText("RM-001");
        fireEvent.click(await screen.findByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" }));
        const dialog = screen.getByRole("dialog", { name: /Tinjau Work Order Kain Katun/ });

        fireEvent.click(within(dialog).getByRole("button", { name: "Setujui WO" }));

        await waitFor(() => expect(planningMocks.approveItemWorkOrder).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.queryByRole("dialog", { name: /Tinjau Work Order/ })).toBeNull());
        expect(screen.queryByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" })).toBeNull();
    });

    test("closes the Work Order review dialog when the period scope changes, and keeps it closed after", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        // The old review opens only for a legacy unit that has not finished (T61 r1, BR27).
        planningMocks.stage = "DRAFT";
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const view = render(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button", { name: "Approve atau koreksi Work Order Kain Katun" }));
        expect(screen.getByRole("dialog", { name: /Tinjau Work Order Kain Katun/ })).toBeTruthy();
        planningMocks.search = { group: "FFO", start_month: 2, start_year: 2026 };
        view.rerender(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
        // The same slug in the next context must not reopen the dialog.
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        view.rerender(<QueryClientProvider client={qc}><ForecastRmList /></QueryClientProvider>);
        await screen.findByText("RM-001");
        expect(screen.queryByRole("dialog")).toBeNull();
    });
    test("hides header and row run buttons when FG forecast is active", async () => {
        renderList();
        const code = await screen.findByText("RM-001");
        expect(screen.queryByRole("button", { name: "Run Forecast" })).toBeNull();
        expect(within(code.parentElement!).queryByRole("button")).toBeNull();
    });

    test.each(["DIAJUKAN", "DIRILIS"] as const)("disables both Hapus Forecast entries with the lock hint while the unit is %s (BR22, AC40)", async (stage) => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.stage = stage;
        const settings = await getGlobalSettings();
        vi.mocked(getGlobalSettings).mockResolvedValue({ ...settings, fg_forecast_active: false });
        try {
            renderList(); await screen.findByText("RM-001");
            fireEvent.click(screen.getByRole("button", { name: "Pengaturan" }));
        const header = screen.getByRole("button", { name: "Hapus Forecast" });
            expect((header as HTMLButtonElement).disabled).toBe(true);
            expect(screen.getByText("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.")).toBeTruthy();
            fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
            fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
        const toolbarReset = within(screen.getByLabelText("Aksi RM terpilih")).getByRole("button", { name: "Hapus Forecast" });
            expect((toolbarReset as HTMLButtonElement).disabled).toBe(true);
        } finally {
            planningMocks.stage = undefined;
            vi.mocked(getGlobalSettings).mockResolvedValue(settings);
        }
    });

    test("keeps both Hapus Forecast entries enabled while the unit is DRAFT (BR22)", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.stage = "DRAFT";
        const settings = await getGlobalSettings();
        vi.mocked(getGlobalSettings).mockResolvedValue({ ...settings, fg_forecast_active: false });
        try {
            renderList(); await screen.findByText("RM-001");
            fireEvent.click(screen.getByRole("button", { name: "Pengaturan" }));
        expect((screen.getByRole("button", { name: "Hapus Forecast" }) as HTMLButtonElement).disabled).toBe(false);
            expect(screen.queryByText("Rekomendasi sudah diajukan. Batalkan tanda tangan dulu.")).toBeNull();
            fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
            fireEvent.click(screen.getByRole("button", { name: "Aksi" }));
        const toolbarReset = within(screen.getByLabelText("Aksi RM terpilih")).getByRole("button", { name: "Hapus Forecast" });
            expect((toolbarReset as HTMLButtonElement).disabled).toBe(false);
            fireEvent.click(toolbarReset);
            const dialog = within(await screen.findByRole("dialog", { name: "Hapus Forecast?" }));
            expect(dialog.getByText("Hapus forecast dan safety stock untuk 1 RM mulai Januari 2026?")).toBeTruthy();
            expect(dialog.getByText(/tidak bisa dibatalkan/)).toBeTruthy();
            fireEvent.click(dialog.getByRole("button", { name: "Batal" }));
            expect(rmService.bulkReset).not.toHaveBeenCalled();
        } finally {
            planningMocks.stage = undefined;
            vi.mocked(getGlobalSettings).mockResolvedValue(settings);
        }
    });

    // The unit lock never reaches the row "Reset Forecast": the Recommendation (unit) table has no such action, the Master RM table has no unit.
    test.each(["DRAFT", "DIAJUKAN", "DIRILIS"] as const)("a Recommendation unit table in stage %s has no row Reset Forecast (BR22)", async (stage) => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.stage = stage;
        const settings = await getGlobalSettings();
        vi.mocked(getGlobalSettings).mockResolvedValue({ ...settings, fg_forecast_active: false });
        try {
            renderList(); await screen.findByText("RM-001");
            expect(screen.queryByRole("button", { name: "Reset Forecast" })).toBeNull();
        } finally {
            planningMocks.stage = undefined;
            vi.mocked(getGlobalSettings).mockResolvedValue(settings);
        }
    });

    test("the Master RM table (no unit, never locked) keeps the row Reset Forecast enabled", async () => {
        planningMocks.search = { start_month: 1, start_year: 2026 };
        planningMocks.stage = "DIAJUKAN";
        const settings = await getGlobalSettings();
        vi.mocked(getGlobalSettings).mockResolvedValue({ ...settings, fg_forecast_active: false });
        try {
            renderList(); await screen.findByText("RM-001");
            expect((screen.getByRole("button", { name: "Reset Forecast" }) as HTMLButtonElement).disabled).toBe(false);
        } finally {
            planningMocks.stage = undefined;
            vi.mocked(getGlobalSettings).mockResolvedValue(settings);
        }
    });

    test("shows header and row run buttons when FG forecast is inactive", async () => {
        const settings = await getGlobalSettings();
        vi.mocked(getGlobalSettings).mockResolvedValueOnce({ ...settings, fg_forecast_active: false });
        renderList();
        const code = await screen.findByText("RM-001");
        expect(screen.getByRole("button", { name: "Run Forecast" })).toBeTruthy();
        expect(within(code.parentElement!).getByRole("button")).toBeTruthy();
    });

    test("hides the buffer chip while FG forecast is active", async () => {
        renderList();
        await screen.findByText("RM-001");
        expect(screen.queryByText("Tanpa buffer")).toBeNull();
    });

    test("shows the buffer chip while FG forecast is inactive", async () => {
        const settings = await getGlobalSettings();
        vi.mocked(getGlobalSettings).mockResolvedValueOnce({ ...settings, fg_forecast_active: false });
        renderList();
        expect(await screen.findByText("Tanpa buffer")).toBeTruthy();
    });

    test("renders the RM row from the list query", async () => {
        renderList();
        expect(await screen.findByText("Kain Katun")).toBeTruthy();
        expect(screen.getByText("RM-001")).toBeTruthy();
    });

    test("renders the page heading", async () => {
        renderList();
        expect(await screen.findByRole("heading", { name: "Master RM" })).toBeTruthy();
    });

    test.each(["Kunci Periode", "Buka Kunci"])("period action menu opens %s for the month even with a selection", async action => {
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        renderList();
        await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("checkbox", { name: "Select row" }));
        const trigger = screen.getByRole("button", { name: "Kunci" });
        fireEvent.keyDown(trigger, { key: "Enter" });
        const items = await screen.findAllByRole("menuitem");
        expect(items.map(item => item.textContent)).toEqual(["Kunci Periode", "Buka Kunci"]);
        fireEvent.click(screen.getByRole("menuitem", { name: action }));
        expect(await screen.findByRole("dialog", { name: new RegExp("^" + action) })).toBeTruthy();
        expect(rmService.finalize).not.toHaveBeenCalled();
        expect(rmService.unfinalize).not.toHaveBeenCalled();
        if (action === "Buka Kunci") {
            fireEvent.click(screen.getByRole("button", {name: "Buka Kunci"}));
            await waitFor(() => expect(rmService.unfinalize).toHaveBeenCalledWith({ month: 1, year: 2026 }));
        } else {
            fireEvent.keyDown(screen.getByRole("dialog"), {key: "Escape"});
        }
        await waitFor(() => expect(document.activeElement === trigger).toBe(true));
    });

    test.each(["Kunci Periode", "Buka Kunci", "none"])("period action follows the single grant or hides with %s", async action => {
        planningMocks.search = { group: "FFO" };
        if (action !== "Kunci Periode") planningMocks.denied.add(PERMISSIONS.forecastRm.finalize);
        if (action !== "Buka Kunci") planningMocks.denied.add(PERMISSIONS.forecastRm.unfinalize);
        renderList();
        await screen.findByText("RM-001");
        expect(screen.queryByRole("button", { name: "Kunci" })).toBeNull();
        const actions = screen.queryAllByRole("button", { name: /^(Kunci Periode|Buka Kunci)$/ });
        expect(actions).toHaveLength(action === "none" ? 0 : 1);
        if (action !== "none") {
            fireEvent.click(screen.getByRole("button", { name: action }));
            expect(await screen.findByRole("dialog", { name: new RegExp("^" + action) })).toBeTruthy();
        } else {
            fireEvent.click(screen.getByRole("button", { name: "Pengaturan" }));
            expect(screen.queryByText(/^(Kunci Periode|Buka Kunci)$/)).toBeNull();
        }
    });

    test("Unfinalize Periode confirms and sends the selected period", async () => {
        planningMocks.search = { start_month: 1, start_year: 2026 };
        renderList(); await screen.findByText("RM-001");
        fireEvent.click(screen.getByRole("button", { name: /unfinalize periode/i }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: /unfinalize periode/i }));
        await waitFor(() => expect(rmService.unfinalize).toHaveBeenCalledWith({ month: 1, year: 2026 }));
    });

    test("renders the Open PO horizon control", async () => {
        planningMocks.search = { group: "FFO" };
        renderList();
        fireEvent.click(screen.getByRole("button",{name:"Pengaturan"}));
        expect(await screen.findByLabelText("Horizon Open PO")).toBeTruthy();
    });

    test.each([390, 1440])("keeps the period accessible without approval permission at %i px", async width => {
        vi.stubGlobal("innerWidth", width);
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        planningMocks.denied.add(PERMISSIONS.forecastRm.approve);
        renderList();
        const period = await screen.findByRole("button", { name: "Januari 2026" });
        expect(await screen.findByRole("combobox", { name: "Baris per Halaman" })).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Persetujuan" })).toBeNull();
        fireEvent.click(period);
        expect(screen.getByLabelText("Bulan")).toBeTruthy();
        expect(screen.queryByRole("button", { name: "Persetujuan" })).toBeNull();
    });

    test("narrow monthly trigger accepts focus and returns to the trigger after Escape", async () => {
        vi.stubGlobal("innerWidth",390);
        planningMocks.search = {group:"FFO",start_month:1,start_year:2026};
        renderList();
        const period = await screen.findByRole("button",{name:/Januari 2026/i});
        expect(period).toBeTruthy();
        const trigger = await screen.findByRole("button",{name:"Persetujuan"});
        await simulateTabOrderFocus(trigger);
        fireEvent.click(trigger);
        const sheet = await screen.findByRole("dialog",{name:"Persetujuan Rekomendasi"});
        fireEvent.keyDown(sheet,{key:"Escape"});
        await waitFor(() => expect(document.activeElement === trigger).toBe(true));
    });

    test("selection review returns focus to the count after Escape", async () => {
        planningMocks.search = {group:"FFO"};
        renderList();
        fireEvent.click(await screen.findByRole("checkbox",{name:"Select row"}));
        const count = screen.getByRole("button",{name:/1 dipilih/});
        fireEvent.click(count);
        fireEvent.keyDown(await screen.findByRole("dialog",{name:/RM terpilih/}),{key:"Escape"});
        await waitFor(() => expect(document.activeElement === count).toBe(true));
    });

    test.each(["Unduh CSV","Cetak PDF"])("%s respects hidden legacy WO fields despite fixed on-screen controls", async format => {
        planningMocks.search = {group:"FFO"};
        localStorage.setItem("rm-recommendation-table-v1-visibility",JSON.stringify({workorder:false,work_order_priority:false}));
        renderList();
        await screen.findByText("RM-001");
        const group = screen.getByRole("columnheader",{name:/^Work Order/});
        for (const name of ["Qty","Prioritas"]) expect(within(group).getByText(name)).toBeTruthy();
        fireEvent.click(screen.getByRole("button",{name:"Unduh"}));
        fireEvent.click(screen.getByRole("button",{name:format}));
        const ids = (format === "Unduh CSV" ? planningMocks.exportCsv : planningMocks.printPdf).mock.calls[0]?.[0].columnIds;
        expect(ids).toContain("net_stock");
        expect(ids).not.toContain("workorder");
        expect(ids).not.toContain("work_order_priority");
        expect(ids.includes("recommendation_correction")).toBe(format === "Unduh CSV");
    });

    test("a saved order keeps report pins when a narrow center suspends them", async () => {
        planningMocks.search = {group:"FFO"};
        localStorage.setItem("rm-recommendation-table-v1-order",JSON.stringify(["moq","sales-history","total_need"]));
        localStorage.setItem("rm-recommendation-table-v1-pinning",JSON.stringify({left:["sales-history"],right:[]}));
        const width = vi.spyOn(Element.prototype,"clientWidth","get").mockReturnValue(198);
        try {
            renderList();
            await screen.findByText("RM-001");
            expect(document.querySelector("th[data-column-id=sales-history]")?.getAttribute("data-pin-side")).toBeNull();
            fireEvent.click(screen.getByRole("button",{name:"Unduh"}));
            fireEvent.click(screen.getByRole("button",{name:"Unduh CSV"}));
            expect(planningMocks.exportCsv.mock.calls[0]?.[0].columnIds.slice(0,4)).toEqual(["sku","name","sales-history","moq"]);
        } finally { width.mockRestore(); }
    });
});

// rm-category-filter AC4, BR5: the filter row writes the URL; the list reads the filter from it.
describe("Forecast RM category filter", () => {
    beforeEach(() => { planningMocks.navigate.mockClear(); });
    test("choosing a category writes category_slugs and page 1 to the URL", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026, page: 3 };
        // The command list measures itself; jsdom has no ResizeObserver or scrollIntoView.
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        Element.prototype.scrollIntoView = vi.fn();
        renderList();
        fireEvent.click(screen.getByRole("button",{name:"Filter"}));
        const trigger = await screen.findByRole("combobox", { name: "Filter kategori RM" });
        await waitFor(() => expect(trigger.hasAttribute("disabled")).toBe(false));
        fireEvent.click(trigger);
        fireEvent.click(await screen.findByRole("option", { name: "Botol" }));
        fireEvent.click(screen.getByRole("button",{name:"Terapkan"}));
        const update = planningMocks.navigate.mock.calls.at(-1)?.[0].search as (prev: Record<string, unknown>) => Record<string, unknown>;
        expect(update(planningMocks.search)).toMatchObject({ category_slugs: "botol", page: 1, group: "FFO" });
    });

    // UIT C-01 (2026-11-14): a second tick before the first navigation commits kept only the second category.
    test("two category ticks send both categories in a single navigation", async () => {
        planningMocks.search = { group: "FFO", start_month: 1, start_year: 2026 };
        vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
        Element.prototype.scrollIntoView = vi.fn();
        renderList();
        fireEvent.click(screen.getByRole("button",{name:"Filter"}));
        const trigger = await screen.findByRole("combobox", { name: "Filter kategori RM" });
        await waitFor(() => expect(trigger.hasAttribute("disabled")).toBe(false));
        fireEvent.click(trigger);
        // The URL mock does not change between the clicks, as during a pending navigation.
        fireEvent.click(await screen.findByRole("option", { name: "Botol" }));
        fireEvent.click(await screen.findByRole("option", { name: "Kemasan" }));
        expect(planningMocks.navigate).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button",{name:"Terapkan"}));
        expect(planningMocks.navigate).toHaveBeenCalledTimes(1);
        expect(planningMocks.navigate.mock.calls[0]?.[0].search(planningMocks.search)).toMatchObject({ category_slugs: "botol,kemasan", page: 1, group: "FFO" });
    });

    test("the list request and the Reset action follow the URL filter", async () => {
        planningMocks.search = { start_month: 1, start_year: 2026, category_slugs: "botol" };
        vi.mocked(rmService.list).mockClear();
        renderList();
        await screen.findByText("RM-001");
        expect(vi.mocked(rmService.list).mock.calls.at(-1)?.[0]).toMatchObject({ category_slugs: "botol" });
        fireEvent.click(within(screen.getByRole("group", { name: "Filter Forecast RM" })).getByRole("button", { name: "Reset" }));
        const update = planningMocks.navigate.mock.calls.at(-1)?.[0].search as (prev: Record<string, unknown>) => Record<string, unknown>;
        expect(update(planningMocks.search)).toMatchObject({ category_slugs: undefined, page: 1 });
    });
});

