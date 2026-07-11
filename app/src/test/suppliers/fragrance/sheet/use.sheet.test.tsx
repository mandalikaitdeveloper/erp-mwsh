/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/suppliers/fragrance/sheet/sheet.service", () => ({
    resyncOne: vi.fn(),
    resyncFailed: vi.fn(),
    resyncAll: vi.fn(),
    getResyncAllStatus: vi.fn(),
}));

import * as sheetService from "@/features/suppliers/fragrance/sheet/sheet.service";
import {
    useFragranceSheetSync,
    useFragranceResyncAll,
    fragranceSheetSyncDisabledAtom,
} from "@/features/suppliers/fragrance/sheet/use.sheet";
import { supplierSheetSyncDisabledAtom } from "@/features/suppliers/sheet/use.sheet";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";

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
    getResyncAllStatusMock.mockResolvedValue({
        jobId: "supplier-fragrance-sheet-resync-all",
        state: "active",
        synced: 1,
        total: 10,
        percent: 10,
    });
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("useFragranceSheetSync", () => {
    it("notifies with the fragrance-scoped title on success", async () => {
        const { store, wrapper } = makeWrapper();
        resyncOneMock.mockResolvedValueOnce({ slug: "pt-wangi", jobId: "upsert-pt-wangi", state: "queued" });

        const { result } = renderHook(() => useFragranceSheetSync(), { wrapper });
        await act(async () => {
            await result.current.resyncOne.mutateAsync("pt-wangi");
        });

        expect(store.get(notificationAtom).title).toBe("Sync Fragrance");
    });

    it("latches only the fragrance disabled atom on 503 (isolated from the master atom)", async () => {
        const { store, wrapper } = makeWrapper();
        resyncFailedMock.mockRejectedValueOnce(new ApiClientError(503, "Sheet sync nonaktif", undefined));

        const { result } = renderHook(() => useFragranceSheetSync(), { wrapper });
        await act(async () => {
            try {
                await result.current.resyncFailed.mutateAsync();
            } catch {
                /* expected */
            }
        });

        await waitFor(() => expect(store.get(fragranceSheetSyncDisabledAtom)).toBe(true));
        // Partition isolation: the supplier-master atom must stay untouched.
        expect(store.get(supplierSheetSyncDisabledAtom)).toBe(false);
    });
});

describe("useFragranceResyncAll", () => {
    it("starts polling after a successful resync-all", async () => {
        const { wrapper } = makeWrapper();
        resyncAllMock.mockResolvedValueOnce({ jobId: "supplier-fragrance-sheet-resync-all", state: "queued" });

        const { result } = renderHook(() => useFragranceResyncAll(), { wrapper });
        await act(async () => {
            await result.current.start.mutateAsync();
        });

        await waitFor(() => expect(result.current.polling).toBe(true));
    });

    it("latches only the fragrance disabled atom on 503 (isolated from the master atom)", async () => {
        const { store, wrapper } = makeWrapper();
        resyncAllMock.mockRejectedValueOnce(new ApiClientError(503, "Sheet sync nonaktif", undefined));

        const { result } = renderHook(() => useFragranceResyncAll(), { wrapper });
        await act(async () => {
            try {
                await result.current.start.mutateAsync();
            } catch {
                /* expected reject */
            }
        });

        await waitFor(() => expect(store.get(fragranceSheetSyncDisabledAtom)).toBe(true));
        expect(store.get(supplierSheetSyncDisabledAtom)).toBe(false);
        expect(result.current.polling).toBe(false);
    });
});
