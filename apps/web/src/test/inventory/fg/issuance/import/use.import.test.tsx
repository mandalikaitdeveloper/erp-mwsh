/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/fg/issuance/import/import.service", () => ({
    preview: vi.fn(),
    getPreview: vi.fn(),
    execute: vi.fn(),
    getStatus: vi.fn(),
}));

import * as importService from "@/features/inventory/fg/issuance/import/import.service";
import {
    useFormFGIssuanceImportUpload,
    useFormFGIssuanceImportExecute,
    useFGIssuanceImportStatus,
} from "@/features/inventory/fg/issuance/import/use.import";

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
    return { wrapper };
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
});

describe("useFGIssuanceImportStatus", () => {
    it("does not fetch when importId is undefined", async () => {
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useFGIssuanceImportStatus(undefined), { wrapper });

        await waitFor(() => expect(result.current.isLoading).toBe(false));

        expect(getStatusMock).not.toHaveBeenCalled();
    });

    it("fetches status once when importId is a completed job", async () => {
        const { wrapper } = makeWrapper();
        getStatusMock.mockResolvedValueOnce({ import_id: "x", state: "completed", progress: 100 } as never);

        const { result } = renderHook(() => useFGIssuanceImportStatus("x"), { wrapper });

        await waitFor(() => expect(result.current.data?.state).toBe("completed"));

        expect(getStatusMock).toHaveBeenCalledWith("x");
    });
});
