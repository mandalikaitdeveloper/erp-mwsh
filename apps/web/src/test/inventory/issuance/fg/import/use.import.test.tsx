/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/issuance/fg/import/import.service", () => ({
    preview: vi.fn(),
    getPreview: vi.fn(),
    execute: vi.fn(),
    getStatus: vi.fn(),
}));

import * as importService from "@/features/inventory/issuance/fg/import/import.service";
import {
    useFormFGIssuanceImportUpload,
    useFormFGIssuanceImportExecute,
    useFGIssuanceImportStatus,
} from "@/features/inventory/issuance/fg/import/use.import";

const previewMock = vi.mocked(importService.preview);
const executeMock = vi.mocked(importService.execute);
const getStatusMock = vi.mocked(importService.getStatus);

function makeWrapper() {
    const store = createStore();
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { wrapper, queryClient };
}

afterEach(() => vi.clearAllMocks());

describe("useFormFGIssuanceImportUpload", () => {
    it("calls preview with the selected file", async () => {
        const { wrapper } = makeWrapper();
        previewMock.mockResolvedValueOnce({ import_id: "x", total: 1, valid: 1, invalid: 0, created_at: 0, rows: [] } as never);
        const { result } = renderHook(() => useFormFGIssuanceImportUpload(), { wrapper });
        const file = new File(["CODE,QTY"], "x.csv");

        await result.current.mutateAsync(file);

        expect(previewMock).toHaveBeenCalledWith(file);
    });
});

describe("useFormFGIssuanceImportExecute", () => {
    it("calls execute with the body", async () => {
        const { wrapper } = makeWrapper();
        executeMock.mockResolvedValueOnce({ import_id: "x", jobId: "x", state: "queued" } as never);
        const { result } = renderHook(() => useFormFGIssuanceImportExecute(), { wrapper });
        const body = { import_id: "x", year: 2026, month: 7, channel_code: "ALL" };

        await result.current.mutateAsync(body);

        expect(executeMock).toHaveBeenCalledWith(body);
    });

    it("does not invalidate issuance queries when the job is only enqueued", async () => {
        const { wrapper, queryClient } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        executeMock.mockResolvedValueOnce({ import_id: "x", jobId: "x", state: "queued" } as never);
        const { result } = renderHook(() => useFormFGIssuanceImportExecute(), { wrapper });

        await result.current.mutateAsync({ import_id: "x", year: 2026, month: 7, channel_code: "ALL" });

        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useFGIssuanceImportStatus", () => {
    it("does not fetch when importId is undefined", async () => {
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useFGIssuanceImportStatus(undefined), { wrapper });

        await waitFor(() => expect(result.current.isLoading).toBe(false));

        expect(getStatusMock).not.toHaveBeenCalled();
    });

    it("fetches status once when importId is a completed job", async () => {
        const { wrapper, queryClient } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        getStatusMock.mockResolvedValueOnce({ import_id: "x", state: "completed", progress: 100 } as never);

        const { result } = renderHook(() => useFGIssuanceImportStatus("x"), { wrapper });

        await waitFor(() => expect(result.current.data?.state).toBe("completed"));

        expect(getStatusMock).toHaveBeenCalledWith("x");
        await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2));
        expect(invalidate).toHaveBeenNthCalledWith(1, {
            queryKey: ["inventory", "issuance", "fg", "list"],
            type: "all",
        });
        expect(invalidate).toHaveBeenNthCalledWith(2, {
            queryKey: ["inventory", "issuance", "fg", "rekap"],
            type: "all",
        });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(invalidate).toHaveBeenCalledTimes(2);
    });
    it("invalidates each completed import once and never invalidates active multi jobs", async () => {
        const { wrapper, queryClient } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        getStatusMock.mockResolvedValue({ import_id: "multi", state: "active", progress: 50 });
        const { result, rerender } = renderHook(({ id }) => useFGIssuanceImportStatus(id), { wrapper, initialProps: { id: "multi" } });
        await waitFor(() => expect(result.current.data?.state).toBe("active"));
        expect(invalidate).not.toHaveBeenCalled();
        getStatusMock.mockResolvedValue({ import_id: "multi", state: "completed", progress: 100 });
        await result.current.refetch();
        await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2));
        await result.current.refetch();
        expect(invalidate).toHaveBeenCalledTimes(2);
        rerender({ id: "next" });
        await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(4));
        rerender({ id: "multi" });
        await waitFor(() => expect(result.current.data?.state).toBe("completed"));
        expect(invalidate).toHaveBeenCalledTimes(4);
        queryClient.clear();
    });

    it("polls active jobs until completion then stops polling", async () => {
        const { wrapper, queryClient } = makeWrapper();
        getStatusMock.mockResolvedValueOnce({ import_id: "poll", state: "active", progress: 50 }).mockResolvedValue({ import_id: "poll", state: "completed", progress: 100 });
        const { result } = renderHook(() => useFGIssuanceImportStatus("poll"), { wrapper });
        await waitFor(() => expect(result.current.data?.state).toBe("active"));
        await waitFor(() => expect(result.current.data?.state).toBe("completed"), { timeout: 2500 });
        expect(getStatusMock).toHaveBeenCalledTimes(2);
        await new Promise((resolve) => setTimeout(resolve, 1600));
        expect(getStatusMock).toHaveBeenCalledTimes(2);
        queryClient.clear();
    });

});
