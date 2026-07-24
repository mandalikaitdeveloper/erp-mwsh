/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/issuance/rm/import/import.service", () => ({
    preview: vi.fn(),
    getPreview: vi.fn(),
    execute: vi.fn(),
    getStatus: vi.fn(),
}));

import * as importService from "@/features/inventory/issuance/rm/import/import.service";
import {
    useFormRMIssuanceImportUpload,
    useFormRMIssuanceImportExecute,
    useRMIssuanceImportStatus,
} from "@/features/inventory/issuance/rm/import/use.import";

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

describe("useFormRMIssuanceImportUpload", () => {
    it("calls preview with the selected file", async () => {
        const { wrapper } = makeWrapper();
        previewMock.mockResolvedValueOnce({ import_id: "x", total: 1, valid: 1, invalid: 0, created_at: 0, rows: [] } as never);
        const { result } = renderHook(() => useFormRMIssuanceImportUpload(), { wrapper });
        const file = new File(["BARCODE,QTY"], "x.csv");

        await result.current.mutateAsync(file);

        expect(previewMock).toHaveBeenCalledWith(file);
    });
});

describe("useFormRMIssuanceImportExecute", () => {
    it("calls execute with the body", async () => {
        const { wrapper } = makeWrapper();
        executeMock.mockResolvedValueOnce({ import_id: "x", jobId: "x", state: "queued" } as never);
        const { result } = renderHook(() => useFormRMIssuanceImportExecute(), { wrapper });
        const body = { import_id: "x", year: 2026, month: 7, channel_code: "ALL" };

        await result.current.mutateAsync(body);

        expect(executeMock).toHaveBeenCalledWith(body);
    });

    it("does not invalidate issuance queries when the job is only enqueued", async () => {
        const { wrapper, queryClient } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        executeMock.mockResolvedValueOnce({ import_id: "x", jobId: "x", state: "queued" } as never);
        const { result } = renderHook(() => useFormRMIssuanceImportExecute(), { wrapper });

        await result.current.mutateAsync({ import_id: "x", year: 2026, month: 7, channel_code: "ALL" });

        expect(invalidate).not.toHaveBeenCalled();
    });
});

describe("useRMIssuanceImportStatus", () => {
    it("does not fetch when importId is undefined", async () => {
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useRMIssuanceImportStatus(undefined), { wrapper });

        await waitFor(() => expect(result.current.isLoading).toBe(false));

        expect(getStatusMock).not.toHaveBeenCalled();
    });

    it("fetches status once when importId is a completed job", async () => {
        const { wrapper, queryClient } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        getStatusMock.mockResolvedValueOnce({ import_id: "x", state: "completed", progress: 100 } as never);

        const { result } = renderHook(() => useRMIssuanceImportStatus("x"), { wrapper });

        await waitFor(() => expect(result.current.data?.state).toBe("completed"));

        expect(getStatusMock).toHaveBeenCalledWith("x");
        await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(2));
        expect(invalidate).toHaveBeenNthCalledWith(1, {
            queryKey: ["inventory", "issuance", "rm", "list"],
            type: "all",
        });
        expect(invalidate).toHaveBeenNthCalledWith(2, {
            queryKey: ["inventory", "issuance", "rm", "rekap"],
            type: "all",
        });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(invalidate).toHaveBeenCalledTimes(2);
    });
});
