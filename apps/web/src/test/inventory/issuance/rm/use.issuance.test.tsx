/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";

const routerState = vi.hoisted(() => ({ search: {} as Record<string, unknown> }));

vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return { ...actual, useSearch: () => routerState.search, useNavigate: () => vi.fn() };
});

vi.mock("@/features/inventory/issuance/rm/issuance.service", () => ({
    list: vi.fn(),
    rekap: vi.fn(),
    saveBulk: vi.fn(),
    lock: vi.fn(),
    exportCsv: vi.fn(),
    exportRekapCsv: vi.fn(),
}));

import * as issuanceService from "@/features/inventory/issuance/rm/issuance.service";
import { errorAtom } from "@/shared/store";
import {
    useRMIssuanceList,
    useRMIssuanceRekap,
    useFormRMIssuance,
    useActionRMIssuance,
    useRMIssuanceRekapTableState,
} from "@/features/inventory/issuance/rm/use.issuance";

const listMock = vi.mocked(issuanceService.list);
const rekapMock = vi.mocked(issuanceService.rekap);
const saveBulkMock = vi.mocked(issuanceService.saveBulk);
const lockMock = vi.mocked(issuanceService.lock);
const exportCsvMock = vi.mocked(issuanceService.exportCsv);
const exportRekapCsvMock = vi.mocked(issuanceService.exportRekapCsv);

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, wrapper };
}

afterEach(() => {
    vi.clearAllMocks();
});

describe("useRMIssuanceList", () => {
    it("fetches the list when params are provided", async () => {
        const { wrapper } = makeWrapper();
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 } as never);

        const { result } = renderHook(
            () => useRMIssuanceList({ page: 1, take: 10, sortBy: "total_qty", sortOrder: "desc" }),
            { wrapper },
        );

        await waitFor(() => expect(result.current.data?.items).toHaveLength(0));
        expect(listMock).toHaveBeenCalledOnce();
    });
});

describe("useRMIssuanceRekap (skipToken gating)", () => {
    it("does not fetch when params are undefined", async () => {
        const { wrapper } = makeWrapper();
        const { result } = renderHook(() => useRMIssuanceRekap(undefined), { wrapper });

        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(rekapMock).not.toHaveBeenCalled();
    });

    it("fetches rekap when params are provided", async () => {
        const { wrapper } = makeWrapper();
        rekapMock.mockResolvedValueOnce({ items: [], total: 0, year: 2026, month: 7 } as never);

        const { result } = renderHook(
            () => useRMIssuanceRekap({ year: 2026, month: 7, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" }),
            { wrapper },
        );

        await waitFor(() => expect(result.current.data).toBeDefined());
        expect(rekapMock).toHaveBeenCalledOnce();
    });
});

describe("useFormRMIssuance.saveBulk", () => {
    it("calls saveBulk and returns the result", async () => {
        const { wrapper } = makeWrapper();
        saveBulkMock.mockResolvedValueOnce({ items: [], updated: 1 } as never);

        const { result } = renderHook(() => useFormRMIssuance(), { wrapper });

        const body = {
            rm_slug: "rm-alkohol-01",
            year: 2026,
            month: 7,
            channels: [{ channel_code: "WEB", qty: 1.5 }],
        };
        await result.current.saveBulk.mutateAsync(body);

        expect(saveBulkMock).toHaveBeenCalledWith(body);
    });
});

describe("useFormRMIssuance.saveBulk cache invalidation", () => {
    it("invalidates list and rekap query trees after a successful save", async () => {
        const store = createStore();
        const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
        const invalidateSpy = vi.spyOn(qc, "invalidateQueries");
        const wrapper = ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={qc}>
                <JotaiProvider store={store}>{children}</JotaiProvider>
            </QueryClientProvider>
        );
        saveBulkMock.mockResolvedValueOnce({ items: [], updated: 1 } as never);

        const { result } = renderHook(() => useFormRMIssuance(), { wrapper });
        await result.current.saveBulk.mutateAsync({
            rm_slug: "rm-alkohol-01", year: 2026, month: 7,
            channels: [{ channel_code: "WEB", qty: 1.5 }],
        });

        expect(invalidateSpy).toHaveBeenCalledWith(
            expect.objectContaining({ queryKey: ["inventory", "issuance", "rm"] }),
        );
    });
});

describe("useActionRMIssuance.lock", () => {
    it("calls lock and returns the affected count", async () => {
        const { wrapper } = makeWrapper();
        lockMock.mockResolvedValueOnce({ affected: 2 } as never);

        const { result } = renderHook(() => useActionRMIssuance(), { wrapper });

        const body = { rm_slug: "rm-alkohol-01", year: 2026, month: 7, action: "lock" as const };
        await result.current.lock.mutateAsync(body);

        expect(lockMock).toHaveBeenCalledWith(body);
    });
});

describe("useActionRMIssuance.exportCsv", () => {
    it("shows error toast when export fails", async () => {
        const { store, wrapper } = makeWrapper();
        exportCsvMock.mockRejectedValueOnce(new Error("Gagal export RM"));

        const { result } = renderHook(() => useActionRMIssuance(), { wrapper });

        await expect(result.current.exportCsv.mutateAsync({} as never)).rejects.toThrow("Gagal export RM");

        const err = store.get(errorAtom);
        expect(err.message).toBe("Gagal export RM");
    });
});

describe("useActionRMIssuance.exportRekapCsv", () => {
    it("shows error toast when export rekap fails", async () => {
        const { store, wrapper } = makeWrapper();
        exportRekapCsvMock.mockRejectedValueOnce(new Error("Gagal export rekap RM"));

        const { result } = renderHook(() => useActionRMIssuance(), { wrapper });

        await expect(result.current.exportRekapCsv.mutateAsync({} as never)).rejects.toThrow("Gagal export rekap RM");

        const err = store.get(errorAtom);
        expect(err.message).toBe("Gagal export rekap RM");
    });
});

describe("useRMIssuanceRekapTableState default period", () => {
    afterEach(() => {
        vi.useRealTimers();
        routerState.search = {};
    });

    it("defaults to the latest closed period (the previous Jakarta month)", () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-11-12T05:00:00Z"));
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRMIssuanceRekapTableState(), { wrapper });

        expect(result.current.queryParams).toMatchObject({ year: 2026, month: 10 });
    });

    it("rolls January back to December of the year before", () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2027-01-15T05:00:00Z"));
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRMIssuanceRekapTableState(), { wrapper });

        expect(result.current.queryParams).toMatchObject({ year: 2026, month: 12 });
    });

    it("keeps the period from the URL search", () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        vi.setSystemTime(new Date("2026-11-12T05:00:00Z"));
        routerState.search = { year: 2026, month: 3 };
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRMIssuanceRekapTableState(), { wrapper });

        expect(result.current.queryParams).toMatchObject({ year: 2026, month: 3 });
    });
});
