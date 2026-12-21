/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { Provider as JotaiProvider, createStore } from "jotai";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/warehouse/transfer/transfer.service", () => ({
    submit: vi.fn(),
    approveSend: vi.fn(),
}));
vi.mock("@/features/warehouse/stock-opname/stock-opname.service", () => ({
    addItem: vi.fn(),
    correctCounts: vi.fn(),
    saveCounts: vi.fn(),
    create: vi.fn(),
    start: vi.fn(),
    updateTolerance: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({ useNavigate: vi.fn(), useSearch: vi.fn() }));

import type { ResponseStockOpnameDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import * as transferService from "@/features/warehouse/transfer/transfer.service";
import * as stockOpnameService from "@/features/warehouse/stock-opname/stock-opname.service";
import { useActionTransferApproveSend, useActionTransferSubmitCreated } from "@/features/warehouse/transfer/use.transfer";
import { useActionAddStockOpnameItem, useActionCorrectStockOpnameCounts, useActionCreateStockOpnamePlan, useActionSaveReturnedStockOpnameCounts, useActionStockOpname, useFormStockOpnameTolerance } from "@/features/warehouse/stock-opname/use.stock-opname";

const MY_TASKS_INVALIDATION = { queryKey: ["warehouse.my-tasks"], type: "all" };

// A start response always carries `warehouse` (ResponseStockOpnameDTO); the start hook reads `warehouse.slug`.
const STARTED_OPNAME: ResponseStockOpnameDTO = {
    slug: "so-202611-00001",
    document_number: "SO-202611-00001",
    status: "COUNTING",
    warehouse: { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS"] },
    scheduled_on: "2026-11-28",
    stock_period: "2026-11",
    count_month: null,
    count_round: 1,
    tolerance_pct: 2,
    pic: { id: "acc-1", name: "Budi" },
    created_by: "admin@erp.local",
    started_at: null,
    finished_at: null,
    posted_at: null,
    cancelled_at: null,
    cancel_reason: null,
    updated_at: new Date("2026-11-22T10:00:00Z"),
    summary: { item_count: 3, counted_count: 0, outside_count: null, accuracy_pct: null },
    decisions: [],
};

function setup() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        </JotaiProvider>
    );
    return { wrapper, invalidate };
}

afterEach(() => {
    vi.clearAllMocks();
});

describe("transfer mutations refresh the menu count (BR17, N10)", () => {
    it("BR17 an approve-send action of the actor invalidates the my-tasks count", async () => {
        const { wrapper, invalidate } = setup();
        vi.mocked(transferService.approveSend).mockResolvedValueOnce({} as never);

        const { result } = renderHook(() => useActionTransferApproveSend("trf-a"), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ expected_version: 1 } as never);
        });

        expect(invalidate).toHaveBeenCalledWith(MY_TASKS_INVALIDATION);
    });

    it("BR17 a submit of a created transfer invalidates the my-tasks count", async () => {
        const { wrapper, invalidate } = setup();
        vi.mocked(transferService.submit).mockResolvedValueOnce({} as never);

        const { result } = renderHook(() => useActionTransferSubmitCreated(), { wrapper });
        await act(async () => {
            await result.current.mutateAsync({ slug: "trf-a", expected_version: 1 });
        });

        expect(invalidate).toHaveBeenCalledWith(MY_TASKS_INVALIDATION);
    });
});

describe("stock-opname mutations refresh the menu count (BR17, N10)", () => {
    it("BR17 creating a stock opname plan invalidates the my-tasks count", async () => {
        const { wrapper, invalidate } = setup();
        vi.mocked(stockOpnameService.create).mockResolvedValueOnce({} as never);

        const { result } = renderHook(() => useActionCreateStockOpnamePlan(), { wrapper });
        await act(async () => {
            await result.current.submit({
                warehouse_slug: "gfg-sby",
                scheduled_on: "2026-11-28",
                pic_account_id: "acc-1",
            });
        });

        expect(invalidate).toHaveBeenCalledWith(MY_TASKS_INVALIDATION);
    });

    it("BR17 starting a stock opname invalidates the my-tasks count and the Warehouse detail", async () => {
        const { wrapper, invalidate } = setup();
        vi.mocked(stockOpnameService.start).mockResolvedValueOnce(STARTED_OPNAME);

        const { result } = renderHook(() => useActionStockOpname(), { wrapper });
        await act(async () => {
            await result.current.start.mutateAsync("so-202611-00001");
        });

        expect(invalidate).toHaveBeenCalledWith(MY_TASKS_INVALIDATION);
        expect(invalidate).toHaveBeenCalledWith({ queryKey: warehouseQueries.detail("gfg-sby").queryKey, type: "all" });
    });

    it("BR17 updating the tolerance invalidates the my-tasks count", async () => {
        const { wrapper, invalidate } = setup();
        vi.mocked(stockOpnameService.updateTolerance).mockResolvedValueOnce({} as never);

        const { result } = renderHook(() => useFormStockOpnameTolerance(), { wrapper });
        await act(async () => {
            await result.current.update.mutateAsync({ warehouseSlug: "gfg-sby", body: { opname_tolerance_pct: 5 } });
        });

        expect(invalidate).toHaveBeenCalledWith(MY_TASKS_INVALIDATION);
    });
});

describe("item stock opname commands refresh my tasks", () => {
    it.each(["add", "correct", "returned"] as const)("invalidates after %s", async (kind) => {
        const { wrapper, invalidate } = setup();
        vi.mocked(stockOpnameService.addItem).mockResolvedValue({} as never);
        vi.mocked(stockOpnameService.correctCounts).mockResolvedValue({} as never);
        vi.mocked(stockOpnameService.saveCounts).mockResolvedValue({} as never);
        const { result } = renderHook(() => ({
            add: useActionAddStockOpnameItem("so-1"),
            correct: useActionCorrectStockOpnameCounts("so-1"),
            returned: useActionSaveReturnedStockOpnameCounts("so-1"),
        }), { wrapper });
        await act(async () => {
            if (kind === "add") await result.current.add.submit({ item_id: "22222222-2222-4222-8222-222222222222", counted_qty: 2 });
            else if (kind === "correct") await result.current.correct.submit({ items: [{ line_id: "33333333-3333-4333-8333-333333333333", counted_qty: 3 }], reason: "Koreksi" });
            else await result.current.returned.submit({ items: [{ line_id: "33333333-3333-4333-8333-333333333333", counted_qty: 3 }], reason: "Koreksi" });
        });
        expect(invalidate).toHaveBeenCalledWith(MY_TASKS_INVALIDATION);
    });
});
