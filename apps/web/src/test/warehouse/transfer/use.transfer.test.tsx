/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import * as transferService from "@/features/warehouse/transfer/transfer.service";
import { useTransferRequestSend } from "@/features/warehouse/transfer/use.transfer";

function makeWrapper() {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return { queryClient, wrapper };
}

afterEach(() => vi.restoreAllMocks());

describe("useTransferRequestSend", () => {
  it("reuses one idempotency key for retry and invalidates transfer queries after success", async () => {
    const action = vi.spyOn(transferService, "requestSend")
      .mockRejectedValueOnce(new Error("temporary failure"))
      .mockResolvedValueOnce({ slug: "transfer-1" } as never);
    const { queryClient, wrapper } = makeWrapper();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useTransferRequestSend("transfer-1"), { wrapper });
    const body = { items: [{ line_id: "line-1", prepared_qty: 4 }], expected_version: 2 };

    await act(async () => {
      await expect(result.current.mutateAsync(body)).rejects.toThrow("temporary failure");
    });
    await act(async () => { await result.current.mutateAsync(body); });

    const firstKey = action.mock.calls[0]?.[1].idempotency_key;
    expect(firstKey).toEqual(expect.any(String));
    expect(action.mock.calls[1]?.[1].idempotency_key).toBe(firstKey);
    expect(action.mock.calls[1]?.[1].items).toEqual(body.items);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["warehouse.transfer"], type: "all" });
  });
});
