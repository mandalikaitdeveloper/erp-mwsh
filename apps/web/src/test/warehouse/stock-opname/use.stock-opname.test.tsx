/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";

vi.mock("@/features/warehouse/stock-opname/stock-opname.service", () => ({
    addItem: vi.fn(),
    correctCounts: vi.fn(),
    list: vi.fn(),
    picOptions: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    detail: vi.fn(),
    items: vi.fn(),
    start: vi.fn(),
    saveCounts: vi.fn(),
    downloadTemplate: vi.fn(),
    previewCounts: vi.fn(),
    finish: vi.fn(),
    post: vi.fn(),
    approve: vi.fn(),
    returnOpname: vi.fn(),
    cancel: vi.fn(),
    updateTolerance: vi.fn(),
}));

const routerMocks = vi.hoisted(() => ({
    navigate: vi.fn(),
    search: { view: undefined } as { view?: string },
}));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useNavigate: () => routerMocks.navigate,
        useSearch: () => routerMocks.search,
    };
});

import * as stockOpnameService from "@/features/warehouse/stock-opname/stock-opname.service";
import { STOCK_OPNAME_KEY } from "@/features/warehouse/stock-opname/stock-opname.queries";
import {
    useActionAddStockOpnameItem,
    useActionCorrectStockOpnameCounts,
    useActionSaveReturnedStockOpnameCounts,
    type StockOpnameReturnedSaveSlot,
    useStockOpnameItemTableState,
    useActionStockOpname,
    useStockOpnameTableState,
    useActionCreateStockOpnamePlan,
    useActionUpdateStockOpnamePlan,
    type StockOpnamePlanCreateSlot,
    useFormStockOpnameTolerance,
    useStockOpname,
    useStockOpnameExtremeItems,
    useStockOpnameItems,
    useStockOpnamePicOptions,
} from "@/features/warehouse/stock-opname/use.stock-opname";
import { notificationAtom } from "@/shared/store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import type { ResponseStockOpnameDTO, ResponseStockOpnameListItemDTO } from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SAMPLE_BASE = {
    slug: "so-202611-00001",
    document_number: "SO-202611-00001",
    status: "PLANNED" as const,
    warehouse: { slug: "gfg-sby", name: "Gudang FG SBY", type: ["FINISH_GOODS" as const] },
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
};

const SAMPLE_LIST_ITEM: ResponseStockOpnameListItemDTO = {
    ...SAMPLE_BASE,
    accuracy_pct: null,
};

const SAMPLE_DETAIL: ResponseStockOpnameDTO = {
    ...SAMPLE_BASE,
    summary: { item_count: 3, counted_count: 0, outside_count: null, accuracy_pct: null },
    decisions: [],
};

const clients: QueryClient[] = [];

function setup() {
    const store = createStore();
    const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    clients.push(qc);
    const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <JotaiProvider store={store}>
            <QueryClientProvider client={qc}>{children}</QueryClientProvider>
        </JotaiProvider>
    );
    return { store, qc, invalidateSpy, wrapper };
}

afterEach(() => {
    cleanup();
    clients.splice(0).forEach((c) => c.clear());
    vi.clearAllMocks();
});

describe("useStockOpname READ hook (FD10 skipToken)", () => {
    it("fetches list only and refetch does not call detail or set isError", async () => {
        const { wrapper } = setup();
        vi.mocked(stockOpnameService.list).mockResolvedValue({
            items: [SAMPLE_LIST_ITEM],
            total: 1,
            page: 1,
            take: 25,
            query: { page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" },
        });

        const { result } = renderHook(() => useStockOpname({ page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(result.current.opnames?.items).toHaveLength(1));

        expect(stockOpnameService.detail).not.toHaveBeenCalled();

        await act(async () => {
            await result.current.refetch();
        });
        expect(stockOpnameService.detail).not.toHaveBeenCalled();
        expect(result.current.isError).toBe(false);
    });

    it("loads infinite item pages and stops when total is reached", async () => {
        const { wrapper } = setup();
        vi.mocked(stockOpnameService.items)
            .mockResolvedValueOnce({
                items: [
                    {
                        id: "11111111-1111-4111-8111-111111111111",
                        entity_type: "FG",
                        code: "F1",
                        name: "Produk 1",
                        counted_qty: 10,
                        counted_at: new Date("2026-11-22T10:00:00Z"),
                        system_qty: null,
                        difference: null,
                        difference_pct: null,
                        within_tolerance: null,
                    },
                ],
                total: 101,
                page: 1,
                take: 100,
                query: { page: 1, take: 100, uncounted_only: false, outside_only: false, extreme_only: false, sortBy: "code", sortOrder: "asc" },
            })
            .mockResolvedValueOnce({
                items: [
                    {
                        id: "22222222-2222-4222-8222-222222222222",
                        entity_type: "FG",
                        code: "F2",
                        name: "Produk 2",
                        counted_qty: 5,
                        counted_at: new Date("2026-11-22T10:01:00Z"),
                        system_qty: null,
                        difference: null,
                        difference_pct: null,
                        within_tolerance: null,
                    },
                ],
                total: 101,
                page: 2,
                take: 100,
                query: { page: 2, take: 100, uncounted_only: false, outside_only: false, extreme_only: false, sortBy: "code", sortOrder: "asc" },
            });

        const { result } = renderHook(
            () => useStockOpnameItems("so-202611-00001", {}, { counting: true }),
            { wrapper },
        );
        await waitFor(() => expect(result.current.items).toHaveLength(1));
        expect(result.current.hasNextPage).toBe(true);

        await act(async () => {
            await result.current.fetchNextPage();
        });
        await waitFor(() => expect(result.current.items).toHaveLength(2));
        expect(result.current.hasNextPage).toBe(false);
    });

    it("AC49 loads every extreme page and keeps all of them past ten pages (N4)", async () => {
        const { wrapper, qc } = setup();
        const items = vi.mocked(stockOpnameService.items);
        items.mockImplementation(async (_slug, params) => ({
            items: [{ id: `00000000-0000-4000-8000-${String(params?.page).padStart(12, "0")}`, item_id: "22222222-2222-4222-8222-222222222222", item_type: "FG", sku: `S${params?.page}`, name: "N", counted_qty: 1, counted_at: new Date("2026-11-22T10:00:00Z"), system_qty: 0, difference: 1, difference_pct: null, within_tolerance: false, is_extreme: true }],
            total: 1300,
            page: params?.page ?? 1,
            take: 100,
            query: { page: params?.page ?? 1, take: 100, uncounted_only: false, outside_only: false, extreme_only: true, sortBy: "abs_difference", sortOrder: "desc" },
        }) as never);
        const { result } = renderHook(() => useStockOpnameExtremeItems("so-1"), { wrapper });
        await waitFor(() => expect(result.current.items).toHaveLength(1));
        for (let page = 2; page <= 12; page += 1) {
            await act(async () => { await result.current.fetchNextPage(); });
            await waitFor(() => expect(result.current.items).toHaveLength(page));
        }
        expect(items.mock.calls[0]).toEqual(["so-1", { extreme_only: true, sortBy: "abs_difference", sortOrder: "desc", page: 1, take: 100 }]);
        expect(result.current.hasNextPage).toBe(true);
        expect(result.current.total).toBe(1300);
        await act(async () => { await qc.invalidateQueries({ queryKey: [STOCK_OPNAME_KEY], type: "all" }); });
        expect(items.mock.calls.length).toBeGreaterThan(12);
    });

    it("AC49 does not fetch the extreme list while disabled", () => {
        const { wrapper } = setup();
        renderHook(() => useStockOpnameExtremeItems("so-1", { enabled: false }), { wrapper });
        expect(stockOpnameService.items).not.toHaveBeenCalled();
    });

    it("gates picOptions with skipToken when warehouse slug is empty", async () => {
        const { wrapper } = setup();
        const { result } = renderHook(() => useStockOpnamePicOptions(""), { wrapper });
        expect(result.current.isLoading).toBe(false);
        expect(stockOpnameService.picOptions).not.toHaveBeenCalled();
    });
});

describe("useStockOpnameTableState view tabs (AC26, N7)", () => {
    afterEach(() => {
        routerMocks.search.view = undefined;
    });

    it("AC26 reads view=my_tasks from the URL into the list query params", () => {
        routerMocks.search.view = "my_tasks";
        const { wrapper } = setup();
        const { result } = renderHook(() => useStockOpnameTableState(), { wrapper });
        expect(result.current.queryParams.view).toBe("my_tasks");
    });

    it("AC26 setView(my_tasks) writes view=my_tasks into the URL and resets page to 1", () => {
        const { wrapper } = setup();
        const { result } = renderHook(() => useStockOpnameTableState(), { wrapper });
        act(() => {
            result.current.setView("my_tasks");
        });
        const updater = routerMocks.navigate.mock.calls[0]?.[0]?.search;
        expect(updater({ page: 3, take: 25, sortBy: "updated_at", sortOrder: "desc" })).toMatchObject({
            view: "my_tasks",
            page: 1,
        });
    });

    it("AC26 setView(undefined) removes view from the URL so the tab Semua shows", () => {
        routerMocks.search.view = "my_tasks";
        const { wrapper } = setup();
        const { result } = renderHook(() => useStockOpnameTableState(), { wrapper });
        act(() => {
            result.current.setView(undefined);
        });
        const updater = routerMocks.navigate.mock.calls[0]?.[0]?.search;
        const next = updater({ view: "my_tasks", page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" });
        expect(next.view).toBeUndefined();
    });
});

describe("plan create and edit command outcomes (FS10, FS12, review F2)", () => {
    const PLAN = { warehouse_slug: "gfg-sby", scheduled_on: "2026-11-28", pic_account_id: "acc-1" };
    const lost = () => new ApiOutcomeUnknownError("network", new Error("lost"));

    it("replays an uncertain create with the same key and payload, and refuses a changed payload", async () => {
        const { wrapper, invalidateSpy } = setup();
        const service = vi.mocked(stockOpnameService.create);
        service.mockRejectedValueOnce(lost()).mockResolvedValueOnce(SAMPLE_DETAIL);
        const { result } = renderHook(() => useActionCreateStockOpnamePlan(), { wrapper });

        await act(async () => { await expect(result.current.submit(PLAN)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        expect(result.current.status).toBe("uncertain");

        let changed: unknown;
        await act(async () => { changed = await result.current.submit({ ...PLAN, scheduled_on: "2026-12-01" }); });
        expect(changed).toEqual({ sent: false, reason: "blocked" });
        expect(service).toHaveBeenCalledTimes(1);

        await act(async () => { await result.current.resend(); });
        expect(service.mock.calls).toHaveLength(2);
        const key = service.mock.calls[0]?.[0].idempotency_key;
        expect(key).toMatch(UUID_REGEX);
        for (const call of service.mock.calls) {
            expect(call[0]).toEqual({ ...PLAN, idempotency_key: key });
            expect(call[1]).toEqual(expect.any(Function));
        }
        expect(result.current.attempt).toBeNull();
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [STOCK_OPNAME_KEY], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouse.my-tasks"], type: "all" });
    });

    it("keeps an uncertain create in a supplied slot that a second hook reads", async () => {
        const { wrapper } = setup();
        vi.mocked(stockOpnameService.create).mockRejectedValueOnce(lost());
        const { result } = renderHook(() => {
            const slot: StockOpnamePlanCreateSlot = useCommandAttemptSlot();
            return { slot, first: useActionCreateStockOpnamePlan(slot), second: useActionCreateStockOpnamePlan(slot) };
        }, { wrapper });
        await act(async () => { await expect(result.current.first.submit(PLAN)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        expect(result.current.second.status).toBe("uncertain");
        expect(result.current.second.attempt?.payload).toEqual(PLAN);
        expect(result.current.second.canResend).toBe(true);
    });

    it("releases the key of a create that a 4xx answer rejected: a changed payload gets a new key", async () => {
        const { wrapper } = setup();
        const rejected = new ApiClientError(422, "PJ tidak valid", { code: "STOCK_OPNAME_PIC_INVALID", message: "PJ tidak valid" });
        const service = vi.mocked(stockOpnameService.create);
        service.mockRejectedValueOnce(rejected).mockResolvedValueOnce(SAMPLE_DETAIL);
        const { result } = renderHook(() => useActionCreateStockOpnamePlan(), { wrapper });

        await act(async () => { await expect(result.current.submit(PLAN)).rejects.toBe(rejected); });
        expect(result.current.canResend).toBe(false);
        act(() => { result.current.acknowledge(result.current.firstSendFailure?.key ?? ""); });
        expect(result.current.attempt).toBeNull();

        await act(async () => { await result.current.submit({ ...PLAN, pic_account_id: "acc-2" }); });
        expect(service.mock.calls).toHaveLength(2);
        expect(service.mock.calls[1]?.[0].idempotency_key).toMatch(UUID_REGEX);
        expect(service.mock.calls[1]?.[0].idempotency_key).not.toBe(service.mock.calls[0]?.[0].idempotency_key);
    });

    it("unlocks and ends a create that its resend answers with a listed post-replay code", async () => {
        const { wrapper } = setup();
        const rejected = new ApiClientError(422, "PJ tidak valid", { code: "STOCK_OPNAME_PIC_INVALID", message: "PJ tidak valid" });
        const service = vi.mocked(stockOpnameService.create);
        service.mockRejectedValueOnce(lost()).mockRejectedValueOnce(rejected).mockResolvedValueOnce(SAMPLE_DETAIL);
        const { result } = renderHook(() => useActionCreateStockOpnamePlan(), { wrapper });

        await act(async () => { await expect(result.current.submit(PLAN)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        await act(async () => { await expect(result.current.resend()).rejects.toBe(rejected); });
        expect(result.current.postReplayRejection?.error).toBe(rejected);
        act(() => { result.current.acknowledge(result.current.postReplayRejection?.key ?? ""); });
        expect(result.current.attempt).toBeNull();

        await act(async () => { await result.current.submit(PLAN); });
        expect(service.mock.calls[2]?.[0].idempotency_key).not.toBe(service.mock.calls[0]?.[0].idempotency_key);
    });

    it("keeps a create uncertain when its resend answers 429 or a generic 422", async () => {
        const { wrapper } = setup();
        const service = vi.mocked(stockOpnameService.create);
        service.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(422, "Validasi gagal", { code: "VALIDATION_ERROR", message: "Validasi gagal" }));
        const { result } = renderHook(() => useActionCreateStockOpnamePlan(), { wrapper });
        await act(async () => { await expect(result.current.submit(PLAN)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
        expect(result.current.status).toBe("uncertain");
        expect(result.current.attempt?.payload).toEqual(PLAN);
    });

    it("replays an uncertain edit with the same payload and refuses a changed one", async () => {
        const { wrapper, invalidateSpy } = setup();
        const service = vi.mocked(stockOpnameService.update);
        service.mockRejectedValueOnce(lost()).mockResolvedValueOnce(SAMPLE_DETAIL);
        const { result } = renderHook(() => useActionUpdateStockOpnamePlan("so-1"), { wrapper });
        const body = { scheduled_on: "2026-12-01", pic_account_id: "acc-2" };

        await act(async () => { await expect(result.current.submit(body)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        let changed: unknown;
        await act(async () => { changed = await result.current.submit({ ...body, pic_account_id: "acc-3" }); });
        expect(changed).toEqual({ sent: false, reason: "blocked" });
        await act(async () => { await result.current.resend(); });

        expect(service.mock.calls).toHaveLength(2);
        for (const call of service.mock.calls) {
            expect(call[0]).toBe("so-1");
            expect(call[1]).toEqual(body);
            expect(call[2]).toEqual(expect.any(Function));
        }
        expect(result.current.attempt).toBeNull();
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [STOCK_OPNAME_KEY], type: "all" });
    });

    it.each([
        ["STOCK_OPNAME_STATUS_CONFLICT", 409, "Rencana sudah dimulai"],
        ["STOCK_OPNAME_PIC_INVALID", 422, "PJ tidak valid"],
    ] as const)("keeps an uncertain edit uncertain when its resend answers %s", async (code, status, message) => {
        const { wrapper } = setup();
        const service = vi.mocked(stockOpnameService.update);
        // The edit PUT has no replay: a refusal on the resend does not prove the first PUT was not saved.
        service.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(status, message, { code, message }));
        const { result } = renderHook(() => useActionUpdateStockOpnamePlan("so-1"), { wrapper });
        const body = { scheduled_on: "2026-12-01", pic_account_id: "acc-2" };

        await act(async () => { await expect(result.current.submit(body)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });

        expect(result.current.status).toBe("uncertain");
        expect(result.current.postReplayRejection).toBeNull();
        expect(result.current.attempt?.payload).toEqual(body);
    });

    it("an edit that a 4xx answer rejected leaves no attempt after the dialog shows it", async () => {
        const { wrapper } = setup();
        const rejected = new ApiClientError(409, "Rencana sudah dimulai", { code: "STOCK_OPNAME_STATUS_CONFLICT", message: "Rencana sudah dimulai" });
        vi.mocked(stockOpnameService.update).mockRejectedValueOnce(rejected);
        const { result } = renderHook(() => useActionUpdateStockOpnamePlan("so-1"), { wrapper });
        await act(async () => { await expect(result.current.submit({ pic_account_id: "acc-2" })).rejects.toBe(rejected); });
        expect(result.current.canResend).toBe(false);
        act(() => { result.current.acknowledge(result.current.firstSendFailure?.key ?? ""); });
        expect(result.current.attempt).toBeNull();
    });
});

describe("tolerance update", () => {
    it("invalidates stock-opname cache on tolerance update", async () => {
        const { wrapper, invalidateSpy } = setup();
        vi.mocked(stockOpnameService.updateTolerance).mockResolvedValueOnce({
            slug: "gfg-sby",
            name: "Gudang FG SBY",
            type: ["FINISH_GOODS"],
            stock_role: "STANDARD",
            opname_tolerance_pct: 5,
            address: null,
            latitude: null,
            longitude: null,
            updated_by: null,
            created_at: new Date(),
            updated_at: new Date(),
            deleted_at: null,
            main_kind: null,
        });

        const { result: tolResult } = renderHook(() => useFormStockOpnameTolerance(), { wrapper });
        await act(async () => {
            await tolResult.current.update.mutateAsync({ warehouseSlug: "gfg-sby", body: { opname_tolerance_pct: 5 } });
        });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [STOCK_OPNAME_KEY], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouses"], type: "all" });
    });

    it("propagates ApiClientError on tolerance update failure without invalidating cache or notifying", async () => {
        const { wrapper, invalidateSpy, store } = setup();
        const tolError = new ApiClientError(422, "Validasi gagal", {
            details: [{ path: "opname_tolerance_pct", message: "Toleransi maksimal 100" }],
        });
        vi.mocked(stockOpnameService.updateTolerance).mockRejectedValueOnce(tolError);

        const { result: tolResult } = renderHook(() => useFormStockOpnameTolerance(), { wrapper });
        let caughtTol: unknown;
        await act(async () => {
            try {
                await tolResult.current.update.mutateAsync({
                    warehouseSlug: "gfg-sby",
                    body: { opname_tolerance_pct: 5 },
                });
            } catch (err: unknown) {
                caughtTol = err;
            }
        });
        expect(caughtTol).toBe(tolError);
        expect(invalidateSpy).not.toHaveBeenCalled();
        expect(store.get(notificationAtom).message).toBe("");
    });
});

describe("useActionStockOpname FS10 post/approve lifecycle and invalidation", () => {
    it("manages post and approve idempotency keys independently and invalidates caches", async () => {
        const { wrapper, invalidateSpy } = setup();
        let postOpen = false;
        let approveOpen = false;
        const { result, rerender } = renderHook(
            () => useActionStockOpname({ postOpen, approveOpen }),
            { wrapper },
        );

        postOpen = true;
        rerender();
        const postKey1 = result.current.postIdempotencyKey;
        expect(postKey1).toMatch(UUID_REGEX);

        // Retry same slug reuses key
        vi.mocked(stockOpnameService.post).mockRejectedValueOnce(new Error("timeout"));
        await act(async () => {
            try {
                await result.current.post.mutateAsync({ slug: "so-1" });
            } catch {
                // expected
            }
        });
        vi.mocked(stockOpnameService.post).mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "POSTED", replayed: false });
        await act(async () => {
            await result.current.post.mutateAsync({ slug: "so-1" });
        });

        expect(vi.mocked(stockOpnameService.post).mock.calls[0]?.[1].idempotency_key).toBe(postKey1);
        expect(vi.mocked(stockOpnameService.post).mock.calls[1]?.[1].idempotency_key).toBe(postKey1);
        expect(result.current.postIdempotencyKey).not.toBe(postKey1);
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [STOCK_OPNAME_KEY], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouse-stock"], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouse.item-stock"], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouse.item-stock.tab"], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouse.transfer"], type: "all" });
        // S12b: the legacy FG and RM stock roots are gone.
        expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ["inventory.fg.stock"], type: "all" });
        expect(invalidateSpy).not.toHaveBeenCalledWith({ queryKey: ["inventory.rm.stock"], type: "all" });

        // Approve key lifecycle: open -> fail -> payload (slug) change rotates key -> success resets key
        approveOpen = true;
        rerender();
        const approveKey1 = result.current.approveIdempotencyKey;
        expect(approveKey1).toMatch(UUID_REGEX);

        vi.mocked(stockOpnameService.approve).mockRejectedValueOnce(new Error("conflict"));
        await act(async () => {
            try {
                await result.current.approve.mutateAsync({ slug: "so-1" });
            } catch {
                // expected
            }
        });
        vi.mocked(stockOpnameService.approve).mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "POSTED", replayed: false });
        await act(async () => {
            await result.current.approve.mutateAsync({ slug: "so-2" });
        });

        const approveCall1 = vi.mocked(stockOpnameService.approve).mock.calls[0]?.[1].idempotency_key;
        const approveCall2 = vi.mocked(stockOpnameService.approve).mock.calls[1]?.[1].idempotency_key;
        expect(approveCall1).toBe(approveKey1);
        expect(approveCall2).not.toBe(approveKey1);
        expect(result.current.approveIdempotencyKey).not.toBe(approveCall2);
    });

    it("AC47 sends extreme_confirmed_count with approve and rotates the key when the count changes", async () => {
        const { wrapper } = setup();
        const approve = vi.mocked(stockOpnameService.approve);
        approve.mockRejectedValueOnce(new Error("422")).mockRejectedValueOnce(new Error("422"));
        const { result } = renderHook(() => useActionStockOpname({ approveOpen: true }), { wrapper });
        await act(async () => { await result.current.approve.mutateAsync({ slug: "so-1", extreme_confirmed_count: 2 }).catch(() => undefined); });
        await act(async () => { await result.current.approve.mutateAsync({ slug: "so-1", extreme_confirmed_count: 2 }).catch(() => undefined); });
        expect(approve.mock.calls[0]?.[1]).toEqual({ idempotency_key: expect.stringMatching(UUID_REGEX), extreme_confirmed_count: 2 });
        expect(approve.mock.calls[1]?.[1].idempotency_key).toBe(approve.mock.calls[0]?.[1].idempotency_key);
        approve.mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "POSTED", replayed: false });
        await act(async () => { await result.current.approve.mutateAsync({ slug: "so-1", extreme_confirmed_count: 0 }); });
        expect(approve.mock.calls[2]?.[1].extreme_confirmed_count).toBe(0);
        expect(approve.mock.calls[2]?.[1].idempotency_key).not.toBe(approve.mock.calls[0]?.[1].idempotency_key);
    });

    it("AC49 reloads the opname, the item table, and the extreme list after a 422 STOCK_OPNAME_EXTREME_UNCONFIRMED", async () => {
        const { wrapper, invalidateSpy } = setup();
        vi.mocked(stockOpnameService.approve).mockRejectedValueOnce(new ApiClientError(422, "Jumlah item ekstrem berubah", { code: "STOCK_OPNAME_EXTREME_UNCONFIRMED" }));
        const { result } = renderHook(() => useActionStockOpname({ approveOpen: true }), { wrapper });
        await act(async () => { await result.current.approve.mutateAsync({ slug: "so-1", extreme_confirmed_count: 1 }).catch(() => undefined); });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [STOCK_OPNAME_KEY], type: "all" });
    });

    it("does not reload on another approve error", async () => {
        const { wrapper, invalidateSpy } = setup();
        vi.mocked(stockOpnameService.approve).mockRejectedValueOnce(new ApiClientError(500, "Gagal"));
        const { result } = renderHook(() => useActionStockOpname({ approveOpen: true }), { wrapper });
        await act(async () => { await result.current.approve.mutateAsync({ slug: "so-1", extreme_confirmed_count: 1 }).catch(() => undefined); });
        expect(invalidateSpy).not.toHaveBeenCalled();
    });

    it("AC47 omits extreme_confirmed_count when the caller gives none", async () => {
        const { wrapper } = setup();
        const approve = vi.mocked(stockOpnameService.approve);
        approve.mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "POSTED", replayed: false });
        const { result } = renderHook(() => useActionStockOpname({ approveOpen: true }), { wrapper });
        await act(async () => { await result.current.approve.mutateAsync({ slug: "so-1" }); });
        expect(approve.mock.calls[0]?.[1]).toEqual({ idempotency_key: expect.stringMatching(UUID_REGEX) });
    });

    it("invalidates stock-opname cache after start, saveCounts, finish, return, and cancel", async () => {
        const { wrapper, invalidateSpy } = setup();
        vi.mocked(stockOpnameService.start).mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "COUNTING" });
        vi.mocked(stockOpnameService.saveCounts).mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "COUNTING" });
        vi.mocked(stockOpnameService.finish).mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "COUNTED" });
        vi.mocked(stockOpnameService.returnOpname).mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "COUNTING" });
        vi.mocked(stockOpnameService.cancel).mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "CANCELLED" });

        const { result } = renderHook(() => useActionStockOpname(), { wrapper });

        await act(async () => {
            await result.current.start.mutateAsync("so-1");
            await result.current.saveCounts.mutateAsync({
                slug: "so-1",
                body: { items: [{ item_id: "11111111-1111-4111-8111-111111111111", entity_type: "FG", counted_qty: 5 }] },
            });
            await result.current.finish.mutateAsync("so-1");
            await result.current.returnOpname.mutateAsync({ slug: "so-1", body: { note: "Cek lagi" } });
            await result.current.cancel.mutateAsync({ slug: "so-1", body: { reason: "Batal" } });
        });

        const opnameInvalidations = invalidateSpy.mock.calls.filter(
            ([arg]) => JSON.stringify(arg) === JSON.stringify({ queryKey: [STOCK_OPNAME_KEY], type: "all" }),
        );
        expect(opnameInvalidations).toHaveLength(5);
    });
});


describe("item opname command outcomes", () => {
    it.each(["add", "correction"] as const)("replays %s with the same key and payload", async (kind) => {
        const { wrapper } = setup();
        const service = kind === "add" ? vi.mocked(stockOpnameService.addItem) : vi.mocked(stockOpnameService.correctCounts);
        service.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockResolvedValueOnce({} as never);
        const { result } = renderHook(() => ({ add: useActionAddStockOpnameItem("so-1"), correction: useActionCorrectStockOpnameCounts("so-1") }), { wrapper });
        const payload = kind === "add" ? { item_id: "22222222-2222-4222-8222-222222222222", counted_qty: 2 } : { items: [{ line_id: "33333333-3333-4333-8333-333333333333", counted_qty: 3 }], reason: "Koreksi hitungan" };
        if (kind === "add") {
            await act(async () => { await expect(result.current.add.submit(payload as { item_id: string; counted_qty: number })).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
            await act(async () => { await result.current.add.resend(); });
        } else {
            await act(async () => { await expect(result.current.correction.submit(payload as { items: { line_id: string; counted_qty: number }[]; reason: string })).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
            await act(async () => { await result.current.correction.resend(); });
        }
        expect(service.mock.calls).toHaveLength(2);
        const key = service.mock.calls[0]?.[1].idempotency_key;
        expect(key).toMatch(UUID_REGEX);
        for (const call of service.mock.calls) {
            expect(call[0]).toBe("so-1");
            expect(call[1]).toEqual({ ...payload, idempotency_key: key });
            expect(call[2]).toEqual(expect.any(Function));
        }
    });
    it("replays a returned-round save with the same key and payload", async () => {
        const { wrapper } = setup();
        const service = vi.mocked(stockOpnameService.saveCounts);
        service.mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockResolvedValueOnce(SAMPLE_DETAIL);
        const { result } = renderHook(() => useActionSaveReturnedStockOpnameCounts("so-1"), { wrapper });
        const payload = { items: [{ line_id: "33333333-3333-4333-8333-333333333333", counted_qty: 3 }], reason: "Koreksi hitungan" };
        await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        await act(async () => { await result.current.resend(); });
        expect(service.mock.calls).toHaveLength(2);
        const sent = service.mock.calls[0]?.[1];
        const key = sent && "idempotency_key" in sent ? sent.idempotency_key : undefined;
        expect(key).toMatch(UUID_REGEX);
        for (const call of service.mock.calls) {
            expect(call[0]).toBe("so-1");
            expect(call[1]).toEqual({ ...payload, idempotency_key: key });
            expect(call[2]).toEqual(expect.any(Function));
        }
    });
    it("defaults and resets LEGACY sorting to code", () => {
        const { wrapper } = setup();
        const { result } = renderHook(() => useStockOpnameItemTableState("so-1", "LEGACY"), { wrapper });
        expect(result.current.queryParams.sortBy).toBe("code");
        act(() => result.current.resetFilters());
        const navigation = routerMocks.navigate.mock.calls.at(-1)?.[0];
        expect(navigation.search({})).toEqual(expect.objectContaining({ sortBy: "code", sortOrder: "asc" }));
    });
    it("passes extreme_only into the item query params and the URL patch (AC43)", () => {
        routerMocks.search = { extreme_only: true } as never;
        const { wrapper } = setup();
        const { result } = renderHook(() => useStockOpnameItemTableState("so-1", "ITEM"), { wrapper });
        expect(result.current.queryParams.extreme_only).toBe(true);
        expect(result.current.extremeOnly).toBe(true);
        expect(result.current.hasActiveFilters).toBe(true);
        act(() => result.current.setExtremeOnly(false));
        const patch = routerMocks.navigate.mock.calls.at(-1)?.[0];
        expect(patch.search({ page: 3 })).toEqual(expect.objectContaining({ extreme_only: false, page: 1 }));
        act(() => result.current.resetFilters());
        const reset = routerMocks.navigate.mock.calls.at(-1)?.[0];
        expect(reset.search({})).toEqual(expect.objectContaining({ extreme_only: false }));
        routerMocks.search = { view: undefined };
    });
    it("defaults ITEM table sorting to group", () => {
        const { wrapper } = setup();
        const { result } = renderHook(() => useStockOpnameItemTableState("so-1", "ITEM"), { wrapper });
        expect(result.current.queryParams.sortBy).toBe("group");
    });
});

describe("start and cancel refresh transfer holds and the Warehouse detail (FQ03)", () => {
    it.each(["start", "cancel"] as const)("%s invalidates the transfer and Warehouse detail keys", async (kind) => {
        const { wrapper, invalidateSpy } = setup();
        vi.mocked(stockOpnameService.start).mockResolvedValueOnce(SAMPLE_DETAIL);
        vi.mocked(stockOpnameService.cancel).mockResolvedValueOnce({ ...SAMPLE_DETAIL, status: "CANCELLED" });
        const { result } = renderHook(() => useActionStockOpname(), { wrapper });
        await act(async () => {
            if (kind === "start") await result.current.start.mutateAsync("so-1");
            else await result.current.cancel.mutateAsync({ slug: "so-1", body: { reason: "Batal" } });
        });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouse.transfer"], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouses", "gfg-sby"], type: "all" });
    });
});

describe("item opname commands commit and fail (FS12, FQ03)", () => {
    const ADD = { item_id: "22222222-2222-4222-8222-222222222222", counted_qty: 2 };
    const CORRECT = { items: [{ line_id: "33333333-3333-4333-8333-333333333333", counted_qty: 3 }], reason: "Koreksi hitungan" };
    const rejected = new ApiClientError(409, "Barang sudah ada", { code: "STOCK_OPNAME_ITEM_EXISTS", message: "Barang sudah ada" });

    function mountAll(wrapper: (props: { children: ReactNode }) => ReactNode) {
        return renderHook(() => ({
            add: useActionAddStockOpnameItem("so-1"),
            correction: useActionCorrectStockOpnameCounts("so-1"),
            returned: useActionSaveReturnedStockOpnameCounts("so-1"),
        }), { wrapper });
    }

    it.each(["add", "correction", "returned"] as const)("a committed %s refreshes the opname reads and my tasks", async (kind) => {
        const { wrapper, invalidateSpy } = setup();
        if (kind === "add") vi.mocked(stockOpnameService.addItem).mockResolvedValueOnce({} as never);
        else if (kind === "correction") vi.mocked(stockOpnameService.correctCounts).mockResolvedValueOnce({} as never);
        else vi.mocked(stockOpnameService.saveCounts).mockResolvedValueOnce(SAMPLE_DETAIL);
        const { result } = mountAll(wrapper);
        await act(async () => {
            if (kind === "add") await result.current.add.submit(ADD);
            else if (kind === "correction") await result.current.correction.submit(CORRECT);
            else await result.current.returned.submit(CORRECT);
        });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: [STOCK_OPNAME_KEY], type: "all" });
        expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["warehouse.my-tasks"], type: "all" });
    });

    it.each(["add", "correction", "returned"] as const)("a 409 answer of the first %s send is not resent and the key is released on acknowledge", async (kind) => {
        const { wrapper } = setup();
        const service = kind === "add" ? vi.mocked(stockOpnameService.addItem) : kind === "correction" ? vi.mocked(stockOpnameService.correctCounts) : vi.mocked(stockOpnameService.saveCounts);
        service.mockRejectedValueOnce(rejected);
        const { result } = mountAll(wrapper);
        const command = result.current[kind];
        await act(async () => {
            await expect(command.submit((kind === "add" ? ADD : CORRECT) as never)).rejects.toBe(rejected);
        });
        const failed = result.current[kind];
        expect(failed.firstSendFailure?.error).toBe(rejected);
        expect(failed.canResend).toBe(false);
        let resent: unknown;
        await act(async () => { resent = await failed.resend(); });
        expect(resent).toEqual({ sent: false, reason: "blocked" });
        expect(service).toHaveBeenCalledTimes(1);
        act(() => { failed.acknowledge(failed.firstSendFailure?.key ?? ""); });
        expect(result.current[kind].attempt).toBeNull();
        expect(result.current[kind].firstSendFailure).toBeNull();
    });

    it("keeps the returned-round attempt in a supplied slot and shares it with a second hook", async () => {
        const { wrapper } = setup();
        vi.mocked(stockOpnameService.saveCounts).mockRejectedValueOnce(new ApiOutcomeUnknownError("network", new Error("lost"))).mockResolvedValueOnce(SAMPLE_DETAIL);
        const { result } = renderHook(() => {
            const slot: StockOpnameReturnedSaveSlot = useCommandAttemptSlot();
            return { slot, page: useActionSaveReturnedStockOpnameCounts("so-1", slot), dialog: useActionSaveReturnedStockOpnameCounts("so-1", slot) };
        }, { wrapper });
        await act(async () => { await expect(result.current.page.submit(CORRECT)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
        const key = result.current.slot.attempt?.key;
        expect(key).toMatch(UUID_REGEX);
        expect(result.current.dialog.status).toBe("uncertain");
        let blocked: unknown;
        await act(async () => { blocked = await result.current.dialog.submit(CORRECT); });
        expect(blocked).toEqual({ sent: false, reason: "blocked" });
        await act(async () => { await result.current.dialog.resend(); });
        const calls = vi.mocked(stockOpnameService.saveCounts).mock.calls;
        expect(calls).toHaveLength(2);
        expect(calls[1]?.[1]).toEqual(expect.objectContaining({ idempotency_key: key }));
        expect(result.current.slot.attempt).toBeNull();
    });
});
