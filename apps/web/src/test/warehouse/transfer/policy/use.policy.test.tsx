/** @vitest-environment jsdom */
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import { createStore } from "jotai";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const updatePolicy = vi.hoisted(() => vi.fn());
vi.mock("@/features/warehouse/transfer/policy/policy.service", () => ({ getPolicy: vi.fn(), updatePolicy }));
import { useActionUpdateTransferPolicy } from "@/features/warehouse/transfer/policy/use.policy";
import { transferPolicyKey } from "@/features/warehouse/transfer/policy/policy.queries";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("useActionUpdateTransferPolicy", () => {
  it("updates policy and invalidates policy cache after success", async () => {
    updatePolicy.mockResolvedValue({ send_approval_enabled: false, receive_approval_enabled: true, revision: 2, history: [], updated_at: new Date() });
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}><Provider store={createStore()}>{children}</Provider></QueryClientProvider>;
    const { result } = renderHook(() => useActionUpdateTransferPolicy(), { wrapper: Wrapper });
    await result.current.mutateAsync({ send_approval_enabled: false, receive_approval_enabled: true, reason: "SOP baru", expected_revision: 1 });
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: transferPolicyKey, type: "all" }));
    expect(updatePolicy).toHaveBeenCalledWith(expect.objectContaining({ reason: "SOP baru", expected_revision: 1, idempotency_key: expect.any(String) }));
  });
});
