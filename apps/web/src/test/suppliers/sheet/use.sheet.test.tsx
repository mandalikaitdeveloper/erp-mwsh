/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/suppliers/sheet/sheet.service", () => ({
    resyncOne: vi.fn(),
    resyncFailed: vi.fn(),
    resyncAll: vi.fn(),
    getResyncAllStatus: vi.fn(),
}));

import * as sheetService from "@/features/suppliers/sheet/sheet.service";
import {
    useSupplierSheetSync,
    useSupplierResyncAll,
    supplierSheetSyncDisabledAtom,
} from "@/features/suppliers/sheet/use.sheet";
import { ApiClientError } from "@/lib/api";
import { notificationAtom, errorAtom } from "@/shared/store";

const resyncOneMock = vi.mocked(sheetService.resyncOne);
const resyncFailedMock = vi.mocked(sheetService.resyncFailed);
const resyncAllMock = vi.mocked(sheetService.resyncAll);
const getResyncAllStatusMock = vi.mocked(sheetService.getResyncAllStatus);

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, wrapper };
}

beforeEach(() => {
    resyncOneMock.mockReset();
    resyncFailedMock.mockReset();
    resyncAllMock.mockReset();
    getResyncAllStatusMock.mockReset();
    // Benign in-flight status so the enabled poll query never rejects by default.
    getResyncAllStatusMock.mockResolvedValue({
        jobId: "supplier-sheet-resync-all",
        state: "active",
        synced: 1,
        total: 10,
        percent: 10,
    });
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("useSupplierSheetSync.resyncOne", () => {
    it("notifies on success", async () => {
        const { store, wrapper } = makeWrapper();
        resyncOneMock.mockResolvedValueOnce({ slug: "pt-aroma", jobId: "upsert-pt-aroma", state: "queued" });

        const { result } = renderHook(() => useSupplierSheetSync(), { wrapper });
        await act(async () => {
            await result.current.resyncOne.mutateAsync("pt-aroma");
        });

        expect(store.get(notificationAtom).title).toBe("Sync Supplier");
    });

    it("latches supplierSheetSyncDisabledAtom on 503", async () => {
        const { store, wrapper } = makeWrapper();
        resyncOneMock.mockRejectedValueOnce(new ApiClientError(503, "Sheet sync nonaktif", undefined));

        const { result } = renderHook(() => useSupplierSheetSync(), { wrapper });
        await act(async () => {
            try {
                await result.current.resyncOne.mutateAsync("pt-aroma");
            } catch {
                /* expected */
            }
        });

        await waitFor(() => expect(store.get(supplierSheetSyncDisabledAtom)).toBe(true));
    });

    it("surfaces the error message on a non-503 failure", async () => {
        const { store, wrapper } = makeWrapper();
        resyncOneMock.mockRejectedValueOnce(new ApiClientError(404, "Supplier tidak ditemukan", undefined));

        const { result } = renderHook(() => useSupplierSheetSync(), { wrapper });
        await act(async () => {
            try {
                await result.current.resyncOne.mutateAsync("pt-nope");
            } catch {
                /* expected */
            }
        });

        expect(store.get(supplierSheetSyncDisabledAtom)).toBe(false);
        expect(store.get(errorAtom).message).toBe("Supplier tidak ditemukan");
    });
});

describe("useSupplierSheetSync.resyncFailed", () => {
    it("formats the retry count message", async () => {
        const { store, wrapper } = makeWrapper();
        resyncFailedMock.mockResolvedValueOnce({ enqueued: 2, total: 4 });

        const { result } = renderHook(() => useSupplierSheetSync(), { wrapper });
        await act(async () => {
            await result.current.resyncFailed.mutateAsync();
        });

        expect(store.get(notificationAtom).message).toBe("2 dari 4 job dienqueue ulang");
    });

    it("uses the empty-state message when total = 0", async () => {
        const { store, wrapper } = makeWrapper();
        resyncFailedMock.mockResolvedValueOnce({ enqueued: 0, total: 0 });

        const { result } = renderHook(() => useSupplierSheetSync(), { wrapper });
        await act(async () => {
            await result.current.resyncFailed.mutateAsync();
        });

        expect(store.get(notificationAtom).message).toBe("Tidak ada kegagalan sync");
    });
});

describe("useSupplierResyncAll", () => {
    it("starts polling after a successful resync-all", async () => {
        const { wrapper } = makeWrapper();
        resyncAllMock.mockResolvedValueOnce({ jobId: "supplier-sheet-resync-all", state: "queued" });

        const { result } = renderHook(() => useSupplierResyncAll(), { wrapper });
        await act(async () => {
            await result.current.start.mutateAsync();
        });

        await waitFor(() => expect(result.current.polling).toBe(true));
    });

    it("treats 409 (already running) as a signal to poll, not an error", async () => {
        const { store, wrapper } = makeWrapper();
        resyncAllMock.mockRejectedValueOnce(new ApiClientError(409, "Resync sedang berjalan", undefined));

        const { result } = renderHook(() => useSupplierResyncAll(), { wrapper });
        await act(async () => {
            try {
                await result.current.start.mutateAsync();
            } catch {
                /* expected reject */
            }
        });

        await waitFor(() => expect(result.current.polling).toBe(true));
        expect(store.get(errorAtom).message).toBe("");
    });

    it("latches supplierSheetSyncDisabledAtom on 503 and does not poll", async () => {
        const { store, wrapper } = makeWrapper();
        resyncAllMock.mockRejectedValueOnce(new ApiClientError(503, "Sheet sync nonaktif", undefined));

        const { result } = renderHook(() => useSupplierResyncAll(), { wrapper });
        await act(async () => {
            try {
                await result.current.start.mutateAsync();
            } catch {
                /* expected reject */
            }
        });

        await waitFor(() => expect(store.get(supplierSheetSyncDisabledAtom)).toBe(true));
        expect(result.current.polling).toBe(false);
    });
});
