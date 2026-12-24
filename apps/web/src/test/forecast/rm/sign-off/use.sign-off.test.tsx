/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

vi.mock("@/features/forecast/rm/sign-off/sign-off.service", () => ({ getRm: vi.fn(), signRm: vi.fn(), revokeRm: vi.fn() }));

import * as signOffService from "@/features/forecast/rm/sign-off/sign-off.service";
import { RM_SIGN_OFF_KEY } from "@/features/forecast/rm/sign-off/sign-off.queries";
import { useActionRmRevokeSignOff, useActionRmSignOff, useRmSignOff } from "@/features/forecast/rm/sign-off/use.sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
    RECOMMENDATION_READS_INVALIDATIONS,
} from "@/test/forecast/recommendation/recommendation-reads";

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

const FINGERPRINT = "b".repeat(64);
const view: ResponseSignOffDTO = {
    status: "UNSIGNED",
    fingerprint: FINGERPRINT,
    signer_name: null,
    signer_email: null,
    signature_url: null,
    signed_at: null,
    approvers: [],
    ...WORKFLOW_FIELDS,
};
const rmQuery = { group: "FFO" as const, month: 11, year: 2026 };

afterEach(() => vi.resetAllMocks());

describe("RM sign-off read hook", () => {
    it("reads the RM view with the params", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(signOffService.getRm).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useRmSignOff(rmQuery), { wrapper });

        await waitFor(() => expect(result.current.data?.status).toBe("UNSIGNED"));
        expect(vi.mocked(signOffService.getRm).mock.calls).toEqual([[rmQuery]]);
    });

    it("does not read without params (master RM has no panel)", async () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useRmSignOff(null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(vi.mocked(signOffService.getRm)).not.toHaveBeenCalled();
    });
});

describe("RM sign-off action hooks", () => {
    it("RM sign sends the body, toasts, and invalidates the view key", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.signRm).mockResolvedValueOnce({ ...view, status: "VALID" });
        const body = { ...rmQuery, fingerprint: FINGERPRINT };

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(body); });

        expect(vi.mocked(signOffService.signRm).mock.calls[0]?.[0]).toEqual(body);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Rekomendasi ditandatangani");
    });

    it("RM revoke invalidates the view key and toasts", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.revokeRm).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useActionRmRevokeSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(rmQuery); });

        expect(vi.mocked(signOffService.revokeRm).mock.calls[0]?.[0]).toEqual(rmQuery);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Tanda tangan dibatalkan");
    });

    it("a stale conflict sets no global error (the dialog shows its Alert)", async () => {
        const { wrapper, store, qc } = makeWrapper();
        const stale = new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" });
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(stale);

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("");
        expect(qc.invalidateQueries).not.toHaveBeenCalled();
    });

    it("another failure sets the global error with the mapped message and refetches the view", async () => {
        const { wrapper, store, qc } = makeWrapper();
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(new ApiClientError(422, "x", { code: "SIGN_OFF_NO_WORK_ORDER" }));

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("Belum ada Work Order untuk ditandatangani");
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
    });
});

// A legacy sign or revoke moves the stage and the blockers of the Recommendation unit (BR24, PD1).
describe("RM legacy sign-off refreshes the Recommendation reads (T19)", () => {
    it("an RM sign fetches the unit stage and blockers, history, Sheet list, and totals again", async () => {
        vi.mocked(signOffService.signRm).mockResolvedValueOnce({ ...view, status: "VALID" });
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("an RM revoke fetches the Recommendation reads again", async () => {
        vi.mocked(signOffService.revokeRm).mockResolvedValueOnce(view);
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionRmRevokeSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(rmQuery); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a stale RM sign fetches no Recommendation read again", async () => {
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" }));
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });

    // S2-R1-F3: the exact lists. A success keeps the old calls and adds the Recommendation reads; a refusal keeps the old calls only.
    it("an RM sign keeps the sign-off and Kandidat WO calls and adds the Recommendation reads", async () => {
        vi.mocked(signOffService.signRm).mockResolvedValueOnce({ ...view, status: "VALID" });
        const { wrapper, qc } = makeWrapper();

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }); });

        expect(vi.mocked(qc.invalidateQueries).mock.calls).toEqual([
            [{ queryKey: [RM_SIGN_OFF_KEY], type: "all" }],
            [{ queryKey: ["purchase-po-candidates"], type: "all" }],
            ...RECOMMENDATION_READS_INVALIDATIONS,
        ]);
    });

    it("a non-stale refusal keeps the sign-off and Kandidat WO calls and fetches no Recommendation read again", async () => {
        vi.mocked(signOffService.signRm).mockRejectedValueOnce(new ApiClientError(422, "x", { code: "SIGN_OFF_NO_WORK_ORDER" }));
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();
        vi.mocked(qc.invalidateQueries).mockClear();

        const { result } = renderHook(() => useActionRmSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmQuery, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(vi.mocked(qc.invalidateQueries).mock.calls).toEqual([
            [{ queryKey: [RM_SIGN_OFF_KEY], type: "all" }],
            [{ queryKey: ["purchase-po-candidates"], type: "all" }],
        ]);
        await waitFor(() => expect(reads.reads.candidates).toHaveBeenCalledTimes(2));
        for (const read of [reads.reads.unit, reads.reads.draftPos, reads.reads.history, reads.reads.units]) expect(read).toHaveBeenCalledTimes(1);
        reads.stop();
    });
});
