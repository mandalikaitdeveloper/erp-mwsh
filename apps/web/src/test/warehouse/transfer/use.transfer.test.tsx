/** @vitest-environment jsdom */
import { INVENTORY_FG_STOCK_KEY, INVENTORY_FG_STOCK_SUMMARY_KEY } from "@/features/inventory/fg/stock/stock.queries";
import { INVENTORY_RM_STOCK_KEY, INVENTORY_RM_STOCK_SUMMARY_KEY } from "@/features/inventory/rm/stock/stock.queries";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const { useNavigateMock, useSearchMock, serviceMock } = vi.hoisted(() => ({
  useNavigateMock: vi.fn(), useSearchMock: vi.fn(),
  serviceMock: {
    list: vi.fn(), detail: vi.fn(), warehouseOptions: vi.fn(), itemOptions: vi.fn(), printData: vi.fn(),
    create: vi.fn(), edit: vi.fn(), submit: vi.fn(), requestSend: vi.fn(), approveSend: vi.fn(), rejectSend: vi.fn(), cancel: vi.fn(),
    prepare: vi.fn(), send: vi.fn(), receive: vi.fn(), approveReceipt: vi.fn(), rejectReceipt: vi.fn(), resolveDifference: vi.fn(),
    reduceReservation: vi.fn(), confirmReturn: vi.fn(), approveLoss: vi.fn(), rejectLoss: vi.fn(), cancelResolution: vi.fn(),
    outletReceipt: vi.fn(), outletWarehouseOptions: vi.fn(), outletItemOptions: vi.fn(),
  },
}));

vi.mock("@/features/warehouse/transfer/transfer.service", () => serviceMock);
vi.mock("@tanstack/react-router", () => ({ useNavigate: useNavigateMock, useSearch: useSearchMock }));

import * as transferService from "@/features/warehouse/transfer/transfer.service";
import * as transferHooks from "@/features/warehouse/transfer/use.transfer";
import { useActionTransferApproveLoss, useActionTransferApproveReceipt, useActionTransferCancelResolution, useActionTransferRequestSend, useActionTransferRejectSend, useActionTransferSend, useActionTransferSubmit, useActionTransferSubmitCreated, useTransferTableState } from "@/features/warehouse/transfer/use.transfer";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { currentUserAtom } from "@/features/auth/auth.store";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { warehouseMyTasksKeys } from "@/features/warehouse/my-tasks/my-tasks.queries";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/item-stock/tab/tab.queries";
import { OUTLET_ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/outlet/outlet.queries";
import { transferQueries, warehouseTransferKeys } from "@/features/warehouse/transfer/transfer.queries";

function makeWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const store = createStore();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}><JotaiProvider store={store}>{children}</JotaiProvider></QueryClientProvider>;
  return { queryClient, store, wrapper };
}

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.useRealTimers(); });

describe("transfer query factories and read hooks", () => {
  it("nests query keys and separates parameterized entries", () => {
    expect(transferQueries.list({ page: 1 }).queryKey.slice(0, warehouseTransferKeys.all.length)).toEqual(warehouseTransferKeys.all);
    expect(transferQueries.list({ page: 1 }).queryKey).not.toEqual(transferQueries.list({ page: 2 }).queryKey);
    expect(transferQueries.list({ page: 1, has_outlet_end: true }).queryKey).not.toEqual(transferQueries.list({ page: 1 }).queryKey);
    expect(transferQueries.itemOptions({ source_warehouse_slug: "wh-a", entity_type: "RM", take: 25 }).queryKey.slice(0, warehouseTransferKeys.all.length)).toEqual(warehouseTransferKeys.all);
    expect(transferQueries.detail("trf-a").queryKey).toEqual(warehouseTransferKeys.detail("trf-a"));
  });

  it("calls each read service with params and skips undefined detail and item options", async () => {
    vi.mocked(transferService.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 20, query: {}, group_counts: {} } as never);
    vi.mocked(transferService.detail).mockResolvedValue({ slug: "trf-a" } as never);
    vi.mocked(transferService.warehouseOptions).mockResolvedValue([]);
    vi.mocked(transferService.itemOptions).mockResolvedValue([]);
    const { wrapper } = makeWrapper();
    const listQuery = { page: 2, take: 10 };
    const list = renderHook(() => transferHooks.useTransferList(listQuery), { wrapper });
    await act(async () => { await list.result.current.refetch(); });
    expect(transferService.list).toHaveBeenCalledWith(listQuery);
    const detail = renderHook(() => transferHooks.useTransferDetail(undefined), { wrapper });
    const options = renderHook(() => transferHooks.useTransferItemOptions(undefined), { wrapper });
    expect(detail.result.current.fetchStatus).toBe("idle");
    expect(options.result.current.fetchStatus).toBe("idle");
    expect(transferService.detail).not.toHaveBeenCalled();
    expect(transferService.itemOptions).not.toHaveBeenCalled();
    const activeDetail = renderHook(() => transferHooks.useTransferDetail("trf-a"), { wrapper });
    await waitFor(() => expect(activeDetail.result.current.data).toMatchObject({ slug: "trf-a" }));
    expect(transferService.detail).toHaveBeenCalledWith("trf-a");
    const warehouses = renderHook(() => transferHooks.useTransferWarehouses({ purpose: "source" }), { wrapper });
    await act(async () => { await warehouses.result.current.refetch(); });
    expect(transferService.warehouseOptions).toHaveBeenCalledWith({ purpose: "source" });
    expect(transferQueries.warehouses({ purpose: "destination", source_warehouse: "wh-a" }).queryKey)
      .toContainEqual({ purpose: "destination", source_warehouse: "wh-a" });
    const itemOptions = renderHook(() => transferHooks.useTransferItemOptions({ source_warehouse_slug: "wh-a", entity_type: "RM", take: 25 }), { wrapper });
    await act(async () => { await itemOptions.result.current.refetch(); });
    expect(transferService.itemOptions).toHaveBeenCalledWith({ source_warehouse_slug: "wh-a", entity_type: "RM", take: 25 });
  });
});

describe("useTransferTableState", () => {
  it("defaults to my tasks and maps explicit all to an unfiltered API query", () => {
    useNavigateMock.mockReturnValue(vi.fn());
    const { wrapper } = makeWrapper();
    useSearchMock.mockReturnValue({ page: 1 });
    const taskView = renderHook(() => useTransferTableState(), { wrapper });
    expect(taskView.result.current.statusGroup).toBe("my_tasks");
    expect(taskView.result.current.queryParams.status_group).toBe("my_tasks");
    useSearchMock.mockReturnValue({ page: 1, status_group: "all" });
    const allView = renderHook(() => useTransferTableState(), { wrapper });
    expect(allView.result.current.statusGroup).toBe("all");
    expect(allView.result.current.queryParams.status_group).toBeUndefined();
  });
  it("keeps status_group in URL state and resets page on tab change", () => {
    const navigate = vi.fn();
    useSearchMock.mockReturnValue({ page: 3, take: 20, status_group: "draft", search: "TRF-10" });
    useNavigateMock.mockReturnValue(navigate);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useTransferTableState(), { wrapper });

    act(() => result.current.setStatusGroup("in_transit"));

    expect(navigate).toHaveBeenCalledOnce();
    const searchUpdater = navigate.mock.calls[0]?.[0].search;
    expect(searchUpdater({ page: 3, take: 20, status_group: "draft", search: "TRF-10" })).toMatchObject({
      page: 1, take: 20, status_group: "in_transit", search: "TRF-10",
    });
  });

  it("clears filters, resets page size, and trims search updates", () => {
    const navigate = vi.fn();
    useSearchMock.mockReturnValue({ page: 4, take: 20, search: " old ", status_group: "draft" });
    useNavigateMock.mockReturnValue(navigate);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useTransferTableState(), { wrapper });
    act(() => { result.current.setStatusGroup("all"); result.current.setEntityType("RM"); result.current.setSourceWarehouse("wh-a"); result.current.setDestinationWarehouse("wh-b"); result.current.setPage(3); result.current.setPageSize(50); result.current.reset(); });
    const updates = navigate.mock.calls.map(([arg]) => arg.search({ page: 4, take: 20, search: "old", status_group: "draft" }));
    expect(updates[0]).toMatchObject({ status_group: "all", page: 1 });
    expect(updates[1]).toMatchObject({ entity_type: "RM", page: 1 });
    expect(updates[2]).toMatchObject({ source_warehouse: "wh-a", page: 1 });
    expect(updates[3]).toMatchObject({ destination_warehouse: "wh-b", page: 1 });
    expect(updates[4]).toMatchObject({ page: 3 });
    expect(updates[5]).toMatchObject({ take: 50, page: 1 });
    expect(updates[6]).toMatchObject({ search: undefined, status_group: undefined, entity_type: undefined, page: 1 });
  });

  it("commits trimmed debounced search and resets page", () => {
    vi.useFakeTimers();
    const navigate = vi.fn();
    useSearchMock.mockReturnValue({ page: 4, take: 20, search: "old" });
    useNavigateMock.mockReturnValue(navigate);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useTransferTableState(), { wrapper });
    act(() => { result.current.setSearch("  TRF-22  "); });
    act(() => { vi.advanceTimersByTime(500); });
    expect(navigate).toHaveBeenCalledOnce();
    expect(navigate.mock.calls[0]?.[0].search({ page: 4, take: 20 })).toMatchObject({ search: "TRF-22", page: 1 });
  });
});

describe("useActionTransferRequestSend", () => {
  it("reuses one idempotency key for retry and invalidates transfer queries after success", async () => {
    const action = vi.spyOn(transferService, "requestSend")
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValue({ slug: "transfer-1" } as never);
    const { queryClient, store, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useActionTransferRequestSend("transfer-1"), { wrapper });
    const body = { items: [{ line_id: "line-1", prepared_qty: 4 }], expected_version: 2 };

    await act(async () => {
      await expect(result.current.mutateAsync(body)).rejects.toThrow("temporary failure");
    });
    await act(async () => { await result.current.mutateAsync(body); });

    const firstKey = action.mock.calls[0]?.[1].idempotency_key;
    expect(firstKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(action.mock.calls[1]?.[1].idempotency_key).toBe(firstKey);
    expect(action.mock.calls[1]?.[1].items).toEqual(body.items);
    await act(async () => { await result.current.mutateAsync({ items: [{ line_id: "line-1", prepared_qty: 5 }], expected_version: 2 }); });
    expect(action.mock.calls[2]?.[1].idempotency_key).not.toBe(firstKey);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["warehouse.transfer"], type: "all" });
    expect(store.get(notificationAtom)).toMatchObject({ title: "Transfer Stok" });
    expect(store.get(errorAtom)).toMatchObject({ message: "temporary failure" });
  });
});

it("replaces failed request-send key when payload changes before success", async () => {
  const action = vi.spyOn(transferService, "requestSend").mockRejectedValueOnce(new Error("temporary failure")).mockResolvedValueOnce({ slug: "transfer-1" } as never);
  const { queryClient, wrapper } = makeWrapper();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const { result } = renderHook(() => useActionTransferRequestSend("transfer-1"), { wrapper });
  await act(async () => { await expect(result.current.mutateAsync({ items: [{ line_id: "line-1", prepared_qty: 4 }], expected_version: 2 })).rejects.toThrow("temporary failure"); });
  expect(invalidate).not.toHaveBeenCalled();
  await act(async () => { await result.current.mutateAsync({ items: [{ line_id: "line-1", prepared_qty: 5 }], expected_version: 2 }); });
  expect(action.mock.calls[1]?.[1].idempotency_key).not.toBe(action.mock.calls[0]?.[1].idempotency_key);
});

describe("dialog idempotency scope", () => {
  it("resets failed retry key after dialog closes and reopens", async () => {
    const action = vi.spyOn(transferService, "rejectSend").mockRejectedValue(new Error("temporary failure"));
    const { wrapper } = makeWrapper();
    const { result, rerender } = renderHook(({ open }: { open: boolean }) => useActionTransferRejectSend("transfer-1", open), { initialProps: { open: false }, wrapper });
    await act(async () => { rerender({ open: true }); });
    await act(async () => { await expect(result.current.mutateAsync({ reason: "Ditolak", expected_version: 2 })).rejects.toThrow("temporary failure"); });
    await act(async () => { rerender({ open: false }); });
    await act(async () => { rerender({ open: true }); });
    await act(async () => { await expect(result.current.mutateAsync({ reason: "Ditolak", expected_version: 2 })).rejects.toThrow("temporary failure"); });
    expect(action.mock.calls[0]?.[1].idempotency_key).not.toBe(action.mock.calls[1]?.[1].idempotency_key);
  });
});

// S7f security finding 1 (FS10): "Konfirmasi retur" takes the dialog state, as the send and cancel hooks do.
// The outlet receipt uses the outcome layer (FS12): see "outlet receipt outcome" below.
describe("S7f dialog idempotency scope (FS10)", () => {
  it.each([
    ["confirmReturn",(open: boolean) => transferHooks.useActionTransferConfirmReturn("trf-a", "resolution-a", open), { expected_version: 4 }],
  ] as const)("%s sends a new key per dialog open and keeps the key for a retry inside one open", async (name, hook, body) => {
    serviceMock[name].mockRejectedValue(new ApiClientError(400, "Ditolak"));
    const { wrapper } = makeWrapper();
    const { result, rerender } = renderHook(({ open }: { open: boolean }) => (hook as (open: boolean) => MutationHandle)(open), { initialProps: { open: false }, wrapper });
    await act(async () => { rerender({ open: true }); });
    await act(async () => { await expect(result.current.mutateAsync(body)).rejects.toBeInstanceOf(ApiClientError); });
    await act(async () => { await expect(result.current.mutateAsync(body)).rejects.toBeInstanceOf(ApiClientError); });
    await act(async () => { rerender({ open: false }); });
    await act(async () => { rerender({ open: true }); });
    await act(async () => { await expect(result.current.mutateAsync(body)).rejects.toBeInstanceOf(ApiClientError); });
    const keys = serviceMock[name].mock.calls.map((call) => call.at(-1)?.idempotency_key);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
});

describe("stock posting invalidation", () => {
  it.each([
    ["cancel", () => transferHooks.useActionTransferCancel("trf-a")],
    ["send", () => transferHooks.useActionTransferSend("trf-a")],
    ["receive", () => transferHooks.useActionTransferReceive("trf-a")],
    ["approveReceipt", () => transferHooks.useActionTransferApproveReceipt("trf-a", "receipt-a")],
    ["confirmReturn", () => transferHooks.useActionTransferConfirmReturn("trf-a", "resolution-a")],
    ["approveLoss", () => transferHooks.useActionTransferApproveLoss("trf-a", "resolution-a")],
  ] as const)("invalidates item stock roots after ITEM %s", async (name, hook) => {
    serviceMock[name].mockResolvedValueOnce({ slug: "trf-a", entity_type: "RM", stock_domain: "ITEM" });
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const useHook: () => unknown = hook;
    const { result } = renderHook(() => useHook(), { wrapper });
    await act(async () => { await (result.current as MutationHandle).mutateAsync({ expected_version: 1, items: [] }); });
    expect(invalidate.mock.calls.map(([arg]) => arg).filter((arg) => arg?.queryKey?.[0] === ITEM_STOCK_QUERY_ROOT || arg?.queryKey?.[0] === ITEM_STOCK_TAB_QUERY_ROOT)).toEqual([
      { queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" },
      { queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" },
    ]);
  });
  it("invalidates matching FG stock and forecast caches after send", async () => {
    vi.spyOn(transferService, "send").mockResolvedValue({ slug: "transfer-1", entity_type: "FG" } as never);
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useActionTransferSend("transfer-1"), { wrapper });
    await act(async () => { await result.current.mutateAsync({ expected_version: 2 }); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [INVENTORY_FG_STOCK_KEY], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [INVENTORY_FG_STOCK_SUMMARY_KEY], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["forecast-rm"], type: "all" });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: [INVENTORY_RM_STOCK_KEY], type: "all" });
    for (const queryKey of [["inventory", "fg", "stock", "summary"], ["inventory-fg-stock"]]) {
      expect(invalidate).not.toHaveBeenCalledWith({ queryKey, type: "all" });
    }
  });

  it.each([
    ["receive", () => transferHooks.useActionTransferReceive("trf-a")],
    ["approveReceipt", () => transferHooks.useActionTransferApproveReceipt("trf-a", "receipt-a")],
    ["confirmReturn", () => transferHooks.useActionTransferConfirmReturn("trf-a", "resolution-a")],
    ["approveLoss", () => transferHooks.useActionTransferApproveLoss("trf-a", "resolution-a")],
  ] as const)("invalidates RM and forecast caches after %s", async (_name, hook) => {
    for (const service of Object.values(serviceMock)) service.mockResolvedValue({ slug: "trf-a", entity_type: "RM" });
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const useHook: () => unknown = hook;
    const { result } = renderHook(() => useHook(), { wrapper });
    await act(async () => { await (result.current as unknown as MutationHandle).mutateAsync({ expected_version: 2, items: [], reason: "Alasan" }); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [INVENTORY_RM_STOCK_KEY], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: [INVENTORY_RM_STOCK_SUMMARY_KEY], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["forecast-rm"], type: "all" });
    for (const queryKey of [["inventory", "rm", "stock", "summary"], ["inventory-rm-stock"]]) {
      expect(invalidate).not.toHaveBeenCalledWith({ queryKey, type: "all" });
    }
  });
});

describe("useActionTransferSubmit scope", () => {
  it("does not toast when nothing is reserved", async () => {
    serviceMock.submit.mockRejectedValueOnce(new ApiClientError(409, "Nothing reserved", { code: "STOCK_TRANSFER_NOTHING_RESERVED" }));
    const { store, wrapper } = makeWrapper();
    const initial = store.get(errorAtom);
    const { result } = renderHook(() => useActionTransferSubmit("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.mutateAsync({ expected_version: 1 })).rejects.toBeInstanceOf(ApiClientError); });
    expect(store.get(errorAtom)).toEqual(initial);
  });

  it("uses a distinct idempotency key when bound transfer slug changes", async () => {
    const action = vi.spyOn(transferService, "submit").mockRejectedValueOnce(new Error("temporary failure")).mockRejectedValueOnce(new Error("temporary failure"));
    const { wrapper } = makeWrapper();
    const { result, rerender } = renderHook(({ slug }: { slug: string }) => useActionTransferSubmit(slug), { initialProps: { slug: "transfer-a" }, wrapper });

    await act(async () => { await expect(result.current.mutateAsync({ expected_version: 2 })).rejects.toThrow("temporary failure"); });
    rerender({ slug: "transfer-b" });
    await act(async () => { await expect(result.current.mutateAsync({ expected_version: 2 })).rejects.toThrow("temporary failure"); });

    expect(action.mock.calls[1]?.[1].idempotency_key).not.toBe(action.mock.calls[0]?.[1].idempotency_key);
  });
});

describe("useActionTransferSubmitCreated", () => {
  it("reuses key for unchanged retry and replaces it after payload changes", async () => {
    const action = vi.spyOn(transferService, "submit").mockRejectedValueOnce(new Error("temporary failure")).mockResolvedValue({ slug: "transfer-1" } as never);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useActionTransferSubmitCreated(), { wrapper });
    const variables = { slug: "transfer-1", expected_version: 2 };

    await act(async () => { await expect(result.current.mutateAsync(variables)).rejects.toThrow("temporary failure"); });
    await act(async () => { await result.current.mutateAsync(variables); });
    const firstKey = action.mock.calls[0]?.[1].idempotency_key;
    expect(firstKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(action.mock.calls[1]?.[1].idempotency_key).toBe(firstKey);

    await act(async () => { await result.current.mutateAsync({ ...variables, expected_version: 3 }); });
    expect(action.mock.calls[2]?.[1].idempotency_key).not.toBe(action.mock.calls[1]?.[1].idempotency_key);
  });

  it("replaces failed created-submit key when payload changes before success", async () => {
    const action = vi.spyOn(transferService, "submit").mockRejectedValueOnce(new Error("temporary failure")).mockResolvedValueOnce({ slug: "transfer-1" } as never);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useActionTransferSubmitCreated(), { wrapper });
    await act(async () => { await expect(result.current.mutateAsync({ slug: "transfer-1", expected_version: 2 })).rejects.toThrow("temporary failure"); });
    await act(async () => { await result.current.mutateAsync({ slug: "transfer-1", expected_version: 3 }); });
    expect(action.mock.calls[1]?.[1].idempotency_key).not.toBe(action.mock.calls[0]?.[1].idempotency_key);
  });
});

describe("transfer mutation hook wiring", () => {
  it("invalidates transfer detail after a scope-forbidden action", async () => {
    serviceMock.send.mockRejectedValueOnce(new ApiClientError(403, "Di luar cakupan gudang", { code: "STOCK_TRANSFER_SCOPE_FORBIDDEN", message: "Di luar cakupan gudang" }));
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const hook = renderHook(() => useActionTransferSend("trf-a"), { wrapper });
    await act(async () => { await expect(hook.result.current.mutateAsync({ expected_version: 4 })).rejects.toThrow("Di luar cakupan gudang"); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: warehouseTransferKeys.detail("trf-a"), type: "all" });
  });

  it("invalidates transfer detail by slug after a compound-scope action is forbidden", async () => {
    serviceMock.approveReceipt.mockRejectedValueOnce(new ApiClientError(403, "Di luar cakupan gudang", { code: "STOCK_TRANSFER_SCOPE_FORBIDDEN", message: "Di luar cakupan gudang" }));
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const hook = renderHook(() => useActionTransferApproveReceipt("trf-a", "receipt-1"), { wrapper });
    await act(async () => { await expect(hook.result.current.mutateAsync({ expected_version: 4 })).rejects.toThrow("Di luar cakupan gudang"); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: warehouseTransferKeys.detail("trf-a"), type: "all" });
  });

  it("surfaces send confirmation failures in global error state", async () => {
    serviceMock.send.mockRejectedValueOnce(new ApiClientError(409, "Transfer action rejected"));
    const { store, wrapper } = makeWrapper();
    const hook = renderHook(() => useActionTransferSend("trf-a"), { wrapper });
    await act(async () => { await expect(hook.result.current.mutateAsync({ expected_version: 4 })).rejects.toThrow("Transfer action rejected"); });
    expect(store.get(errorAtom)).toMatchObject({ message: "Transfer action rejected" });
  });

  it("surfaces loss approval failures in global error state", async () => {
    serviceMock.approveLoss.mockRejectedValueOnce(new ApiClientError(409, "Transfer action rejected"));
    const { store, wrapper } = makeWrapper();
    const hook = renderHook(() => useActionTransferApproveLoss("trf-a", "outcome-a"), { wrapper });
    await act(async () => { await expect(hook.result.current.mutateAsync({ expected_version: 4 })).rejects.toThrow("Transfer action rejected"); });
    expect(store.get(errorAtom)).toMatchObject({ message: "Transfer action rejected" });
  });

  it("surfaces outcome cancellation failures in global error state", async () => {
    serviceMock.cancelResolution.mockRejectedValueOnce(new ApiClientError(400, "Transfer action rejected"));
    const { store, wrapper } = makeWrapper();
    const hook = renderHook(() => useActionTransferCancelResolution("trf-a", "outcome-a"), { wrapper });
    await act(async () => { await expect(hook.result.current.mutateAsync({ expected_version: 4 })).rejects.toThrow("Transfer action rejected"); });
    expect(store.get(errorAtom)).toMatchObject({ message: "Transfer action rejected" });
  });

  it("calls every exported mutation service and invalidates transfer queries", async () => {
    const response = { slug: "trf-a", entity_type: "RM" };
    for (const service of Object.values(serviceMock)) service.mockResolvedValue(response);
    const body = { expected_version: 1, reason: "Alasan", items: [], entity_type: "RM", source_warehouse_slug: "wh-a", destination_warehouse_slug: "wh-b", line_id: "line-a", kind: "RETURN", qty: 1 };
    const cases = [
      ["submit", () => transferHooks.useActionTransferSubmit("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["submit", () => transferHooks.useActionTransferSubmitCreated(), (m: MutationHandle) => m.mutateAsync({ slug: "trf-a", ...body })],
      ["requestSend", () => transferHooks.useActionTransferRequestSend("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["approveSend", () => transferHooks.useActionTransferApproveSend("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["rejectSend", () => transferHooks.useActionTransferRejectSend("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["cancel", () => transferHooks.useActionTransferCancel("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["prepare", () => transferHooks.useActionTransferPrepare("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["send", () => transferHooks.useActionTransferSend("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["receive", () => transferHooks.useActionTransferReceive("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["approveReceipt", () => transferHooks.useActionTransferApproveReceipt("trf-a", "receipt-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["rejectReceipt", () => transferHooks.useActionTransferRejectReceipt("trf-a", "receipt-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["resolveDifference", () => transferHooks.useActionTransferResolveDifference("trf-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["confirmReturn", () => transferHooks.useActionTransferConfirmReturn("trf-a", "resolution-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["approveLoss", () => transferHooks.useActionTransferApproveLoss("trf-a", "resolution-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["rejectLoss", () => transferHooks.useActionTransferRejectLoss("trf-a", "resolution-a"), (m: MutationHandle) => m.mutateAsync(body)],
      ["cancelResolution", () => transferHooks.useActionTransferCancelResolution("trf-a", "resolution-a"), (m: MutationHandle) => m.mutateAsync(body)],
    ] as const;
    for (const [serviceName, hook, invoke] of cases) {
      const { queryClient, wrapper } = makeWrapper();
      const invalidate = vi.spyOn(queryClient, "invalidateQueries");
      const useHook: () => unknown = hook;
      const { result, unmount } = renderHook(() => useHook(), { wrapper });
      // reason: exported mutation hooks have distinct generic DTOs; test their common mutation boundary.
      await act(async () => { await invoke(result.current as unknown as MutationHandle); });
      expect(serviceMock[serviceName]).toHaveBeenCalled();
      expect(serviceMock[serviceName].mock.calls[0]?.at(-1)).toMatchObject({ idempotency_key: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i) });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: warehouseTransferKeys.all, type: "all" });
      unmount();
      vi.clearAllMocks();
      for (const service of Object.values(serviceMock)) service.mockResolvedValue(response);
    }
  });
});

type MutationHandle = { mutateAsync: (variables: Record<string, unknown>) => Promise<unknown> };



describe("reservation reduction outcome", () => {
  const payload = { lines: [{ line_id: "line-a", reserved_qty: 1 }], reason: "Alasan", expected_version: 4 };
  const lost = () => new ApiOutcomeUnknownError("network", new Error("lost"));
  const user = { id: "user-a", email: "a@example.com", status: "ACTIVE" as const, role: "STAFF", permissions: [], profile: { first_name: "A", last_name: null, photo: null } };
  it("invalidates commit keys after reduction", async () => {
    const { wrapper, queryClient } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    serviceMock.reduceReservation.mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useActionReduceTransferReservation("trf-a"), { wrapper });
    await act(async () => { await result.current.submit(payload); });
    expect(invalidate.mock.calls.map(([arg]) => arg)).toEqual([
      { queryKey: warehouseTransferKeys.all, refetchType: "none" },
      { queryKey: warehouseMyTasksKeys.all, type: "all" },
      { queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" },
      { queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" },
      { queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" },
    ]);
  });
  it("does not send a queued offline command after identity changes", async () => {
    const { wrapper, store, queryClient } = makeWrapper();
    queryClient.mount(); store.set(currentUserAtom, user); onlineManager.setOnline(false);
    const { result } = renderHook(() => transferHooks.useActionReduceTransferReservation("trf-a"), { wrapper });
    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = result.current.submit(payload).catch(() => undefined); });
    await waitFor(() => expect(result.current.status).toBe("saving"));
    act(() => store.set(currentUserAtom, { ...user, id: "user-b" }));
    await waitFor(() => expect(result.current.status).toBe("uncertain"));
    await act(async () => { onlineManager.setOnline(true); await pending; });
    expect(serviceMock.reduceReservation).not.toHaveBeenCalled();
    queryClient.unmount();
  });
  it("unlocks a confirmed rejection", async () => {
    const { wrapper } = makeWrapper();
    serviceMock.reduceReservation.mockRejectedValueOnce(new ApiClientError(400, "Invalid", { code: "INVALID" })).mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useActionReduceTransferReservation("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiClientError); });
    act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
    await act(async () => { await result.current.submit(payload); });
    expect(serviceMock.reduceReservation.mock.calls[0][1]).toEqual(serviceMock.reduceReservation.mock.calls[1][1]);
  });
  it("resends the same key and payload after a lost answer", async () => {
    const { wrapper } = makeWrapper();
    serviceMock.reduceReservation.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useActionReduceTransferReservation("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    expect(result.current.status).toBe("uncertain");
    await act(async () => { await result.current.resend(); });
    expect(serviceMock.reduceReservation.mock.calls[0][1]).toEqual(serviceMock.reduceReservation.mock.calls[1][1]);
  });
  it.each([429, 422])("keeps uncertainty after resend rejection %s", async (status) => {
    const { wrapper } = makeWrapper();
    serviceMock.reduceReservation.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(status, "Invalid", {}));
    const { result } = renderHook(() => transferHooks.useActionReduceTransferReservation("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
    expect(result.current.status).toBe("uncertain");
  });
  it.each(["STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_RESERVATION_BELOW_PREPARED"])("unlocks a listed post-replay rejection %s", async (code) => {
    const { wrapper } = makeWrapper(); serviceMock.reduceReservation.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(409, "Ditolak", { code }));
    const { result } = renderHook(() => transferHooks.useActionReduceTransferReservation("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
    expect(result.current.postReplayRejection).toBeTruthy();
    act(() => { if (result.current.postReplayRejection) result.current.acknowledge(result.current.postReplayRejection.key); });
    expect(result.current.attempt).toBeNull();
  });
  it("sends nothing after the identity changes", async () => {
    const { wrapper, store } = makeWrapper(); store.set(currentUserAtom, user);
    serviceMock.reduceReservation.mockRejectedValueOnce(lost());
    const { result } = renderHook(() => transferHooks.useActionReduceTransferReservation("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    act(() => store.set(currentUserAtom, { ...user, id: "user-b" }));
    await act(async () => { await result.current.resend(); });
    expect(serviceMock.reduceReservation).toHaveBeenCalledTimes(1);
  });
  it("keeps a confirmed success when refresh fails", async () => {
    const { wrapper, queryClient } = makeWrapper(); serviceMock.reduceReservation.mockResolvedValueOnce({ slug: "trf-a" });
    const key = warehouseTransferKeys.detail("trf-a");
    queryClient.setQueryDefaults(key, { queryFn: () => Promise.reject(new Error("refresh failed")) });
    queryClient.setQueryData(key, { slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useActionReduceTransferReservation("trf-a"), { wrapper });
    await act(async () => { expect((await result.current.submit(payload)).sent).toBe(true); });
    await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
  });
});

// CODE review fe r1, c-F1 (FS12): the outlet receipt is an S11 write. A lost answer keeps the key and the payload.
describe("outlet receipt outcome", () => {
  const item = "00000000-0000-4000-8000-000000000001";
  const payload = { expected_version: 4, lines: [{ item_id: item, received_qty: 2 }] };
  const lost = () => new ApiOutcomeUnknownError("network", new Error("lost"));
  const response = { slug: "trf-a", entity_type: "FG", stock_domain: "ITEM" };
  const user = { id: "user-a", email: "a@example.com", status: "ACTIVE" as const, role: "STAFF", permissions: [], profile: { first_name: "A", last_name: null, photo: null } };
  const keyOf = (call: number) => serviceMock.outletReceipt.mock.calls[call][1].idempotency_key;

  it("sends one key per payload, with the identity guard, and refreshes transfer, item stock, and outlet stock", async () => {
    serviceMock.outletReceipt.mockResolvedValueOnce(response);
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => transferHooks.useActionTransferOutletReceipt("trf-a"), { wrapper });
    await act(async () => { expect((await result.current.submit(payload)).sent).toBe(true); });
    expect(serviceMock.outletReceipt.mock.calls.map((call) => call[0])).toEqual(["trf-a"]);
    expect(typeof serviceMock.outletReceipt.mock.calls[0][2]).toBe("function");
    expect(keyOf(0)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(invalidate.mock.calls.map(([arg]) => arg)).toEqual(expect.arrayContaining([
      { queryKey: warehouseTransferKeys.all, refetchType: "none" },
      { queryKey: warehouseMyTasksKeys.all, type: "all" },
      { queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" },
      { queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" },
      { queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" },
    ]));
  });

  it("keeps the key and refuses a changed payload after a lost answer, then resends the same key and payload", async () => {
    serviceMock.outletReceipt.mockRejectedValueOnce(lost()).mockResolvedValueOnce(response);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => transferHooks.useActionTransferOutletReceipt("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    expect(result.current.status).toBe("uncertain");
    const changed = { ...payload, lines: [{ item_id: item, received_qty: 1 }] };
    await act(async () => { expect(await result.current.submit(changed)).toEqual({ sent: false, reason: "blocked" }); });
    expect(serviceMock.outletReceipt).toHaveBeenCalledTimes(1);
    expect(result.current.attempt?.payload).toEqual(payload);
    await act(async () => { expect((await result.current.resend()).sent).toBe(true); });
    expect(serviceMock.outletReceipt).toHaveBeenCalledTimes(2);
    expect(keyOf(1)).toBe(keyOf(0));
    expect(serviceMock.outletReceipt.mock.calls[1][0]).toBe("trf-a");
    expect(serviceMock.outletReceipt.mock.calls[1][1]).toEqual(serviceMock.outletReceipt.mock.calls[0][1]);
  });

  it("keeps the same slot attempt when the page supplies the slot and a new hook mounts after a close", async () => {
    serviceMock.outletReceipt.mockRejectedValueOnce(lost()).mockResolvedValueOnce(response);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => {
      const slot = useCommandAttemptSlot<transferHooks.OutletReceiptAttempt, string | null, string>();
      return { slot, first: transferHooks.useActionTransferOutletReceipt("trf-a", slot) };
    }, { wrapper });
    await act(async () => { await expect(result.current.first.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    const { result: reopened } = renderHook(() => transferHooks.useActionTransferOutletReceipt("trf-a", result.current.slot), { wrapper });
    expect(reopened.current.attempt?.payload).toEqual(payload);
    await act(async () => { await reopened.current.resend(); });
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it.each([429, 422])("keeps uncertainty after a resend rejection %s", async (status) => {
    serviceMock.outletReceipt.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(status, "Invalid", {}));
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => transferHooks.useActionTransferOutletReceipt("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
    expect(result.current.status).toBe("uncertain");
    expect(result.current.postReplayRejection).toBeNull();
  });

  it.each(["STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_QUANTITY_INVALID"])("unlocks a listed post-replay rejection %s", async (code) => {
    serviceMock.outletReceipt.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(409, "Ditolak", { code }));
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => transferHooks.useActionTransferOutletReceipt("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
    expect(result.current.postReplayRejection).toBeTruthy();
    act(() => { if (result.current.postReplayRejection) result.current.acknowledge(result.current.postReplayRejection.key); });
    expect(result.current.attempt).toBeNull();
  });

  it("keeps the key of a confirmed first rejection for an unchanged retry", async () => {
    serviceMock.outletReceipt.mockRejectedValueOnce(new ApiClientError(400, "Invalid", { code: "STOCK_TRANSFER_QUANTITY_INVALID" })).mockResolvedValueOnce(response);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => transferHooks.useActionTransferOutletReceipt("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiClientError); });
    act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
    await act(async () => { await result.current.submit(payload); });
    expect(keyOf(1)).toBe(keyOf(0));
  });

  it("does not send a queued offline command after the identity changes", async () => {
    const { wrapper, store, queryClient } = makeWrapper();
    queryClient.mount(); store.set(currentUserAtom, user); onlineManager.setOnline(false);
    const { result } = renderHook(() => transferHooks.useActionTransferOutletReceipt("trf-a"), { wrapper });
    let pending: Promise<unknown> = Promise.resolve();
    act(() => { pending = result.current.submit(payload).catch(() => undefined); });
    await waitFor(() => expect(result.current.status).toBe("saving"));
    act(() => store.set(currentUserAtom, { ...user, id: "user-b" }));
    await waitFor(() => expect(result.current.status).toBe("uncertain"));
    await act(async () => { onlineManager.setOnline(true); await pending; });
    expect(serviceMock.outletReceipt).not.toHaveBeenCalled();
    queryClient.unmount();
  });
});

describe("create outcome", () => {
  const payload = { entity_type: "FG" as const, source_warehouse_slug: "a", destination_warehouse_slug: "b", items: [{ item_id: "00000000-0000-4000-8000-000000000001", stock_condition: "GOOD" as const, qty: 1 }] };
  const lost = () => new ApiOutcomeUnknownError("network", new Error("lost"));
  const user = { id: "user-a", email: "a@example.com", status: "ACTIVE" as const, role: "STAFF", permissions: [], profile: { first_name: "A", last_name: null, photo: null } };
  it("invalidates item stock on create commit", async () => {
    const { wrapper, queryClient } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    serviceMock.create.mockResolvedValueOnce({ slug: "trf-a", stock_domain: "ITEM" });
    const { result } = renderHook(() => transferHooks.useFormTransferCreate(), { wrapper });
    await act(async () => { await result.current.submit(payload); });
    expect(invalidate.mock.calls.map(([arg]) => arg)).toEqual([
      { queryKey: warehouseTransferKeys.all, refetchType: "none" },
      { queryKey: warehouseMyTasksKeys.all, type: "all" },
      { queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" },
      { queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" },
      { queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" },
    ]);
  });
  it("unlocks a confirmed rejection", async () => {
    const { wrapper } = makeWrapper(); serviceMock.create.mockRejectedValueOnce(new ApiClientError(400, "Invalid", {})).mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useFormTransferCreate(), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiClientError); });
    act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
    await act(async () => { await result.current.submit(payload); });
    expect(serviceMock.create.mock.calls[0][0]).toEqual(serviceMock.create.mock.calls[1][0]);
  });
  it("resends the same key and payload", async () => {
    const { wrapper } = makeWrapper(); serviceMock.create.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useFormTransferCreate(), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    expect(result.current.status).toBe("uncertain"); await act(async () => { await result.current.resend(); });
    expect(serviceMock.create.mock.calls[0][0]).toEqual(serviceMock.create.mock.calls[1][0]);
  });
  it.each([429, 422])("remains uncertain after resend rejection %s", async (status) => {
    const { wrapper } = makeWrapper(); serviceMock.create.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(status, "Invalid", {}));
    const { result } = renderHook(() => transferHooks.useFormTransferCreate(), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
    expect(result.current.status).toBe("uncertain");
  });
  it.each(["STOCK_INSUFFICIENT", "STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_DOMAIN_INVALID"])("unlocks a listed post-replay rejection %s", async (code) => {
    const { wrapper } = makeWrapper(); serviceMock.create.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(409, "Ditolak", { code }));
    const { result } = renderHook(() => transferHooks.useFormTransferCreate(), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
    expect(result.current.postReplayRejection).toBeTruthy();
    act(() => { if (result.current.postReplayRejection) result.current.acknowledge(result.current.postReplayRejection.key); });
    expect(result.current.attempt).toBeNull();
  });
  it("does not resend after identity change", async () => {
    const { wrapper, store } = makeWrapper(); store.set(currentUserAtom, user); serviceMock.create.mockRejectedValueOnce(lost());
    const { result } = renderHook(() => transferHooks.useFormTransferCreate(), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    act(() => store.set(currentUserAtom, { ...user, id: "user-b" })); await act(async () => { await result.current.resend(); });
    expect(serviceMock.create).toHaveBeenCalledTimes(1);
  });
  it("keeps success after refresh failure", async () => {
    const { wrapper, queryClient } = makeWrapper();
    const key = warehouseTransferKeys.list({ page: 1 });
    queryClient.setQueryDefaults(key, { queryFn: () => Promise.reject(new Error("refresh failed")) });
    queryClient.setQueryData(key, { items: [] });
    serviceMock.create.mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useFormTransferCreate(), { wrapper });
    await act(async () => { expect((await result.current.submit(payload)).sent).toBe(true); });
    await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
  });
});

describe("edit outcome", () => {
  const payload = { expected_version: 1, entity_type: "FG" as const, source_warehouse_slug: "a", destination_warehouse_slug: "b", items: [{ item_id: "00000000-0000-4000-8000-000000000001", stock_condition: "GOOD" as const, qty: 1 }] };
  const lost = () => new ApiOutcomeUnknownError("network", new Error("lost"));
  const user = { id: "user-a", email: "a@example.com", status: "ACTIVE" as const, role: "STAFF", permissions: [], profile: { first_name: "A", last_name: null, photo: null } };
  it("refreshes cached detail successfully and invalidates commit keys", async () => {
    const { wrapper, queryClient } = makeWrapper();
    const key = warehouseTransferKeys.detail("trf-a");
    queryClient.setQueryDefaults(key, { queryFn: () => Promise.resolve({ slug: "trf-a" }) });
    queryClient.setQueryData(key, { slug: "trf-a" });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    serviceMock.edit.mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useFormTransferEdit("trf-a"), { wrapper });
    await act(async () => { await result.current.submit(payload); });
    await waitFor(() => expect(result.current.status).toBe("success"));
    expect(invalidate.mock.calls.map(([arg]) => arg)).toEqual([
      { queryKey: warehouseTransferKeys.all, refetchType: "none" },
      { queryKey: warehouseMyTasksKeys.all, type: "all" },
      { queryKey: [ITEM_STOCK_QUERY_ROOT], type: "all" },
      { queryKey: [ITEM_STOCK_TAB_QUERY_ROOT], type: "all" },
      { queryKey: [OUTLET_ITEM_STOCK_QUERY_ROOT], type: "all" },
    ]);
  });
  it("does not fail refresh when detail is absent", async () => {
    const { wrapper } = makeWrapper(); serviceMock.edit.mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useFormTransferEdit("trf-a"), { wrapper });
    await act(async () => { await result.current.submit(payload); });
    await waitFor(() => expect(result.current.status).toBe("success"));
  });
  it("unlocks a confirmed rejection", async () => {
    const { wrapper } = makeWrapper(); serviceMock.edit.mockRejectedValueOnce(new ApiClientError(400, "Invalid", {})).mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useFormTransferEdit("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiClientError); });
    act(() => { if (result.current.firstSendFailure) result.current.acknowledge(result.current.firstSendFailure.key); });
    await act(async () => { await result.current.submit(payload); });
    expect(serviceMock.edit.mock.calls[0][1]).toEqual(serviceMock.edit.mock.calls[1][1]);
  });
  it("resends the same key and payload", async () => {
    const { wrapper } = makeWrapper(); serviceMock.edit.mockRejectedValueOnce(lost()).mockResolvedValueOnce({ slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useFormTransferEdit("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    expect(result.current.status).toBe("uncertain"); await act(async () => { await result.current.resend(); });
    expect(serviceMock.edit.mock.calls[0][1]).toEqual(serviceMock.edit.mock.calls[1][1]);
  });
  it.each([429, 422])("remains uncertain after resend rejection %s", async (status) => {
    const { wrapper } = makeWrapper(); serviceMock.edit.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(status, "Invalid", {}));
    const { result } = renderHook(() => transferHooks.useFormTransferEdit("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
    expect(result.current.status).toBe("uncertain");
  });
  it.each(["STOCK_INSUFFICIENT", "STALE_VERSION", "STOCK_TRANSFER_STATE_INVALID", "STOCK_TRANSFER_DOMAIN_INVALID"])("unlocks a listed post-replay rejection %s", async (code) => {
    const { wrapper } = makeWrapper(); serviceMock.edit.mockRejectedValueOnce(lost()).mockRejectedValueOnce(new ApiClientError(409, "Ditolak", { code }));
    const { result } = renderHook(() => transferHooks.useFormTransferEdit("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    await act(async () => { await expect(result.current.resend()).rejects.toBeInstanceOf(ApiClientError); });
    expect(result.current.postReplayRejection).toBeTruthy();
    act(() => { if (result.current.postReplayRejection) result.current.acknowledge(result.current.postReplayRejection.key); });
    expect(result.current.attempt).toBeNull();
  });
  it("does not resend after identity change", async () => {
    const { wrapper, store } = makeWrapper(); store.set(currentUserAtom, user); serviceMock.edit.mockRejectedValueOnce(lost());
    const { result } = renderHook(() => transferHooks.useFormTransferEdit("trf-a"), { wrapper });
    await act(async () => { await expect(result.current.submit(payload)).rejects.toBeInstanceOf(ApiOutcomeUnknownError); });
    act(() => store.set(currentUserAtom, { ...user, id: "user-b" })); await act(async () => { await result.current.resend(); });
    expect(serviceMock.edit).toHaveBeenCalledTimes(1);
  });
  it("keeps success after refresh failure", async () => {
    const { wrapper, queryClient } = makeWrapper(); serviceMock.edit.mockResolvedValueOnce({ slug: "trf-a" });
    const key = warehouseTransferKeys.detail("trf-a");
    queryClient.setQueryDefaults(key, { queryFn: () => Promise.reject(new Error("refresh failed")) });
    queryClient.setQueryData(key, { slug: "trf-a" });
    const { result } = renderHook(() => transferHooks.useFormTransferEdit("trf-a"), { wrapper });
    await act(async () => { expect((await result.current.submit(payload)).sent).toBe(true); });
    await waitFor(() => expect(result.current.status).toBe("refresh-failed"));
  });
});

describe("S7f outlet transfer: reads, receipt, and list filters", () => {
  it("keys the outlet option queries under the transfer root and splits them by query", () => {
    const warehouses = transferQueries.outletWarehouses({ outlet_slug: "otl-tp" });
    const items = transferQueries.outletItemOptions({ source_outlet_slug: "otl-tp", take: 25 });
    expect(warehouses.queryKey.slice(0, warehouseTransferKeys.all.length)).toEqual(warehouseTransferKeys.all);
    expect(items.queryKey.slice(0, warehouseTransferKeys.all.length)).toEqual(warehouseTransferKeys.all);
    expect(warehouses.queryKey).not.toEqual(transferQueries.outletWarehouses({ outlet_slug: "otl-bm" }).queryKey);
    expect(items.queryKey).not.toEqual(transferQueries.outletItemOptions({ source_outlet_slug: "otl-tp", search: "gor", take: 25 }).queryKey);
  });

  it("calls the outlet option services with the query and stays idle without one", async () => {
    serviceMock.outletWarehouseOptions.mockResolvedValue([]);
    serviceMock.outletItemOptions.mockResolvedValue([]);
    const { wrapper } = makeWrapper();
    const idleWarehouses = renderHook(() => transferHooks.useTransferOutletWarehouses(undefined), { wrapper });
    const idleItems = renderHook(() => transferHooks.useTransferOutletItemOptions(undefined), { wrapper });
    expect(idleWarehouses.result.current.fetchStatus).toBe("idle");
    expect(idleItems.result.current.fetchStatus).toBe("idle");
    expect(serviceMock.outletWarehouseOptions).not.toHaveBeenCalled();
    expect(serviceMock.outletItemOptions).not.toHaveBeenCalled();
    const warehouses = renderHook(() => transferHooks.useTransferOutletWarehouses({ outlet_slug: "otl-tp" }), { wrapper });
    const items = renderHook(() => transferHooks.useTransferOutletItemOptions({ source_outlet_slug: "otl-tp", take: 25 }), { wrapper });
    await waitFor(() => expect(warehouses.result.current.isSuccess && items.result.current.isSuccess).toBe(true));
    expect(serviceMock.outletWarehouseOptions.mock.calls).toEqual([[{ outlet_slug: "otl-tp" }]]);
    expect(serviceMock.outletItemOptions.mock.calls).toEqual([[{ source_outlet_slug: "otl-tp", take: 25 }]]);
  });


  it("the list state carries the outlet and direction filters and clears them on reset", () => {
    const navigate = vi.fn();
    useSearchMock.mockReturnValue({ page: 2, take: 20, outlet: "otl-tp", direction: "RETURN" });
    useNavigateMock.mockReturnValue(navigate);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useTransferTableState(), { wrapper });
    expect(result.current.queryParams).toMatchObject({ outlet: "otl-tp", direction: "RETURN" });
    act(() => { result.current.setOutlet("otl-bm"); result.current.setDirection("SHIPMENT"); result.current.reset(); });
    const updates = navigate.mock.calls.map(([arg]) => arg.search({ page: 2, take: 20, outlet: "otl-tp", direction: "RETURN" }));
    expect(updates[0]).toMatchObject({ outlet: "otl-bm", page: 1 });
    expect(updates[1]).toMatchObject({ direction: "SHIPMENT", page: 1 });
    expect(updates[2]).toMatchObject({ outlet: undefined, direction: undefined, page: 1 });
  });
});
