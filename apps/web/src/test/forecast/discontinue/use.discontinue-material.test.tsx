/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import { useCommandAttemptSlot, type CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { ApiClientError, ApiOutcomeUnknownError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

vi.mock("@/features/forecast/discontinue/discontinue.service", () => ({
    listFg: vi.fn(),
    loss: vi.fn(),
    saveAnchor: vi.fn(),
    resetAnchor: vi.fn(),
    listMaterials: vi.fn(),
    saveWorkOrders: vi.fn(),
    exportMaterialReportCsv: vi.fn(),
}));
vi.mock("@/lib/utils/table-report", () => ({ downloadTableReportCsv: vi.fn() }));

import * as discontinueService from "@/features/forecast/discontinue/discontinue.service";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { downloadTableReportCsv } from "@/lib/utils/table-report";
import {
    buildDiscontinueMaterialReportRequest,
    describeSave,
    useActionDiscontinueMaterialReport,
    useActionDiscontinueWorkOrderSave,
    useDiscontinueMaterials,
} from "@/features/forecast/discontinue/use.discontinue-material";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
} from "@/test/forecast/recommendation/recommendation-reads";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ITEM_A = "2d7b8c90-3e4f-4051-8c1d-2e3f4a5b6c7d";
const ITEM_B = "3e8c9da1-4f50-4162-9d2e-3f4a5b6c7d8e";

function makeWrapper() {
    const store = createStore();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    vi.spyOn(qc, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={qc}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { store, qc, wrapper };
}

const saved = { created: 2, updated: 1, deleted: 0, skipped: [], replayed: false };
const saveMock = () => vi.mocked(discontinueService.saveWorkOrders);
const sentKey = (call: number): string => saveMock().mock.calls[call]![0].idempotency_key;

afterEach(() => vi.resetAllMocks());

describe("useDiscontinueMaterials", () => {
    it("calls the service with the params and stays idle without them", async () => {
        const { wrapper } = makeWrapper();
        const params = { month: 11, year: 2026, page: 1, take: 20, order: "asc" as const };
        vi.mocked(discontinueService.listMaterials).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20, query: params });

        const active = renderHook(() => useDiscontinueMaterials(params), { wrapper });
        await waitFor(() => expect(active.result.current.data?.total).toBe(0));
        const idle = renderHook(() => useDiscontinueMaterials(null), { wrapper });

        expect(idle.result.current.fetchStatus).toBe("idle");
        expect(vi.mocked(discontinueService.listMaterials).mock.calls).toEqual([[params]]);
    });
});

// A lost answer is uncertain, never a failure (FS10, FS12): the outcome layer keeps the key and the payload.
const unknown = () => new ApiOutcomeUnknownError("network", new TypeError("Failed to fetch"));
const confirmed422 = () => new ApiClientError(422, "Periode tidak valid", { success: false, code: "VALIDATION_ERROR" });
const submitQuietly = async (submit: () => Promise<unknown>) => { await act(async () => { await submit().catch(() => undefined); }); };

describe("useActionDiscontinueWorkOrderSave idempotency key (FS10, FS12)", () => {
    const payload = { month: 11, year: 2026 };

    it("sends a UUID idempotency_key with the period and a session check", async () => {
        const { wrapper } = makeWrapper();
        saveMock().mockResolvedValueOnce(saved);

        const { result } = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await act(async () => { await result.current.submit(payload); });

        expect(saveMock().mock.calls).toHaveLength(1);
        expect(saveMock().mock.calls[0]![0]).toEqual({ month: 11, year: 2026, idempotency_key: sentKey(0) });
        expect(sentKey(0)).toMatch(UUID);
        expect(typeof saveMock().mock.calls[0]![1]).toBe("function");
    });

    it("keeps the key and the payload after an unknown outcome and resends the same pair", async () => {
        const { wrapper } = makeWrapper();
        saveMock().mockRejectedValueOnce(unknown()).mockResolvedValueOnce(saved);

        const { result } = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await submitQuietly(() => result.current.submit(payload));
        expect(result.current.status).toBe("uncertain");
        expect(result.current.canResend).toBe(true);
        await act(async () => { await result.current.resend(); });

        expect(saveMock().mock.calls).toHaveLength(2);
        expect(saveMock().mock.calls[1]![0]).toEqual({ ...payload, idempotency_key: sentKey(0) });
        expect(result.current.status).toBe("success");
    });

    it("refuses a changed payload while the outcome is uncertain", async () => {
        const { wrapper } = makeWrapper();
        saveMock().mockRejectedValueOnce(unknown());

        const { result } = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await submitQuietly(() => result.current.submit(payload));
        let answer: Awaited<ReturnType<typeof result.current.submit>> | undefined;
        await act(async () => { answer = await result.current.submit({ month: 12, year: 2026 }); });

        expect(answer).toEqual({ sent: false, reason: "blocked" });
        expect(saveMock().mock.calls).toHaveLength(1);
    });

    it("renews the key on the next dialog open after a confirmed failure", async () => {
        const { wrapper } = makeWrapper();
        saveMock().mockRejectedValue(confirmed422());

        const first = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await submitQuietly(() => first.result.current.submit(payload));
        first.unmount();
        const second = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await submitQuietly(() => second.result.current.submit(payload));

        expect(saveMock().mock.calls).toHaveLength(2);
        expect(sentKey(1)).not.toBe(sentKey(0));
        expect(sentKey(1)).toMatch(UUID);
    });

    it("FS12: an unmounted dialog leaves the uncertain attempt in the slot of its owner; the next open resends the same key", async () => {
        const { wrapper } = makeWrapper();
        saveMock().mockRejectedValueOnce(unknown()).mockResolvedValueOnce(saved);
        type Save = ReturnType<typeof useActionDiscontinueWorkOrderSave>;
        let current: Save | null = null;
        const Dialog = ({ slot }: { slot: CommandAttemptSlot<typeof payload, string | null, string> }) => {
            current = useActionDiscontinueWorkOrderSave(slot);
            return null;
        };
        const Owner = ({ open }: { open: boolean }) => {
            const slot = useCommandAttemptSlot<typeof payload, string | null, string>();
            return open ? <Dialog slot={slot} /> : null;
        };

        const view = render(<Owner open />, { wrapper });
        await submitQuietly(() => current!.submit(payload));
        view.rerender(<Owner open={false} />);
        view.rerender(<Owner open />);
        let blocked: Awaited<ReturnType<Save["submit"]>> | undefined;
        await act(async () => { blocked = await current!.submit(payload); });
        expect(blocked).toEqual({ sent: false, reason: "blocked" });
        expect(current!.status).toBe("uncertain");
        expect(current!.canResend).toBe(true);
        await act(async () => { await current!.resend(); });

        expect(saveMock().mock.calls).toHaveLength(2);
        expect(sentKey(1)).toBe(sentKey(0));
    });

    it("uses a new key for the next save after a success", async () => {
        const { wrapper } = makeWrapper();
        saveMock().mockResolvedValue(saved);

        const { result } = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await act(async () => { await result.current.submit(payload); });
        await act(async () => { await result.current.submit(payload); });

        expect(sentKey(1)).not.toBe(sentKey(0));
    });
});

describe("useActionDiscontinueWorkOrderSave effects", () => {
    it("invalidates the feature root and the PO Candidate list with type all after a confirmed save", async () => {
        const { wrapper, qc } = makeWrapper();
        saveMock().mockResolvedValueOnce({ created: 2, updated: 1, deleted: 3, skipped: [{ item_id: ITEM_A, sku: "RM-A", code: "ITEM_PERIOD_FINALIZED" }], replayed: false });

        const { result } = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        let answer: Awaited<ReturnType<typeof result.current.submit>> | undefined;
        await act(async () => { answer = await result.current.submit({ month: 11, year: 2026 }); });

        expect(answer).toMatchObject({ sent: true, response: { created: 2, updated: 1, deleted: 3 } });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [DISCONTINUE_KEY], type: "all" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: candidatesKeys.all, type: "all" });
    });

    it("describes the counts and tells the user that a replay returned the first result", () => {
        expect(describeSave({ created: 2, updated: 1, deleted: 3, skipped: [], replayed: false })).toBe("2 dibuat, 1 diperbarui, 3 dihapus, 0 dilewati");
        expect(describeSave({ ...saved, replayed: true })).toContain("sudah tersimpan sebelumnya");
    });

    it("does not invalidate after a confirmed failure", async () => {
        const { wrapper, qc } = makeWrapper();
        saveMock().mockRejectedValueOnce(confirmed422());

        const { result } = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await submitQuietly(() => result.current.submit({ month: 11, year: 2026 }));

        expect(result.current.firstSendFailure?.error).toBeInstanceOf(ApiClientError);
        expect(qc.invalidateQueries).not.toHaveBeenCalled();
    });
});

// The Discontinue WO save writes the WOs of the Discontinue unit: its content, fingerprint, totals, and Sheet counts
// (sign-off-content.shared.ts:119-127, BR14b; T19 extension).
describe("useActionDiscontinueWorkOrderSave refreshes the Recommendation reads (T19 extension)", () => {
    it("a confirmed save fetches the unit, history, Sheet list, and totals again", async () => {
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        saveMock().mockResolvedValueOnce(saved);

        const { result } = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await act(async () => { await result.current.submit({ month: 11, year: 2026 }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a confirmed failure fetches no Recommendation read again", async () => {
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        saveMock().mockRejectedValueOnce(confirmed422());

        const { result } = renderHook(() => useActionDiscontinueWorkOrderSave(), { wrapper });
        await submitQuietly(() => result.current.submit({ month: 11, year: 2026 }));

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});

describe("buildDiscontinueMaterialReportRequest", () => {
    const query = { month: 11, year: 2026, page: 3, take: 50, search: "alkohol", sortBy: "total_need" as const, order: "desc" as const };

    it("drops paging and keeps the filter, the sort, and the known columns once", () => {
        const request = buildDiscontinueMaterialReportRequest({ scope: "ALL", query, columnIds: ["select", "sku", "sku", "recommendation", "actions"], selectedIds: [] });

        expect(request).toEqual({
            scope: "ALL",
            query: { month: 11, year: 2026, search: "alkohol", sortBy: "total_need", order: "desc" },
            columns: ["sku", "recommendation"],
        });
    });

    // T61 r1 (R1-R1-F7) and the ARC report Priority item: the screen query always carries `priority` (also `undefined`). The
    // report query of the contract takes it, and a report holds every row that passes the screen filter (DS-B02).
    it.each([
        ["PRIORITY", { ...query, priority: "PRIORITY" as const }, { priority: "PRIORITY" }],
        ["NON_PRIORITY", { ...query, priority: "NON_PRIORITY" as const }, { priority: "NON_PRIORITY" }],
        ["an empty Priority filter", { ...query, priority: undefined }, {}],
    ])("builds the report of the screen query with %s", (_name, screenQuery, priority) => {
        const all = buildDiscontinueMaterialReportRequest({ scope: "ALL", query: screenQuery, columnIds: ["sku"], selectedIds: [] });
        const selected = buildDiscontinueMaterialReportRequest({ scope: "SELECTED", query: screenQuery, columnIds: ["sku"], selectedIds: [ITEM_A] });

        expect(all.query).toEqual({ month: 11, year: 2026, search: "alkohol", sortBy: "total_need", order: "desc", ...priority });
        expect(all.query).not.toHaveProperty("page");
        expect(all.query).not.toHaveProperty("take");
        expect(selected.query).toEqual(all.query);
    });

    it("sends no `priority` key without a Priority filter", () => {
        const request = buildDiscontinueMaterialReportRequest({ scope: "ALL", query: { ...query, priority: undefined }, columnIds: ["sku"], selectedIds: [] });

        expect("priority" in (request.query ?? {})).toBe(false);
    });

    it("sends the selected item UUIDs only for SELECTED", () => {
        const request = buildDiscontinueMaterialReportRequest({ scope: "SELECTED", query, columnIds: ["name"], selectedIds: [ITEM_A, ITEM_A, ITEM_B] });

        expect(request).toMatchObject({ scope: "SELECTED", selected_ids: [ITEM_A, ITEM_B], columns: ["name"] });
    });

    it("refuses a report without a known column", () => {
        expect(() => buildDiscontinueMaterialReportRequest({ scope: "ALL", query, columnIds: ["select"], selectedIds: [] })).toThrow("Pilih minimal satu kolom laporan");
    });
});

describe("useActionDiscontinueMaterialReport", () => {
    const query = { month: 11, year: 2026, page: 1, take: 20, order: "asc" as const };
    const options = { scope: "ALL" as const, query, columnIds: ["sku"], selectedIds: [] };

    it("downloads the CSV blob with the dataset filename and shows the success toast", async () => {
        const { wrapper, store } = makeWrapper();
        const blob = new Blob(["a"]);
        vi.mocked(discontinueService.exportMaterialReportCsv).mockResolvedValueOnce(blob);

        const { result } = renderHook(() => useActionDiscontinueMaterialReport(), { wrapper });
        await act(async () => { await result.current.exportCsv(options); });

        expect(vi.mocked(discontinueService.exportMaterialReportCsv).mock.calls).toEqual([
            [{ scope: "ALL", query: { month: 11, year: 2026, order: "asc" }, columns: ["sku"] }],
        ]);
        expect(vi.mocked(downloadTableReportCsv).mock.calls).toEqual([[blob, "discontinue-material.csv"]]);
        expect(store.get(notificationAtom).message).toBe("CSV berhasil diunduh");
    });

    it("drops a second click while the first export runs", async () => {
        const { wrapper } = makeWrapper();
        let release: (blob: Blob) => void = () => undefined;
        vi.mocked(discontinueService.exportMaterialReportCsv).mockReturnValueOnce(new Promise<Blob>((resolve) => { release = resolve; }));

        const { result } = renderHook(() => useActionDiscontinueMaterialReport(), { wrapper });
        let first: Promise<void> = Promise.resolve();
        act(() => { first = result.current.exportCsv(options); });
        await act(async () => { await result.current.exportCsv(options); });
        await act(async () => { release(new Blob(["a"])); await first; });

        expect(discontinueService.exportMaterialReportCsv).toHaveBeenCalledTimes(1);
    });

    it("shows the server message in the error toast and downloads nothing", async () => {
        const { wrapper, store } = makeWrapper();
        vi.mocked(discontinueService.exportMaterialReportCsv).mockRejectedValueOnce(new ApiClientError(400, "Data terlalu besar. Persempit filter; maksimal 50.000 baris."));

        const { result } = renderHook(() => useActionDiscontinueMaterialReport(), { wrapper });
        await act(async () => { await result.current.exportCsv(options); });

        expect(store.get(errorAtom).message).toBe("Data terlalu besar. Persempit filter; maksimal 50.000 baris.");
        expect(downloadTableReportCsv).not.toHaveBeenCalled();
    });
});
