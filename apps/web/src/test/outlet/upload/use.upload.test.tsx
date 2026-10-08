/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider } from "jotai";
import type { ReactNode } from "react";
import { ApiClientError } from "@/lib/api";
vi.mock("@/features/outlet/upload/upload.service", () => ({ preview: vi.fn(), getPreview: vi.fn(), execute: vi.fn() }));
import * as service from "@/features/outlet/upload/upload.service";
import { useOutletUploadPreview, useOutletUploadState } from "@/features/outlet/upload/use.upload";
import { preview, detail, saved } from "./fixtures";
const file = new File(["[]"], "sales.json");
const clients: QueryClient[] = [];
function wrapper() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    clients.push(client);
    return { client, Wrapper: ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}><Provider>{children}</Provider></QueryClientProvider> };
}
afterEach(() => { cleanup(); clients.splice(0).forEach((client) => client.clear()); vi.resetAllMocks(); });
async function ready() {
    const setup = wrapper();
    vi.mocked(service.preview).mockResolvedValue(preview);
    const hook = renderHook(() => useOutletUploadState("SALES"), { wrapper: setup.Wrapper });
    act(() => hook.result.current.selectFile(file));
    await act(async () => { await hook.result.current.createPreview(); });
    return { ...hook, ...setup };
}
it("does not fetch preview without a session", async () => {
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useOutletUploadPreview("SALES", undefined, { page: 1, take: 25 }), { wrapper: Wrapper });
    expect(result.current.isLoading).toBe(false);
    expect(service.getPreview).not.toHaveBeenCalled();
});
it("uses the preview factory to read invalid rows", async () => {
    vi.mocked(service.getPreview).mockResolvedValueOnce(detail);
    const { Wrapper } = wrapper();
    const { result } = renderHook(() => useOutletUploadPreview("SALES", preview.upload_id, { page: 1, take: 25 }), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data).toEqual(detail));
    expect(service.getPreview).toHaveBeenCalledWith("SALES", preview.upload_id, { page: 1, take: 25 });
});
it("previews then saves only the selected session and clears only its preview cache", async () => {
    const { result, client } = await ready();
    client.setQueryData(["outlet-upload", "SALES", "preview", preview.upload_id, { page: 1, take: 25 }], detail);
    client.setQueryData(["outlet-upload", "BARDAT", "preview", preview.upload_id], detail);
    client.setQueryData(["outlets"], "unchanged");
    client.setQueryData(["outlet-view", "reader", "SALES", { month: 4 }], "old sales");
    client.setQueryData(["outlet-view", "reader", "BARDAT", { month: 4 }], "old bardat");
    vi.mocked(service.execute).mockResolvedValueOnce(saved);
    await act(async () => { await result.current.save(); });
    expect(service.preview).toHaveBeenCalledWith("SALES", file);
    expect(service.execute).toHaveBeenCalledWith("SALES", { upload_id: preview.upload_id });
    expect(result.current.state.result).toEqual(saved);
    expect(result.current.canSave).toBe(false);
    expect(client.getQueryData(["outlet-upload", "SALES", "preview", preview.upload_id, { page: 1, take: 25 }])).toBeUndefined();
    expect(client.getQueryData(["outlet-upload", "BARDAT", "preview", preview.upload_id])).toEqual(detail);
    expect(client.getQueryData(["outlets"])).toBe("unchanged");
    expect(client.getQueryState(["outlet-view", "reader", "SALES", { month: 4 }])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["outlet-view", "reader", "BARDAT", { month: 4 }])?.isInvalidated).toBe(false);
});
it("blocks concurrent save calls and selection while saving", async () => {
    const { result } = await ready();
    let resolve!: (value: typeof saved) => void;
    vi.mocked(service.execute).mockReturnValueOnce(new Promise((r) => { resolve = r; }));
    let pending!: Promise<void>;
    act(() => { pending = result.current.save(); });
    await waitFor(() => expect(service.execute).toHaveBeenCalledTimes(1));
    await act(async () => { await result.current.save(); result.current.selectFile(new File(["[]"], "new.json")); });
    expect(service.execute).toHaveBeenCalledTimes(1);
    expect(result.current.state.file).toBe(file);
    await act(async () => { resolve(saved); await pending; });
});
it.each([404, 409])("requires new preview after session error %s", async (status) => {
    const { result } = await ready();
    vi.mocked(service.execute).mockRejectedValueOnce(new ApiClientError(status, "Preview ulang"));
    await act(async () => { await result.current.save(); });
    expect(result.current.state.requiresPreview).toBe(true);
    expect(result.current.state.preview).toEqual(preview);
    expect(result.current.canSave).toBe(false);
    expect(result.current.state.result).toBeNull();
});
it("retains retryable preview after storage failure and clears it on new file", async () => {
    const { result } = await ready();
    vi.mocked(service.execute).mockRejectedValueOnce(new ApiClientError(502, "Storage gagal"));
    await act(async () => { await result.current.save(); });
    expect(result.current.canSave).toBe(true);
    act(() => result.current.selectFile(file));
    expect(result.current.state.preview).toBeNull();
    expect(result.current.error).toBeNull();
});
