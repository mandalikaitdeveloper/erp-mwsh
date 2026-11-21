/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const { useNavigateMock, useSearchMock } = vi.hoisted(() => ({ useNavigateMock: vi.fn(), useSearchMock: vi.fn() }));

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useNavigate: useNavigateMock, useSearch: useSearchMock }));

import * as transferService from "@/features/warehouse/transfer/transfer.service";
import { useActionTransferRequestSend, useActionTransferRejectSend, useActionTransferSend, useActionTransferSubmit, useActionTransferSubmitCreated, useTransferTableState } from "@/features/warehouse/transfer/use.transfer";

function makeWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const store = createStore();
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}><JotaiProvider store={store}>{children}</JotaiProvider></QueryClientProvider>;
  return { queryClient, wrapper };
}

afterEach(() => vi.restoreAllMocks());

describe("useTransferTableState", () => {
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
});

describe("useActionTransferRequestSend", () => {
  it("reuses one idempotency key for retry and invalidates transfer queries after success", async () => {
    const action = vi.spyOn(transferService, "requestSend")
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValueOnce({ slug: "transfer-1" } as never);
    const { queryClient, wrapper } = makeWrapper();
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
  });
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

describe("stock posting invalidation", () => {
  it("invalidates matching FG stock and forecast caches after send", async () => {
    vi.spyOn(transferService, "send").mockResolvedValue({ slug: "transfer-1", entity_type: "FG" } as never);
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useActionTransferSend("transfer-1"), { wrapper });
    await act(async () => { await result.current.mutateAsync({ expected_version: 2 }); });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg.stock"], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["inventory.fg.stock.summary"], type: "all" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["forecast-rm"], type: "all" });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ["inventory.rm.stock"], type: "all" });
  });
});

describe("useActionTransferSubmit scope", () => {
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
    expect(action.mock.calls[2]?.[1].idempotency_key).not.toBe(firstKey);
  });
});
