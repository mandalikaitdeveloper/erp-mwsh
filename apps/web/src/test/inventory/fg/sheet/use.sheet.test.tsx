/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

vi.mock("@/features/inventory/fg/sheet/sheet.service", () => ({
    resyncOne: vi.fn(),
    resyncFailed: vi.fn(),
    resyncAll: vi.fn(),
    getResyncAllStatus: vi.fn(),
}));

import * as sheetService from "@/features/inventory/fg/sheet/sheet.service";
import {
    useFGSheetSync,
    useFGResyncAll,
    sheetSyncDisabledAtom,
} from "@/features/inventory/fg/sheet/use.sheet";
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
    // Default: a benign in-flight status so the enabled poll query never rejects.
    getResyncAllStatusMock.mockResolvedValue({
        jobId: "fg-sheet-resync-all",
        state: "active",
        synced: 1,
        total: 10,
        percent: 10,
    });
});

afterEach(() => {
    vi.clearAllMocks();
});

describe("useFGSheetSync.resyncOne", () => {
    it("sets notification on success", async () => {
        const { store, wrapper } = makeWrapper();
        resyncOneMock.mockResolvedValueOnce({
            fgId: "a1b2c3d4-0000-4000-8000-000000000001",
            jobId: "upsert-a1b2",
            state: "queued",
        });

        const { result } = renderHook(() => useFGSheetSync(), { wrapper });
        await act(async () => {
            await result.current.resyncOne.mutateAsync("fg-01");
        });

        const notif = store.get(notificationAtom);
        expect(notif.title).toBe("Resync FG");
        expect(notif.message).toContain("dienqueue");
    });
});

describe("useFGSheetSync 503 latch", () => {
    it("flips sheetSyncDisabledAtom to true on 503 error", async () => {
        const { store, wrapper } = makeWrapper();
        resyncOneMock.mockRejectedValueOnce(new ApiClientError(503, "Sheet sync nonaktif", undefined));

        const { result } = renderHook(() => useFGSheetSync(), { wrapper });
        await act(async () => {
            try {
                await result.current.resyncOne.mutateAsync("fg-01");
            } catch {
                /* expected */
            }
        });

        await waitFor(() => {
            expect(store.get(sheetSyncDisabledAtom)).toBe(true);
        });
    });

    it("keeps sheetSyncDisabledAtom false on non-503 error", async () => {
        const { store, wrapper } = makeWrapper();
        resyncOneMock.mockRejectedValueOnce(new ApiClientError(404, "Tidak ditemukan", undefined));

        const { result } = renderHook(() => useFGSheetSync(), { wrapper });
        await act(async () => {
            try {
                await result.current.resyncOne.mutateAsync("fg-99");
            } catch {
                /* expected */
            }
        });

        expect(store.get(sheetSyncDisabledAtom)).toBe(false);
        expect(store.get(errorAtom).message).toBe("Tidak ditemukan");
    });
});

describe("useFGSheetSync.resyncFailed", () => {
    it("formats notification when there are failures to retry", async () => {
        const { store, wrapper } = makeWrapper();
        resyncFailedMock.mockResolvedValueOnce({ enqueued: 3, total: 3 });

        const { result } = renderHook(() => useFGSheetSync(), { wrapper });
        await act(async () => {
            await result.current.resyncFailed.mutateAsync();
        });

        expect(store.get(notificationAtom).message).toBe("3 dari 3 job dienqueue ulang");
    });

    it("uses empty-state message when total = 0", async () => {
        const { store, wrapper } = makeWrapper();
        resyncFailedMock.mockResolvedValueOnce({ enqueued: 0, total: 0 });

        const { result } = renderHook(() => useFGSheetSync(), { wrapper });
        await act(async () => {
            await result.current.resyncFailed.mutateAsync();
        });

        expect(store.get(notificationAtom).message).toBe("Tidak ada kegagalan sync");
    });
});

describe("useFGResyncAll", () => {
    it("starts polling after a successful resync-all", async () => {
        const { wrapper } = makeWrapper();
        resyncAllMock.mockResolvedValueOnce({ jobId: "fg-sheet-resync-all", state: "queued" });

        const { result } = renderHook(() => useFGResyncAll(), { wrapper });
        await act(async () => {
            await result.current.start.mutateAsync();
        });

        await waitFor(() => expect(result.current.polling).toBe(true));
    });

    it("treats 409 (already running) as a signal to poll, not an error", async () => {
        const { store, wrapper } = makeWrapper();
        resyncAllMock.mockRejectedValueOnce(new ApiClientError(409, "Resync sedang berjalan", undefined));

        const { result } = renderHook(() => useFGResyncAll(), { wrapper });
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

    it("latches sheetSyncDisabledAtom on 503 and does not poll", async () => {
        const { store, wrapper } = makeWrapper();
        resyncAllMock.mockRejectedValueOnce(new ApiClientError(503, "Sheet sync nonaktif", undefined));

        const { result } = renderHook(() => useFGResyncAll(), { wrapper });
        await act(async () => {
            try {
                await result.current.start.mutateAsync();
            } catch {
                /* expected reject */
            }
        });

        await waitFor(() => expect(store.get(sheetSyncDisabledAtom)).toBe(true));
        expect(result.current.polling).toBe(false);
    });
});
