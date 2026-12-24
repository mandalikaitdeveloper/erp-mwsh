/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
const LIST_KEY = candidatesKeys.list("LOCAL", { month: 1, year: 2027 });
const PO_LIST_KEY = purchasePoKeys.list({});
const PO_DETAIL_KEY = purchasePoKeys.detail("po-a");
const closed = () => new ApiClientError(409, "Unit lama sudah selesai", { code: "RECOMMENDATION_LEGACY_CLOSED" });

// Braces: a returned mock would run as a cleanup hook of Vitest, and its rejecting implementation would fail the test.
beforeEach(() => { apiFetchMock.mockReset(); });

function seeded() {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(LIST_KEY, []);
    qc.setQueryData(PO_LIST_KEY, { items: [] });
    qc.setQueryData(PO_DETAIL_KEY, { slug: "po-a" });
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
    return { qc, wrapper };
}

const addBody = { supplier_slug: "sup-a", qty: 1, unit_price: 1000, currency: "IDR" as const, work_order_id: 1, expected_work_order_version: 1, month: 1, year: 2027 };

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
        useHook: (wrapper: ({ children }: { children: ReactNode }) => ReactNode) => { mutateAsync: () => Promise<unknown>; error: unknown };
    };
    const cases: Case[] = [
        {
            name: "Tambah ke PO",
            useHook: (wrapper) => {
                const { result } = renderHook(() => useActionAddRmCandidateToPo("LOCAL", true), { wrapper });
                return { mutateAsync: () => result.current.mutateAsync({ itemId: ITEM_ID, body: addBody }), get error() { return result.current.error; } };
            },
        },
        {
            name: "WO approve",
            useHook: (wrapper) => {
                const { result } = renderHook(() => useActionApproveCandidateWorkOrder("LOCAL"), { wrapper });
                return { mutateAsync: () => result.current.mutateAsync({ itemId: ITEM_ID, body: { work_order_id: 1, expected_version: 1, month: 1, year: 2027 } }), get error() { return result.current.error; } };
            },
        },
        {
            name: "correction save",
            useHook: (wrapper) => {
                const { result } = renderHook(() => useFormCandidateCorrection("LOCAL"), { wrapper });
                return { mutateAsync: () => result.current.mutateAsync({ itemId: ITEM_ID, body: { month: 1, year: 2027, quantity: 5, reason: null, expected_version: 0 } }), get error() { return result.current.error; } };
            },
        },
        {
            name: "correction delete",
            useHook: (wrapper) => {
                const { result } = renderHook(() => useActionDeleteCandidateCorrection("LOCAL"), { wrapper });
                return { mutateAsync: () => result.current.mutateAsync({ itemId: ITEM_ID, body: { month: 1, year: 2027, expected_version: 1 } }), get error() { return result.current.error; } };
            },
        },
    ];

    test.each(cases)("$name: a 409 RECOMMENDATION_LEGACY_CLOSED marks the candidates queries and the PO queries stale, and sends one request", async ({ useHook }) => {
        const { qc, wrapper } = seeded();
        apiFetchMock.mockImplementation(() => Promise.reject(closed()));
        const hook = useHook(wrapper);
        await hook.mutateAsync().catch(() => undefined);
        await waitFor(() => expect(qc.getQueryState(LIST_KEY)?.isInvalidated).toBe(true));
        expect(qc.getQueryState(PO_LIST_KEY)?.isInvalidated).toBe(true);
        expect(qc.getQueryState(PO_DETAIL_KEY)?.isInvalidated).toBe(true);
        expect(candidateActionErrorMessage(hook.error, "Gagal")).toBe(LEGACY_CLOSED_MESSAGE);
        // No automatic retry: the mutation sent exactly one request.
        await new Promise((resolve) => setTimeout(resolve, 30));
        expect(apiFetchMock).toHaveBeenCalledTimes(1);
    });

    test.each(cases.slice(1))("$name: another 409 leaves the PO queries alone (regression)", async ({ useHook }) => {
        const { qc, wrapper } = seeded();
        apiFetchMock.mockImplementation(() => Promise.reject(new ApiClientError(409, "Versi WO berubah", { code: "STALE_RM_WORK_ORDER" })));
        await useHook(wrapper).mutateAsync().catch(() => undefined);
        expect(qc.getQueryState(PO_LIST_KEY)?.isInvalidated).toBe(false);
        expect(qc.getQueryState(PO_DETAIL_KEY)?.isInvalidated).toBe(false);
    });
});

describe("a lost 'Tambah ke PO' answer, then a retry (P4-R9-F5, PK3)", () => {
    test("the retry with the same payload reuses the key and takes the current PO detail as a success", async () => {
        const { wrapper } = seeded();
        const current = { ...fullDraftPoFixture, category: "LOCAL" as const };
        apiFetchMock.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(current);
        const { result } = renderHook(() => useActionAddRmCandidateToPo("LOCAL", true), { wrapper });
        const keyOf = (call: number) => (apiFetchMock.mock.calls[call]?.[1] as { json: { idempotency_key: string } }).json.idempotency_key;
        await result.current.mutateAsync({ itemId: ITEM_ID, body: addBody }).catch(() => undefined);
        const po = await result.current.mutateAsync({ itemId: ITEM_ID, body: addBody });
        expect(keyOf(1)).toBe(keyOf(0));
        expect(po.slug).toBe(current.slug);
        await waitFor(() => expect(result.current.isSuccess).toBe(true));
    });
});
