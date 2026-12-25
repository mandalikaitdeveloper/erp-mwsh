/** @vitest-environment jsdom */
// T62, PJ2, AC56 and P1-R1-F7: a 409 RECOMMENDATION_LEGACY_CLOSED on any of the four old actions sends exactly one write and
// reads the candidate and PO queries again. The proof is a read that an active query sends, not a flag on a seeded cache.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiClientError, apiFetch } from "@/lib/api";
import {
    useActionAddRmCandidateToPo,
    useActionApproveCandidateWorkOrder,
    useActionDeleteCandidateCorrection,
    useFormCandidateCorrection,
} from "@/features/purchase/po/candidates/use.candidates";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { LEGACY_CLOSED_MESSAGE, addToDraftErrorMessage, candidateActionErrorMessage } from "@/features/purchase/po/candidates/candidates.errors";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { fullDraftPoFixture } from "@/test/purchase/po/fixtures";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));
const apiFetchMock = vi.mocked(apiFetch);
const ITEM_ID = "3f2b8a10-6c1d-4e55-9a7b-0d4c2e1f8a90";
const ROW = { workOrderId: 1, label: "SKU-A" };
const NO_GUARD = () => null;
const LIST_KEY = candidatesKeys.list("LOCAL", { month: 1, year: 2027 });
const PO_LIST_KEY = purchasePoKeys.list({});
const PO_DETAIL_KEY = purchasePoKeys.detail("po-a");
const closed = () => new ApiClientError(409, "Unit lama sudah selesai", { code: "RECOMMENDATION_LEGACY_CLOSED" });

// Braces: a returned mock would run as a cleanup hook of Vitest, and its rejecting implementation would fail the test.
beforeEach(() => { apiFetchMock.mockReset(); });

/** Three active reads, each counting its fetches. `stop` ends them. */
function activeReads() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const reads = { list: vi.fn(async () => []), poList: vi.fn(async () => ({ items: [] })), poDetail: vi.fn(async () => ({ slug: "po-a" })) };
    const observers = [
        new QueryObserver(qc, { queryKey: LIST_KEY, queryFn: reads.list }),
        new QueryObserver(qc, { queryKey: PO_LIST_KEY, queryFn: reads.poList }),
        new QueryObserver(qc, { queryKey: PO_DETAIL_KEY, queryFn: reads.poDetail }),
    ];
    const stops = observers.map((observer) => observer.subscribe(() => undefined));
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, reads, wrapper, ready: () => waitFor(() => expect([reads.list, reads.poList, reads.poDetail].every((read) => read.mock.calls.length === 1)).toBe(true)), stop: () => stops.forEach((stop) => stop()) };
}

const addBody = { supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR" as const, work_order_id: 1, expected_work_order_version: 1, month: 1, year: 2027 };
const writeCalls = () => apiFetchMock.mock.calls.filter(([, init]) => (init as { method?: string } | undefined)?.method !== undefined);

describe("closed legacy unit (PJ2, P4-R7-F5, P4-R8-F5, AC56)", () => {
    test("the text is the one of ui.md → Blocking indicators", () => {
        expect(LEGACY_CLOSED_MESSAGE).toBe("Unit lama sudah selesai. Tidak ada aksi lagi.");
        expect(addToDraftErrorMessage(closed())).toBe("Unit lama sudah selesai. Tidak ada aksi lagi.");
        expect(candidateActionErrorMessage(closed(), "Gagal")).toBe("Unit lama sudah selesai. Tidak ada aksi lagi.");
        // Another 409 keeps its own text: the legacy-closed code is the only trigger.
        expect(addToDraftErrorMessage(new ApiClientError(409, "x", { code: "STALE_RM_WORK_ORDER" }))).toBe("Draf PO berubah oleh proses lain, coba lagi");
        expect(candidateActionErrorMessage(new ApiClientError(409, "x", { code: "STALE_RM_WORK_ORDER" }), "Gagal")).toBe("Data berubah oleh proses lain. Muat ulang Kebutuhan dari WO lalu coba lagi");
    });

    type Case = {
        name: string;
        method: string;
        /** Mounts the hook and returns the action and the error the hook shows. */
        useHook: (wrapper: ({ children }: { children: ReactNode }) => ReactNode) => { run: () => Promise<unknown>; error: () => unknown };
    };
    const cases: Case[] = [
        {
            name: "Tambah ke PO",
            method: "POST",
            useHook: (wrapper) => {
                const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper });
                return { run: () => act(async () => { await result.current.submit({ scope: "LOCAL", itemId: ITEM_ID, ...ROW, body: addBody }).catch(() => undefined); }), error: () => result.current.firstSendFailure?.error ?? result.current.error };
            },
        },
        {
            name: "WO approve",
            method: "POST",
            useHook: (wrapper) => {
                const { result } = renderHook(() => useActionApproveCandidateWorkOrder("LOCAL"), { wrapper });
                return { run: () => act(async () => { await result.current.mutateAsync({ itemId: ITEM_ID, body: { work_order_id: 1, expected_version: 1, month: 1, year: 2027 } }).catch(() => undefined); }), error: () => result.current.error };
            },
        },
        {
            name: "correction save",
            method: "PUT",
            useHook: (wrapper) => {
                const { result } = renderHook(() => useFormCandidateCorrection("LOCAL"), { wrapper });
                return { run: () => act(async () => { await result.current.mutateAsync({ itemId: ITEM_ID, body: { month: 1, year: 2027, quantity: 5, reason: null, expected_version: 0 } }).catch(() => undefined); }), error: () => result.current.error };
            },
        },
        {
            name: "correction delete",
            method: "DELETE",
            useHook: (wrapper) => {
                const { result } = renderHook(() => useActionDeleteCandidateCorrection("LOCAL"), { wrapper });
                return { run: () => act(async () => { await result.current.mutateAsync({ itemId: ITEM_ID, body: { month: 1, year: 2027, expected_version: 1 } }).catch(() => undefined); }), error: () => result.current.error };
            },
        },
    ];

    test.each(cases)("$name: a 409 RECOMMENDATION_LEGACY_CLOSED reads the candidate list, the PO list, and the PO detail again, with one write", async ({ useHook, method }) => {
        const { reads, wrapper, ready, stop } = activeReads();
        await ready();
        apiFetchMock.mockImplementation(() => Promise.reject(closed()));
        const hook = useHook(wrapper);

        await hook.run();

        // Each active read sent a second request (the reread), and the action sent exactly one write.
        await waitFor(() => expect([reads.list, reads.poList, reads.poDetail].map((read) => read.mock.calls.length)).toEqual([2, 2, 2]));
        expect(candidateActionErrorMessage(hook.error(), "Gagal")).toBe(LEGACY_CLOSED_MESSAGE);
        // No automatic retry: the mutation sent exactly one request.
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(writeCalls()).toHaveLength(1);
        expect(writeCalls()[0]?.[1]).toMatchObject({ method });
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
        stop();
    });

    test.each(cases.slice(1))("$name: another 409 leaves the PO queries alone (regression)", async ({ useHook }) => {
        const { reads, wrapper, ready, stop } = activeReads();
        await ready();
        apiFetchMock.mockImplementation(() => Promise.reject(new ApiClientError(409, "Versi WO berubah", { code: "STALE_RM_WORK_ORDER" })));

        await useHook(wrapper).run();
        await new Promise((resolve) => setTimeout(resolve, 30));

        expect(reads.poList).toHaveBeenCalledTimes(1);
        expect(reads.poDetail).toHaveBeenCalledTimes(1);
        stop();
    });
});

describe("a lost 'Tambah ke PO' answer, then 'Kirim Ulang' (P4-R9-F5, PK3, P1-R1-F4)", () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
    );
    const keyOf = (call: number) => (apiFetchMock.mock.calls[call]?.[1] as { json: { idempotency_key: string } }).json.idempotency_key;
    const bodyOf = (call: number) => (apiFetchMock.mock.calls[call]?.[1] as { json: unknown }).json;
    afterEach(() => { apiFetchMock.mockReset(); });

    test("the resend keeps the key and the payload, and takes the replayed PO as the success", async () => {
        const current = { ...fullDraftPoFixture, category: "LOCAL" as const };
        apiFetchMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(current);
        const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper });

        await act(async () => { await result.current.submit({ scope: "LOCAL", itemId: ITEM_ID, ...ROW, body: addBody }).catch(() => undefined); });
        expect(result.current.status).toBe("uncertain");
        let sent: { sent: boolean; response?: { slug: string } } | undefined;
        await act(async () => { sent = await result.current.resend(); });

        expect(keyOf(1)).toBe(keyOf(0));
        expect(bodyOf(1)).toEqual(bodyOf(0));
        expect(sent?.response?.slug).toBe(current.slug);
        await waitFor(() => expect(result.current.status).toBe("success"));
    });

    test("a resend after the last allocation closed the unit replays 200 and never needs a new key", async () => {
        // The first request committed and closed the legacy unit; its answer was lost. The same key replays the first result.
        apiFetchMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce({ ...fullDraftPoFixture, category: "LOCAL" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper });

        await act(async () => { await result.current.submit({ scope: "LOCAL", itemId: ITEM_ID, ...ROW, body: addBody }).catch(() => undefined); });
        await act(async () => { await result.current.resend(); });

        expect(apiFetchMock).toHaveBeenCalledTimes(2);
        expect(new Set([keyOf(0), keyOf(1)]).size).toBe(1);
        await waitFor(() => expect(result.current.attempt).toBeNull());
    });

    test("a resend that the server refuses with a listed code ends the uncertain state and shows the refusal", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("network")).mockRejectedValueOnce(closed());
        const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper });

        await act(async () => { await result.current.submit({ scope: "LOCAL", itemId: ITEM_ID, ...ROW, body: addBody }).catch(() => undefined); });
        await act(async () => { await result.current.resend().catch(() => undefined); });

        expect(result.current.postReplayRejection?.error).toMatchObject({ status: 409 });
        expect(candidateActionErrorMessage(result.current.postReplayRejection?.error, "Gagal")).toBe(LEGACY_CLOSED_MESSAGE);
    });

    test("a 429 on the resend keeps the key and the payload for another resend", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("network")).mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan", { code: "RATE_LIMITED" })).mockResolvedValueOnce({ ...fullDraftPoFixture, category: "LOCAL" });
        const { result } = renderHook(() => useActionAddRmCandidateToPo(NO_GUARD), { wrapper });

        await act(async () => { await result.current.submit({ scope: "LOCAL", itemId: ITEM_ID, ...ROW, body: addBody }).catch(() => undefined); });
        await act(async () => { await result.current.resend().catch(() => undefined); });
        expect(result.current.status).toBe("uncertain");
        expect(result.current.canResend).toBe(true);
        await act(async () => { await result.current.resend(); });

        expect(new Set([keyOf(0), keyOf(1), keyOf(2)]).size).toBe(1);
        expect(bodyOf(2)).toEqual(bodyOf(0));
    });
});
