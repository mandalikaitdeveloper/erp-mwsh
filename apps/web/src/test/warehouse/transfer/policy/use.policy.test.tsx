/** @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import { createStore } from "jotai";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { updatePolicy, getPolicy } = vi.hoisted(() => ({ updatePolicy: vi.fn(), getPolicy: vi.fn() }));
vi.mock("@/features/warehouse/transfer/policy/policy.service", () => ({ getPolicy, updatePolicy }));
import { useActionUpdateTransferPolicy, useTransferPolicy } from "@/features/warehouse/transfer/policy/use.policy";
import { transferPolicyKey, transferPolicyQuery } from "@/features/warehouse/transfer/policy/policy.queries";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";

afterEach(() => { cleanup(); vi.clearAllMocks(); });

const policy = { send_approval_enabled: true, receive_approval_enabled: false, revision: 1, history: [], updated_at: new Date("2026-01-01T00:00:00Z") };
function makeWrapper() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const store = createStore();
  const Wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}><Provider store={store}>{children}</Provider></QueryClientProvider>;
  return { qc, store, Wrapper };
}

describe("useActionUpdateTransferPolicy", () => {
  it("updates policy and invalidates policy cache after success", async () => {
    updatePolicy.mockResolvedValue({ send_approval_enabled: false, receive_approval_enabled: true, revision: 2, history: [], updated_at: new Date() });
    const { qc, store, Wrapper } = makeWrapper();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const { result } = renderHook(() => useActionUpdateTransferPolicy(), { wrapper: Wrapper });
    await act(async () => { await result.current.mutateAsync({ send_approval_enabled: false, receive_approval_enabled: true, reason: "SOP baru", expected_revision: 1 }); });
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: transferPolicyKey, type: "all" }));
    const key = updatePolicy.mock.calls[0]?.[0].idempotency_key as string;
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(updatePolicy).toHaveBeenCalledWith(expect.objectContaining({ reason: "SOP baru", expected_revision: 1, idempotency_key: key }));
    expect(store.get(notificationAtom)).toMatchObject({ title: "Pengaturan System" });
    await act(async () => { await result.current.mutateAsync({ send_approval_enabled: false, receive_approval_enabled: true, reason: "SOP baru", expected_revision: 1 }); });
    expect(updatePolicy.mock.calls[1]?.[0].idempotency_key).not.toBe(key);
  });

  it("reads policy through query factory and reports mutation failures without invalidating", async () => {
    getPolicy.mockResolvedValue(policy);
    const { qc, store, Wrapper } = makeWrapper();
    const invalidate = vi.spyOn(qc, "invalidateQueries");
    const read = renderHook(() => useTransferPolicy(), { wrapper: Wrapper });
    await waitFor(() => expect(read.result.current.data).toEqual(policy));
    expect(transferPolicyQuery().queryKey).toEqual(transferPolicyKey);
    expect(getPolicy).toHaveBeenCalledOnce();

    updatePolicy.mockRejectedValueOnce(new ApiClientError(500, "Server down")).mockRejectedValueOnce(new ApiClientError(500, "Server down")).mockResolvedValueOnce(policy);
    const mutation = renderHook(() => useActionUpdateTransferPolicy(), { wrapper: Wrapper });
    const body = { send_approval_enabled: false, receive_approval_enabled: true, reason: "SOP baru", expected_revision: 1 };
    await act(async () => { await expect(mutation.result.current.mutateAsync(body)).rejects.toThrow("Server down"); });
    const retryKey = updatePolicy.mock.calls[0]?.[0].idempotency_key;
    expect(store.get(errorAtom)).toMatchObject({ message: "Server down" });
    expect(invalidate).not.toHaveBeenCalled();
    await act(async () => { await expect(mutation.result.current.mutateAsync(body)).rejects.toThrow("Server down"); });
    expect(updatePolicy.mock.calls[1]?.[0].idempotency_key).toBe(retryKey);
    expect(invalidate).not.toHaveBeenCalled();
    await act(async () => { await mutation.result.current.mutateAsync(body); });
    expect(updatePolicy.mock.calls[1]?.[0]).toMatchObject({ reason: "SOP baru" });
    expect(updatePolicy.mock.calls[1]?.[0].idempotency_key).toBe(retryKey);
    expect(updatePolicy.mock.calls[2]?.[0].idempotency_key).toBe(retryKey);
    expect(store.get(errorAtom)).toMatchObject({ message: "Server down" });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: transferPolicyKey, type: "all" });
  });

  it("replaces failed policy key when payload changes before success", async () => {
    updatePolicy.mockRejectedValueOnce(new ApiClientError(500, "Server down")).mockResolvedValueOnce(policy);
    const { store, Wrapper } = makeWrapper();
    const mutation = renderHook(() => useActionUpdateTransferPolicy(), { wrapper: Wrapper });
    const body = { send_approval_enabled: false, receive_approval_enabled: true, reason: "SOP baru", expected_revision: 1 };
    await act(async () => { await expect(mutation.result.current.mutateAsync(body)).rejects.toThrow("Server down"); });
    const retryKey = updatePolicy.mock.calls[0]?.[0].idempotency_key;
    await act(async () => { await mutation.result.current.mutateAsync({ ...body, reason: "SOP revisi" }); });
    expect(updatePolicy.mock.calls[1]?.[0]).toMatchObject({ reason: "SOP revisi" });
    expect(updatePolicy.mock.calls[1]?.[0].idempotency_key).not.toBe(retryKey);
    expect(updatePolicy.mock.calls[1]?.[0].idempotency_key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(store.get(errorAtom)).toMatchObject({ message: "Server down" });
  });
});
