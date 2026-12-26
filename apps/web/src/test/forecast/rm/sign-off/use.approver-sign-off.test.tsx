/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import type { ReactNode } from "react";
import type { ResponseSignOffDTO } from "@erp/shared/forecast/sign-off/sign-off.schema";
import { ApiClientError } from "@/lib/api";
import { errorAtom, notificationAtom } from "@/shared/store";

vi.mock("@/features/forecast/rm/sign-off/sign-off.service", () => ({
    getRm: vi.fn(), signRm: vi.fn(), revokeRm: vi.fn(), signRmApprover: vi.fn(), revokeRmApprover: vi.fn(),
}));
vi.mock("@/features/forecast/discontinue/sign-off/sign-off.service", () => ({
    getDiscontinue: vi.fn(), signDiscontinue: vi.fn(), revokeDiscontinue: vi.fn(), signDiscontinueApprover: vi.fn(), revokeDiscontinueApprover: vi.fn(),
}));
vi.mock("@/features/prodev/sign-off/sign-off.service", () => ({
    get: vi.fn(), sign: vi.fn(), revoke: vi.fn(), signApprover: vi.fn(), revokeApprover: vi.fn(),
}));

import * as rmService from "@/features/forecast/rm/sign-off/sign-off.service";
import * as discontinueService from "@/features/forecast/discontinue/sign-off/sign-off.service";
import * as prodevService from "@/features/prodev/sign-off/sign-off.service";
import { RM_SIGN_OFF_KEY } from "@/features/forecast/rm/sign-off/sign-off.queries";
import { DISCONTINUE_SIGN_OFF_KEY } from "@/features/forecast/discontinue/sign-off/sign-off.queries";
import { PRODEV_SIGN_OFF_KEY } from "@/features/prodev/sign-off/sign-off.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { expectRecommendationReadsFetchedAgain, observeRecommendationReads } from "@/test/forecast/recommendation/recommendation-reads";
import { useActionRmApproverSignOff, useActionRmApproverRevokeSignOff } from "@/features/forecast/rm/sign-off/use.sign-off";
import { useActionDiscontinueApproverSignOff, useActionDiscontinueApproverRevokeSignOff } from "@/features/forecast/discontinue/sign-off/use.sign-off";
import { useActionProdevApproverSignOff, useActionProdevApproverRevokeSignOff } from "@/features/prodev/sign-off/use.sign-off";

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
const period = { month: 11, year: 2026 };
const rmUnit = { group: "FFO" as const, ...period };
const view: ResponseSignOffDTO = {
    status: "VALID", fingerprint: FINGERPRINT, signer_name: "A", signer_email: "a@x.id", signature_url: null, signed_at: new Date("2026-11-23T03:15:00.000Z"),
    approvers: [], stage: "DIRILIS", approver_sign_off: null, all_approved: true,
};

afterEach(() => vi.resetAllMocks());

describe("approver sign-off action hooks", () => {
    it("RM approver sign sends the body, toasts, and invalidates the view and the candidates", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(rmService.signRmApprover).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useActionRmApproverSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmUnit, fingerprint: FINGERPRINT }); });

        expect(vi.mocked(rmService.signRmApprover).mock.calls[0]?.[0]).toEqual({ ...rmUnit, fingerprint: FINGERPRINT });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: candidatesKeys.all, type: "all" });
        expect(store.get(notificationAtom).message).toBe("Rekomendasi diketahui");
    });

    it("RM approver revoke toasts and invalidates the view and the candidates", async () => {
        const { wrapper, qc, store } = makeWrapper();
        vi.mocked(rmService.revokeRmApprover).mockResolvedValueOnce(view);

        const { result } = renderHook(() => useActionRmApproverRevokeSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync(rmUnit); });

        expect(vi.mocked(rmService.revokeRmApprover).mock.calls[0]?.[0]).toEqual(rmUnit);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: candidatesKeys.all, type: "all" });
        expect(store.get(notificationAtom).message).toBe("Tanda tangan approver dibatalkan");
    });

    it("Discontinue approver sign and revoke invalidate the Discontinue view and the candidates", async () => {
        const { wrapper, qc } = makeWrapper();
        vi.mocked(discontinueService.signDiscontinueApprover).mockResolvedValueOnce(view);
        vi.mocked(discontinueService.revokeDiscontinueApprover).mockResolvedValueOnce(view);

        const sign = renderHook(() => useActionDiscontinueApproverSignOff(), { wrapper });
        const revoke = renderHook(() => useActionDiscontinueApproverRevokeSignOff(), { wrapper });
        await act(async () => { await sign.result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }); });
        await act(async () => { await revoke.result.current.mutateAsync(period); });

        expect(vi.mocked(discontinueService.signDiscontinueApprover).mock.calls[0]?.[0]).toEqual({ ...period, fingerprint: FINGERPRINT });
        expect(vi.mocked(discontinueService.revokeDiscontinueApprover).mock.calls[0]?.[0]).toEqual(period);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [DISCONTINUE_SIGN_OFF_KEY], type: "all" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: candidatesKeys.all, type: "all" });
    });

    it("Prodev approver sign and revoke send the id and invalidate the Prodev view and the candidates", async () => {
        const { wrapper, qc } = makeWrapper();
        vi.mocked(prodevService.signApprover).mockResolvedValueOnce(view);
        vi.mocked(prodevService.revokeApprover).mockResolvedValueOnce(view);

        const sign = renderHook(() => useActionProdevApproverSignOff("12"), { wrapper });
        const revoke = renderHook(() => useActionProdevApproverRevokeSignOff("12"), { wrapper });
        await act(async () => { await sign.result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }); });
        await act(async () => { await revoke.result.current.mutateAsync(period); });

        expect(vi.mocked(prodevService.signApprover).mock.calls[0]).toEqual(["12", { ...period, fingerprint: FINGERPRINT }]);
        expect(vi.mocked(prodevService.revokeApprover).mock.calls[0]).toEqual(["12", period]);
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [PRODEV_SIGN_OFF_KEY], type: "all" });
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: candidatesKeys.all, type: "all" });
    });

    it("a stale conflict sets no global error and does not refetch (the dialog shows its Alert)", async () => {
        const { wrapper, store, qc } = makeWrapper();
        vi.mocked(rmService.signRmApprover).mockRejectedValueOnce(new ApiClientError(409, "stale", { code: "SIGN_OFF_STALE" }));

        const { result } = renderHook(() => useActionRmApproverSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmUnit, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("");
        expect(qc.invalidateQueries).not.toHaveBeenCalled();
    });

    it("not all approved shows the fixed toast and refetches the view", async () => {
        const { wrapper, store, qc } = makeWrapper();
        vi.mocked(rmService.signRmApprover).mockRejectedValueOnce(new ApiClientError(422, "server", { code: "RECOMMENDATION_NOT_ALL_APPROVED" }));

        const { result } = renderHook(() => useActionRmApproverSignOff(), { wrapper });
        await act(async () => { await result.current.mutateAsync({ ...rmUnit, fingerprint: FINGERPRINT }).catch(() => undefined); });

        expect(store.get(errorAtom).message).toBe("Semua WO harus disetujui dulu");
        expect(qc.invalidateQueries).toHaveBeenCalledWith({ queryKey: [RM_SIGN_OFF_KEY], type: "all" });
    });
});

// The legacy approver sign of RM, Discontinue, and Prodev moves the unit stage and blockers (BR24, PD1).
describe("legacy approver sign-off refreshes the Recommendation reads (T19)", () => {
    type Wrapper = ReturnType<typeof makeWrapper>["wrapper"];
    it.each([
        ["RM", async (wrapper: Wrapper) => {
            vi.mocked(rmService.signRmApprover).mockResolvedValueOnce(view);
            const { result } = renderHook(() => useActionRmApproverSignOff(), { wrapper });
            await act(async () => { await result.current.mutateAsync({ ...rmUnit, fingerprint: FINGERPRINT }); });
        }],
        ["Discontinue", async (wrapper: Wrapper) => {
            vi.mocked(discontinueService.signDiscontinueApprover).mockResolvedValueOnce(view);
            const { result } = renderHook(() => useActionDiscontinueApproverSignOff(), { wrapper });
            await act(async () => { await result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }); });
        }],
        ["Prodev", async (wrapper: Wrapper) => {
            vi.mocked(prodevService.signApprover).mockResolvedValueOnce(view);
            const { result } = renderHook(() => useActionProdevApproverSignOff("12"), { wrapper });
            await act(async () => { await result.current.mutateAsync({ ...period, fingerprint: FINGERPRINT }); });
        }],
    ] as const)("a %s approver sign fetches the unit, history, Sheet list, and totals again", async (_name, sign) => {
        const { wrapper, qc } = makeWrapper();
        const reads = observeRecommendationReads(qc);
        await reads.ready();

        await sign(wrapper);

        await expectRecommendationReadsFetchedAgain(reads);
        reads.stop();
    });
});
