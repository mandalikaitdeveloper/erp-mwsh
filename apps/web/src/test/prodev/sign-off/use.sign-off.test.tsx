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

vi.mock("@/features/prodev/sign-off/sign-off.service", () => ({ get: vi.fn(), sign: vi.fn(), revoke: vi.fn() }));

import * as signOffService from "@/features/prodev/sign-off/sign-off.service";
import { PRODEV_SIGN_OFF_KEY } from "@/features/prodev/sign-off/sign-off.queries";
import { useActionProdevRevokeSignOff, useActionProdevSignOff, useProdevSignOff } from "@/features/prodev/sign-off/use.sign-off";
import { WORKFLOW_FIELDS } from "@/test/forecast/workflow-fields";
import {
    expectRecommendationReadsFetchedAgain,
    expectRecommendationReadsNotFetchedAgain,
    observeRecommendationReads,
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

const FINGERPRINT = "d".repeat(64);
const period = { month: 11, year: 2026 };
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

afterEach(() => vi.resetAllMocks());

describe("useProdevSignOff", () => {
    it("reads the view with the id and the period", async () => {
        const { wrapper } = makeWrapper();
        vi.mocked(signOffService.get).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useProdevSignOff("12", period), { wrapper });

        await waitFor(() => expect(result.current.data).toEqual(view));
        expect(vi.mocked(signOffService.get).mock.calls).toEqual([["12", period]]);
    });

    it("does not read without a period", () => {
        const { wrapper } = makeWrapper();

        const { result } = renderHook(() => useProdevSignOff("12", null), { wrapper });

        expect(result.current.fetchStatus).toBe("idle");
        expect(vi.mocked(signOffService.get)).not.toHaveBeenCalled();
    });
});

describe("prodev sign-off actions", () => {
    it("sign sends the id and the body, toasts, and invalidates the view key", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.sign).mockResolvedValueOnce({ ...view, status: "VALID" });

        const { result } = renderHook(() => useActionProdevSignOff("12"), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }); });

        expect(vi.mocked(signOffService.sign).mock.calls[0]).toEqual(["12", { ...period, fingerprint: FINGERPRINT }]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODEV_SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Rekomendasi ditandatangani");
    });

    it("revoke sends the id and the period, toasts, and invalidates the view key", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.revoke).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useActionProdevRevokeSignOff("12"), { wrapper });
        await act(async () => { await result.current.mutateAsync(period); });

        expect(vi.mocked(signOffService.revoke).mock.calls[0]).toEqual(["12", period]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODEV_SIGN_OFF_KEY], type: "all" });
        expect(store.get(notificationAtom).message).toBe("Tanda tangan dibatalkan");
    });

    it("a stale conflict sets no global error and does not refetch", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.sign).mockRejectedValueOnce(new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" }));

        const { result } = renderHook(() => useActionProdevSignOff("12"), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("");
        expect(qc.invalidateQueries).not.toHaveBeenCalled();
    });

    it("another failure sets the mapped error and refetches", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(signOffService.revoke).mockRejectedValueOnce(new ApiClientError(404, "Tanda tangan tidak ditemukan", { code: "NOT_FOUND" }));

        const { result } = renderHook(() => useActionProdevRevokeSignOff("12"), { wrapper });
        await act(async () => { await result.current.mutateAsync(period).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("Tanda tangan tidak ditemukan");
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODEV_SIGN_OFF_KEY], type: "all" });
    });
});

// A legacy Prodev sign or revoke moves the stage and the blockers of the Prodev Recommendation unit (BR24, PD1).
describe("Prodev legacy sign-off refreshes the Recommendation reads (T19)", () => {
    it("a Prodev sign fetches the unit stage and blockers, history, Sheet list, and totals again", async () => {
        vi.mocked(signOffService.sign).mockResolvedValueOnce({ ...view, status: "VALID" });
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionProdevSignOff("12"), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a Prodev revoke fetches the Recommendation reads again", async () => {
        vi.mocked(signOffService.revoke).mockResolvedValueOnce(view);
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionProdevRevokeSignOff("12"), { wrapper });
        await act(async () => { await result.current.mutateAsync(period); });

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });

    it("a stale Prodev sign fetches no Recommendation read again", async () => {
        vi.mocked(signOffService.sign).mockRejectedValueOnce(new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" }));
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        const { result } = renderHook(() => useActionProdevSignOff("12"), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expectRecommendationReadsNotFetchedAgain(reads);
        reads.stop();
    });
});
